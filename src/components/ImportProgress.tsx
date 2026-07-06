import { useState, useEffect, useRef } from 'react';
import { ParsedProduct } from './ProductPreview';
import { Play, Pause, Square, RefreshCw, ChevronRight, Sliders } from 'lucide-react';

interface ImportProgressProps {
  selectedProducts: ParsedProduct[];
  creds: { url: string; key: string; secret: string };
  onFinished: () => void;
  onBack: () => void;
}

interface LogItem {
  id: string;
  time: string;
  type: 'info' | 'success' | 'error' | 'warning';
  text: string;
}

export default function ImportProgress({ selectedProducts, creds, onFinished, onBack }: ImportProgressProps) {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isRunning, setIsRunning] = useState(false);
  const [successCount, setSuccessCount] = useState(0);
  const [errorCount, setErrorCount] = useState(0);
  const [logs, setLogs] = useState<LogItem[]>([]);
  const [delayMs, setDelayMs] = useState(1500); // 1.5s delay to prevent rate-limit / server crash
  const [status, setStatus] = useState<'pending' | 'running' | 'paused' | 'completed' | 'cancelled'>('pending');

  const consoleEndRef = useRef<HTMLDivElement>(null);
  const activeIndexRef = useRef(0);
  const isRunningRef = useRef(false);
  const categoryCacheRef = useRef<Record<string, number>>({});

  // Auto scroll logs
  useEffect(() => {
    consoleEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [logs]);

  // Handle Play/Pause/Stop ref syncing
  useEffect(() => {
    isRunningRef.current = isRunning;
  }, [isRunning]);

  const addLog = (text: string, type: LogItem['type'] = 'info') => {
    const time = new Date().toLocaleTimeString();
    const id = Math.random().toString(36).substring(2, 9);
    setLogs((prev) => [...prev, { id, time, type, text }]);
  };

  const startImport = () => {
    if (status === 'completed' || status === 'cancelled') {
      // Reset
      setCurrentIndex(0);
      activeIndexRef.current = 0;
      setSuccessCount(0);
      setErrorCount(0);
      setLogs([]);
    }
    setIsRunning(true);
    setStatus('running');
  };

  const pauseImport = () => {
    setIsRunning(false);
    setStatus('paused');
    addLog('Import paused by user.', 'warning');
  };

  const stopImport = () => {
    setIsRunning(false);
    setStatus('cancelled');
    addLog('Import stopped by user.', 'error');
  };

  // Main work loop
  useEffect(() => {
    if (!isRunning) return;

    let timeoutId: any = null;

    const runNext = async () => {
      const idx = activeIndexRef.current;
      if (idx >= selectedProducts.length) {
        setIsRunning(false);
        setStatus('completed');
        addLog('--- Import Completed ---', 'success');
        return;
      }

      const product = selectedProducts[idx];
      addLog(`[${idx + 1}/${selectedProducts.length}] Processing product: "${product.name}"...`, 'info');

      try {
        const auth = btoa(`${creds.key}:${creds.secret}`);
        
        // Step 1: Upload Images (if present & matched)
        const uploadedImageUrls: string[] = [];
        for (const img of product.images) {
          if (img.matched && img.blob) {
            try {
              addLog(`Uploading image "${img.filename}" to temporary public storage...`, 'info');
              
              const formData = new FormData();
              formData.append('file', img.blob, img.filename);

              const response = await fetch('/api/proxy', {
                method: 'POST',
                headers: {
                  'x-target-url': 'https://tmpfiles.org/api/v1/upload',
                },
                body: formData,
              });

              if (!response.ok) {
                const errText = await response.text();
                throw new Error(errText || response.statusText);
              }

              const resJson = await response.json();
              if (resJson.status === 'success' && resJson.data?.url) {
                const rawUrl = resJson.data.url;
                // Convert webpage URL to direct download URL for WooCommerce
                const directUrl = rawUrl.replace('https://tmpfiles.org/', 'https://tmpfiles.org/dl/');
                uploadedImageUrls.push(directUrl);
                addLog(`Image "${img.filename}" uploaded successfully to public temporary storage.`, 'success');
              } else {
                throw new Error('Invalid response from storage service.');
              }
            } catch (err: any) {
              addLog(`Warning: Failed to upload image "${img.filename}": ${err.message}. Product will be created without this image.`, 'warning');
            }
          }
        }

        // Step 2: Handle Categories
        const categoryIds: number[] = [];
        for (const catName of product.categories) {
          if (categoryCacheRef.current[catName]) {
            categoryIds.push(categoryCacheRef.current[catName]);
          } else {
            try {
              addLog(`Syncing category: "${catName}"...`, 'info');
              
              // Search Category
              const searchUrl = `${creds.url}/wp-json/wc/v3/products/categories?search=${encodeURIComponent(catName)}`;
              const searchRes = await fetch('/api/proxy', {
                headers: {
                  'x-target-url': searchUrl,
                  'Authorization': `Basic ${auth}`,
                },
              });

              let catId: number | null = null;
              if (searchRes.ok) {
                const categories = await searchRes.json();
                const match = categories.find((c: any) => c.name.toLowerCase() === catName.toLowerCase());
                if (match) {
                  catId = match.id;
                  addLog(`Found existing category "${catName}" (ID: ${catId}).`, 'info');
                }
              }

              // Create Category if not found
              if (!catId) {
                const createUrl = `${creds.url}/wp-json/wc/v3/products/categories`;
                const createRes = await fetch('/api/proxy', {
                  method: 'POST',
                  headers: {
                    'x-target-url': createUrl,
                    'Authorization': `Basic ${auth}`,
                    'Content-Type': 'application/json',
                  },
                  body: JSON.stringify({ name: catName }),
                });

                if (!createRes.ok) {
                  const errJson = await createRes.json().catch(() => ({}));
                  throw new Error(errJson.message || createRes.statusText);
                }

                const newCat = await createRes.json();
                catId = newCat.id;
                addLog(`Created new category "${catName}" (ID: ${catId}).`, 'success');
              }

              if (catId) {
                categoryCacheRef.current[catName] = catId;
                categoryIds.push(catId);
              }
            } catch (err: any) {
              addLog(`Warning: Failed to process category "${catName}": ${err.message}. Product will be created without this category.`, 'warning');
            }
          }
        }

        // Step 3: Create WooCommerce Product (Simple or Variable)
        const isVariable = (product.colors.length > 0 || product.sizes.length > 0) && (
          product.colors.length > 0 || Array.from(new Set(Object.values(product.colorToSizes).flat())).length > 0
        );

        const attributes = [];
        if (product.colors.length > 0) {
          attributes.push({
            name: 'Color',
            visible: true,
            variation: isVariable,
            options: product.colors,
          });
        }
        if (product.sizes.length > 0) {
          const allUniqueSizes = Array.from(new Set(Object.values(product.colorToSizes).flat()));
          if (allUniqueSizes.length > 0) {
            attributes.push({
              name: 'Size',
              visible: true,
              variation: isVariable,
              options: allUniqueSizes,
            });
          }
        }

        const productPayload: any = {
          name: product.name,
          sku: product.sku || undefined,
          description: product.description || undefined,
          short_description: product.short_description || undefined,
          categories: categoryIds.map((id) => ({ id })),
          images: uploadedImageUrls.map((src) => ({ src })),
          type: isVariable ? 'variable' : 'simple',
        };

        if (isVariable) {
          productPayload.attributes = attributes;
        } else {
          productPayload.regular_price = product.regular_price;
          productPayload.sale_price = product.sale_price || undefined;
          productPayload.manage_stock = product.stock_quantity !== null;
          productPayload.stock_quantity = product.stock_quantity !== null ? product.stock_quantity : undefined;
          if (attributes.length > 0) {
            // For simple products, keep attributes descriptive (not variation-enabled)
            productPayload.attributes = attributes.map(attr => ({ ...attr, variation: false }));
          }
        }

        const createProductUrl = `${creds.url}/wp-json/wc/v3/products`;
        const response = await fetch('/api/proxy', {
          method: 'POST',
          headers: {
            'x-target-url': createProductUrl,
            'Authorization': `Basic ${auth}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(productPayload),
        });

        if (!response.ok) {
          const errJson = await response.json().catch(() => ({}));
          throw new Error(errJson.message || response.statusText);
        }

        const productData = await response.json();
        const parentId = productData.id;
        addLog(`Created parent product "${product.name}" (ID: ${parentId})`, 'success');

        // Step 4: Create Variations for Variable Products
        if (isVariable) {
          addLog(`Generating variations for product ID ${parentId}...`, 'info');
          
          const variationsToCreate: any[] = [];
          
          Object.entries(product.colorToSizes).forEach(([color, sizesForColor]) => {
            if (sizesForColor.length === 0) {
              // Color only variation
              const attrs = [];
              if (color !== 'default') {
                attrs.push({ name: 'Color', option: color });
              }
              
              const skuSuffix = color !== 'default' ? color.toUpperCase().replace(/\s+/g, '-') : '';
              variationsToCreate.push({
                regular_price: product.regular_price,
                sale_price: product.sale_price || undefined,
                manage_stock: product.stock_quantity !== null,
                stock_quantity: product.stock_quantity !== null ? product.stock_quantity : undefined,
                attributes: attrs,
                sku: product.sku && skuSuffix ? `${product.sku}-${skuSuffix}` : undefined,
              });
            } else {
              // Color + Size variations
              sizesForColor.forEach((size) => {
                const attrs = [];
                if (color !== 'default') {
                  attrs.push({ name: 'Color', option: color });
                }
                attrs.push({ name: 'Size', option: size });
                
                const skuSuffix = `${color !== 'default' ? color.toUpperCase() + '-' : ''}${size.toUpperCase()}`.replace(/\s+/g, '-');
                variationsToCreate.push({
                  regular_price: product.regular_price,
                  sale_price: product.sale_price || undefined,
                  manage_stock: product.stock_quantity !== null,
                  stock_quantity: product.stock_quantity !== null ? product.stock_quantity : undefined,
                  attributes: attrs,
                  sku: product.sku ? `${product.sku}-${skuSuffix}` : undefined,
                });
              });
            }
          });

          if (variationsToCreate.length > 0) {
            addLog(`Uploading ${variationsToCreate.length} variations via batch API...`, 'info');
            const createVariationsUrl = `${creds.url}/wp-json/wc/v3/products/${parentId}/variations/batch`;
            const batchRes = await fetch('/api/proxy', {
              method: 'POST',
              headers: {
                'x-target-url': createVariationsUrl,
                'Authorization': `Basic ${auth}`,
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({ create: variationsToCreate }),
            });

            if (!batchRes.ok) {
              const errJson = await batchRes.json().catch(() => ({}));
              throw new Error(`Parent product created, but variations creation failed: ${errJson.message || batchRes.statusText}`);
            }

            const batchData = await batchRes.json();
            const createdCount = batchData.create?.length || 0;
            addLog(`Success: Created ${createdCount} variations for "${product.name}"`, 'success');
          } else {
            addLog(`Warning: No variations configurations found to upload for variable product.`, 'warning');
          }
        }

        setSuccessCount((prev) => prev + 1);

      } catch (err: any) {
        setErrorCount((prev) => prev + 1);
        addLog(`Error: Failed to create "${product.name}": ${err.message}`, 'error');
      }

      // Progress index
      const nextIdx = idx + 1;
      setCurrentIndex(nextIdx);
      activeIndexRef.current = nextIdx;

      // Plan next iteration with delay
      if (isRunningRef.current && nextIdx < selectedProducts.length) {
        timeoutId = setTimeout(runNext, delayMs);
      } else if (nextIdx >= selectedProducts.length) {
        setIsRunning(false);
        setStatus('completed');
        addLog('--- Import Completed ---', 'success');
      }
    };

    // Execute first step
    timeoutId = setTimeout(runNext, 200);

    return () => {
      if (timeoutId) clearTimeout(timeoutId);
    };
  }, [isRunning, selectedProducts, creds, delayMs]);

  const progressPercent = selectedProducts.length > 0 
    ? Math.round((currentIndex / selectedProducts.length) * 100) 
    : 0;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      <div className="glass-panel">
        <div className="progress-header">
          <div>
            <h2>Bulk Importing Products</h2>
            <p className="help-text" style={{ marginTop: '0.25rem' }}>
              Do not close this browser window or disconnect internet while the upload process is running.
            </p>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            {status === 'running' && (
              <span className="badge badge-success pulsing-glow">
                <RefreshCw size={12} style={{ animation: 'spin 2s linear infinite', marginRight: '0.25rem' }} /> Running
              </span>
            )}
            {status === 'paused' && <span className="badge badge-warning">Paused</span>}
            {status === 'completed' && <span className="badge badge-success">Completed</span>}
            {status === 'cancelled' && <span className="badge badge-error">Cancelled</span>}
            {status === 'pending' && <span className="badge" style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid var(--border-color)' }}>Pending</span>}
          </div>
        </div>

        {/* Delay configuration / speed control */}
        <div style={{ display: 'flex', gap: '1.5rem', marginBottom: '1.5rem', flexWrap: 'wrap', alignItems: 'center', background: 'rgba(0,0,0,0.1)', padding: '1rem', borderRadius: '12px', border: '1px solid var(--border-color)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.9rem' }}>
            <Sliders size={16} style={{ color: 'var(--accent-purple)' }} />
            <strong>Upload Settings:</strong>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <span className="form-label">Delay between requests:</span>
            <input
              type="number"
              className="form-input"
              style={{ width: '80px', padding: '0.35rem 0.5rem', textAlign: 'center' }}
              value={delayMs}
              onChange={(e) => setDelayMs(Math.max(500, parseInt(e.target.value) || 500))}
              disabled={status === 'running'}
            />
            <span className="help-text">ms (min 500ms)</span>
          </div>
        </div>

        {/* Stats Grid */}
        <div className="progress-stats-grid">
          <div className="stat-card total">
            <span className="help-text">Total Products</span>
            <div className="stat-value">{selectedProducts.length}</div>
          </div>
          <div className="stat-card pending">
            <span className="help-text">Processed</span>
            <div className="stat-value">{currentIndex}</div>
          </div>
          <div className="stat-card success">
            <span className="help-text">Successes</span>
            <div className="stat-value">{successCount}</div>
          </div>
          <div className="stat-card errors">
            <span className="help-text">Failures</span>
            <div className="stat-value">{errorCount}</div>
          </div>
        </div>

        {/* Progress Bar */}
        <div className="progress-bar-container">
          <div className="progress-bar-fill" style={{ width: `${progressPercent}%` }} />
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem', marginBottom: '1.5rem', color: 'var(--text-secondary)' }}>
          <span>Progress</span>
          <span>{progressPercent}% ({currentIndex} / {selectedProducts.length})</span>
        </div>

        {/* Controls */}
        <div style={{ display: 'flex', gap: '1rem', marginBottom: '1.5rem' }}>
          {status !== 'running' ? (
            <button className="btn btn-primary btn-teal" onClick={startImport} disabled={currentIndex >= selectedProducts.length}>
              <Play size={16} fill="white" />
              {status === 'paused' ? 'Resume Import' : 'Start Import'}
            </button>
          ) : (
            <button className="btn btn-primary" style={{ background: 'var(--accent-orange)' }} onClick={pauseImport}>
              <Pause size={16} fill="white" />
              Pause
            </button>
          )}

          <button className="btn btn-secondary" style={{ color: '#f87171', borderColor: 'rgba(239, 68, 68, 0.2)' }} onClick={stopImport} disabled={status !== 'running' && status !== 'paused'}>
            <Square size={16} fill="#f87171" />
            Stop & Cancel
          </button>
        </div>

        {/* Live log console */}
        <h3 style={{ marginBottom: '0.75rem', fontSize: '1rem' }}>Activity Logs</h3>
        <div className="console-logs">
          {logs.length === 0 ? (
            <div style={{ color: 'var(--text-muted)', fontStyle: 'italic' }}>Console idle. Click Start Import to begin.</div>
          ) : (
            logs.map((log) => (
              <div key={log.id} className="log-entry">
                <span className="log-time">[{log.time}]</span>
                <span className={`log-text log-${log.type}`}>{log.text}</span>
              </div>
            ))
          )}
          <div ref={consoleEndRef} />
        </div>
      </div>

      <div className="navigation-bar">
        <button className="btn btn-secondary" onClick={onBack} disabled={status === 'running'}>
          Back to Preview
        </button>
        <button className="btn btn-primary" onClick={onFinished} disabled={status === 'running' || status === 'paused'}>
          Finish & Restart
          <ChevronRight size={18} />
        </button>
      </div>

      <style>{`
        @keyframes spin {
          0% { transform: rotate(0deg); }
          100% { transform: rotate(360deg); }
        }
      `}</style>
    </div>
  );
}
