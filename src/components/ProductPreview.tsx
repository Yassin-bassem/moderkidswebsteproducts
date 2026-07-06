import { useState, useMemo, useEffect } from 'react';
import { Search, AlertTriangle, AlertCircle, CheckCircle, ArrowLeft, Play, FileSpreadsheet, Archive } from 'lucide-react';

interface ProductPreviewProps {
  rows: any[];
  imagesMap: Record<string, Blob>;
  mapping: Record<string, string>;
  excelFileName: string;
  zipFileName: string | null;
  onProceedToImport: (selectedProducts: ParsedProduct[]) => void;
  onBack: () => void;
}

export interface ParsedProduct {
  id: string; // Excel row index
  name: string;
  sku: string;
  regular_price: string;
  sale_price: string;
  description: string;
  short_description: string;
  stock_quantity: number | null;
  colors: string[];
  sizes: string[];
  colorToSizes: Record<string, string[]>;
  categories: string[];
  images: { filename: string; matched: boolean; blob?: Blob }[];
  errors: string[];
  warnings: string[];
}

export default function ProductPreview({
  rows,
  imagesMap,
  mapping,
  excelFileName,
  zipFileName,
  onProceedToImport,
  onBack,
}: ProductPreviewProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [filterType, setFilterType] = useState<'all' | 'valid' | 'errors' | 'warnings'>('all');

  // Parse and validate products
  const parsedProducts = useMemo<ParsedProduct[]>(() => {
    return rows.map((row, idx) => {
      const id = String(idx);
      const errors: string[] = [];
      const warnings: string[] = [];

      // 1. Name
      const nameCol = mapping['name'];
      const name = nameCol ? String(row[nameCol] || '').trim() : '';
      if (!name) {
        errors.push('Product name is required.');
      }

      // 2. SKU
      const skuCol = mapping['sku'];
      const sku = skuCol ? String(row[skuCol] || '').trim() : '';

      // 3. Regular Price
      const regPriceCol = mapping['regular_price'];
      const rawRegPrice = regPriceCol ? String(row[regPriceCol] || '').trim() : '';
      let regular_price = rawRegPrice;
      if (!regular_price) {
        errors.push('Regular price is required.');
      } else {
        const numPrice = Number(regular_price);
        if (isNaN(numPrice) || numPrice < 0) {
          errors.push('Regular price must be a valid positive number.');
        }
      }

      // 4. Sale Price
      const salePriceCol = mapping['sale_price'];
      const rawSalePrice = salePriceCol ? String(row[salePriceCol] || '').trim() : '';
      let sale_price = rawSalePrice;
      if (sale_price) {
        const numSale = Number(sale_price);
        const numReg = Number(regular_price);
        if (isNaN(numSale) || numSale < 0) {
          errors.push('Sale price must be a valid positive number.');
        } else if (!isNaN(numReg) && numSale >= numReg) {
          warnings.push('Sale price is equal to or greater than the regular price.');
        }
      }

      // 5. Description
      const descCol = mapping['description'];
      const description = descCol ? String(row[descCol] || '').trim() : '';

      // 6. Short Description
      const shortDescCol = mapping['short_description'];
      const short_description = shortDescCol ? String(row[shortDescCol] || '').trim() : '';

      // 7. Stock
      const stockCol = mapping['stock_quantity'];
      const rawStock = stockCol ? String(row[stockCol] || '').trim() : '';
      let stock_quantity: number | null = null;
      if (rawStock) {
        const numStock = Number(rawStock);
        if (isNaN(numStock) || numStock < 0) {
          errors.push('Stock quantity must be a positive integer.');
        } else {
          stock_quantity = Math.floor(numStock);
        }
      }

      // 8. Categories
      const catCol = mapping['categories'];
      const rawCats = catCol ? String(row[catCol] || '').trim() : '';
      const categories = rawCats ? rawCats.split(/[,;]/).map(c => c.trim()).filter(Boolean) : [];

      // 9. Size & Color Parsing
      const sizeCol = mapping['size'];
      const rawSize = sizeCol ? String(row[sizeCol] || '').trim() : '';
      const colorCol = mapping['color'];
      const rawColor = colorCol ? String(row[colorCol] || '').trim() : '';

      const colors = rawColor ? rawColor.split(/[,;]/).map(c => c.trim()).filter(Boolean) : [];
      const sizeTokens = rawSize ? rawSize.split(/[,;]/).map(s => s.trim()).filter(Boolean) : [];

      const colorToSizes: Record<string, string[]> = {};

      if (colors.length > 0 && sizeTokens.length > 0) {
        // Check if sizeTokens contain color names to group sizes under colors
        const lowerColors = colors.map(c => c.toLowerCase());
        let hasColorSpecifier = false;
        
        sizeTokens.forEach(token => {
          if (lowerColors.includes(token.toLowerCase())) {
            hasColorSpecifier = true;
          }
        });

        if (hasColorSpecifier) {
          let currentColor = colors[0];
          sizeTokens.forEach(token => {
            const matchedColor = colors.find(c => c.toLowerCase() === token.toLowerCase());
            if (matchedColor) {
              currentColor = matchedColor;
            } else {
              if (!colorToSizes[currentColor]) {
                colorToSizes[currentColor] = [];
              }
              colorToSizes[currentColor].push(token);
            }
          });
        } else {
          // Standard mapping: assign all sizes to all colors
          colors.forEach(color => {
            colorToSizes[color] = [...sizeTokens];
          });
        }
      } else if (colors.length > 0) {
        // Only colors, no sizes
        colors.forEach(color => {
          colorToSizes[color] = [];
        });
      } else if (sizeTokens.length > 0) {
        // Only sizes, no colors
        colorToSizes['default'] = [...sizeTokens];
      }

      // 10. Images (match filenames with ZIP Blobs)
      const imageCol = mapping['image_filename'];
      const rawImages = imageCol ? String(row[imageCol] || '').trim() : '';
      const imageFilenames = rawImages ? rawImages.split(/[,;]/).map(img => img.trim()).filter(Boolean) : [];
      const images: ParsedProduct['images'] = [];

      imageFilenames.forEach((filename) => {
        const lowerFilename = filename.toLowerCase();
        // Check exact match or strip relative paths
        const baseName = lowerFilename.substring(lowerFilename.lastIndexOf('/') + 1);
        const blob = imagesMap[lowerFilename] || imagesMap[baseName];

        if (blob) {
          images.push({ filename, matched: true, blob });
        } else {
          images.push({ filename, matched: false });
          if (zipFileName) {
            warnings.push(`Image "${filename}" not found in the uploaded ZIP file.`);
          } else {
            warnings.push(`Image "${filename}" referenced, but no ZIP file was uploaded.`);
          }
        }
      });

      return {
        id,
        name,
        sku,
        regular_price,
        sale_price,
        description,
        short_description,
        stock_quantity,
        colors,
        sizes: sizeTokens,
        colorToSizes,
        categories,
        images,
        errors,
        warnings,
      };
    });
  }, [rows, imagesMap, mapping, zipFileName]);

  // Sync selection initially (select all valid products)
  useEffect(() => {
    const validIds = parsedProducts
      .filter((p) => p.errors.length === 0)
      .map((p) => p.id);
    setSelectedIds(new Set(validIds));
  }, [parsedProducts]);

  // Filtering & Search
  const filteredProducts = useMemo(() => {
    return parsedProducts.filter((product) => {
      const matchesSearch =
        product.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        product.sku.toLowerCase().includes(searchTerm.toLowerCase());

      const matchesFilter =
        filterType === 'all' ||
        (filterType === 'valid' && product.errors.length === 0) ||
        (filterType === 'errors' && product.errors.length > 0) ||
        (filterType === 'warnings' && product.warnings.length > 0);

      return matchesSearch && matchesFilter;
    });
  }, [parsedProducts, searchTerm, filterType]);

  const toggleSelectAll = () => {
    const visibleValid = filteredProducts.filter((p) => p.errors.length === 0);
    const visibleValidIds = visibleValid.map((p) => p.id);
    const allVisibleSelected = visibleValidIds.every((id) => selectedIds.has(id));

    const newSelected = new Set(selectedIds);
    if (allVisibleSelected) {
      visibleValidIds.forEach((id) => newSelected.delete(id));
    } else {
      visibleValidIds.forEach((id) => newSelected.add(id));
    }
    setSelectedIds(newSelected);
  };

  const toggleSelectRow = (id: string, isError: boolean) => {
    if (isError) return; // Cannot import products with errors
    const newSelected = new Set(selectedIds);
    if (newSelected.has(id)) {
      newSelected.delete(id);
    } else {
      newSelected.add(id);
    }
    setSelectedIds(newSelected);
  };

  const counts = useMemo(() => {
    let valid = 0;
    let errors = 0;
    let warnings = 0;
    parsedProducts.forEach((p) => {
      if (p.errors.length > 0) errors++;
      else valid++;
      if (p.warnings.length > 0) warnings++;
    });
    return { valid, errors, warnings, total: parsedProducts.length };
  }, [parsedProducts]);

  const handleStartImport = () => {
    const selectedProducts = parsedProducts.filter((p) => selectedIds.has(p.id));
    onProceedToImport(selectedProducts);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      {/* File Summary Badge */}
      <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap' }}>
        <div className="file-info">
          <FileSpreadsheet size={16} style={{ color: 'var(--accent-purple)' }} />
          <span>Excel: <strong>{excelFileName}</strong></span>
        </div>
        {zipFileName && (
          <div className="file-info">
            <Archive size={16} style={{ color: 'var(--accent-teal)' }} />
            <span>ZIP: <strong>{zipFileName}</strong> ({Object.keys(imagesMap).length} images)</span>
          </div>
        )}
      </div>

      <div className="glass-panel">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem', marginBottom: '1.5rem' }}>
          <h2>Product Preview & Validation</h2>
          <div className="help-text">
            {selectedIds.size} of {counts.valid} valid products selected for import.
          </div>
        </div>

        {/* Filters and Search */}
        <div style={{ display: 'flex', gap: '1rem', marginBottom: '1.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
          {/* Search bar */}
          <div style={{ position: 'relative', flex: 1, minWidth: '250px' }}>
            <Search size={18} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
            <input
              type="text"
              className="form-input"
              style={{ width: '100%', paddingLeft: '2.5rem' }}
              placeholder="Search by name or SKU..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>

          {/* Filter pills */}
          <div style={{ display: 'flex', gap: '0.5rem' }}>
            <button
              className={`btn btn-secondary ${filterType === 'all' ? 'pulsing-glow' : ''}`}
              style={{ padding: '0.5rem 1rem', fontSize: '0.85rem', borderColor: filterType === 'all' ? 'var(--accent-purple)' : 'transparent' }}
              onClick={() => setFilterType('all')}
            >
              All ({counts.total})
            </button>
            <button
              className="btn btn-secondary"
              style={{ padding: '0.5rem 1rem', fontSize: '0.85rem', color: 'var(--accent-teal)', borderColor: filterType === 'valid' ? 'var(--accent-teal)' : 'transparent' }}
              onClick={() => setFilterType('valid')}
            >
              Valid ({counts.valid})
            </button>
            <button
              className="btn btn-secondary"
              style={{ padding: '0.5rem 1rem', fontSize: '0.85rem', color: '#f87171', borderColor: filterType === 'errors' ? '#f87171' : 'transparent' }}
              onClick={() => setFilterType('errors')}
            >
              Errors ({counts.errors})
            </button>
            <button
              className="btn btn-secondary"
              style={{ padding: '0.5rem 1rem', fontSize: '0.85rem', color: 'var(--accent-orange)', borderColor: filterType === 'warnings' ? 'var(--accent-orange)' : 'transparent' }}
              onClick={() => setFilterType('warnings')}
            >
              Warnings ({counts.warnings})
            </button>
          </div>
        </div>

        {/* Preview Table */}
        <div className="preview-container">
          <table className="preview-table">
            <thead>
              <tr>
                <th style={{ width: '40px', textAlign: 'center' }}>
                  <input
                    type="checkbox"
                    checked={filteredProducts.length > 0 && filteredProducts.filter(p => p.errors.length === 0).every(p => selectedIds.has(p.id))}
                    onChange={toggleSelectAll}
                    disabled={filteredProducts.filter(p => p.errors.length === 0).length === 0}
                  />
                </th>
                <th>Status</th>
                <th>Product Name</th>
                <th>SKU</th>
                <th>Price</th>
                <th>Sale Price</th>
                <th>Stock</th>
                <th>Size</th>
                <th>Color</th>
                <th>Categories</th>
                <th>ZIP Images</th>
              </tr>
            </thead>
            <tbody>
              {filteredProducts.length === 0 ? (
                <tr>
                  <td colSpan={11} style={{ textAlign: 'center', padding: '3rem', color: 'var(--text-muted)' }}>
                    No products matching search or filters found.
                  </td>
                </tr>
              ) : (
                filteredProducts.map((product) => {
                  const hasError = product.errors.length > 0;
                  const hasWarning = product.warnings.length > 0;
                  const isSelected = selectedIds.has(product.id);

                  return (
                    <tr key={product.id} style={{ opacity: hasError ? 0.6 : 1 }}>
                      <td style={{ textAlign: 'center' }}>
                        <input
                          type="checkbox"
                          checked={isSelected && !hasError}
                          disabled={hasError}
                          onChange={() => toggleSelectRow(product.id, hasError)}
                        />
                      </td>
                      <td>
                        {hasError ? (
                          <span className="badge badge-error" style={{ display: 'inline-flex', gap: '0.25rem', alignItems: 'center' }} title={product.errors.join('\n')}>
                            <AlertCircle size={12} /> {product.errors.length} Error(s)
                          </span>
                        ) : hasWarning ? (
                          <span className="badge badge-warning" style={{ display: 'inline-flex', gap: '0.25rem', alignItems: 'center' }} title={product.warnings.join('\n')}>
                            <AlertTriangle size={12} /> Warning
                          </span>
                        ) : (
                          <span className="badge badge-success" style={{ display: 'inline-flex', gap: '0.25rem', alignItems: 'center' }}>
                            <CheckCircle size={12} /> OK
                          </span>
                        )}
                      </td>
                      <td style={{ fontWeight: 550 }}>{product.name || <span style={{ color: 'var(--accent-red)' }}>[Missing]</span>}</td>
                      <td>{product.sku || <span style={{ color: 'var(--text-muted)', fontSize: '0.8rem' }}>(Auto)</span>}</td>
                      <td>${product.regular_price}</td>
                      <td>{product.sale_price ? `$${product.sale_price}` : '-'}</td>
                      <td>{product.stock_quantity !== null ? product.stock_quantity : <span style={{ color: 'var(--text-muted)' }}>Unlimited</span>}</td>
                      <td>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                          {Object.entries(product.colorToSizes).map(([color, sizes]) => (
                            <div key={color} style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                              {color !== 'default' && <strong>{color}: </strong>}
                              <span>{sizes.join(', ') || '-'}</span>
                            </div>
                          ))}
                          {Object.keys(product.colorToSizes).length === 0 && <span style={{ color: 'var(--text-muted)', fontSize: '0.8rem' }}>-</span>}
                        </div>
                      </td>
                      <td>
                        <div style={{ display: 'flex', gap: '0.25rem', flexWrap: 'wrap' }}>
                          {product.colors.map(color => (
                            <span key={color} className="badge badge-success" style={{ background: 'rgba(16, 185, 129, 0.1)', color: 'var(--accent-teal)', border: '1px solid rgba(16, 185, 129, 0.2)' }}>
                              {color}
                            </span>
                          ))}
                          {product.colors.length === 0 && <span style={{ color: 'var(--text-muted)', fontSize: '0.8rem' }}>-</span>}
                        </div>
                      </td>
                      <td>
                        <div style={{ display: 'flex', gap: '0.25rem', flexWrap: 'wrap' }}>
                          {product.categories.map((cat) => (
                            <span key={cat} className="badge" style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid var(--border-color)' }}>{cat}</span>
                          ))}
                        </div>
                      </td>
                      <td>
                        <div style={{ display: 'flex', gap: '0.25rem', flexWrap: 'wrap' }}>
                          {product.images.length === 0 ? (
                            <span style={{ color: 'var(--text-muted)', fontSize: '0.8rem' }}>None</span>
                          ) : (
                            product.images.map((img, i) => (
                              <span
                                key={i}
                                className={`badge ${img.matched ? 'badge-success' : 'badge-warning'}`}
                                title={img.matched ? 'Image found in ZIP' : 'Image missing from ZIP'}
                              >
                                {img.filename}
                              </span>
                            ))
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="navigation-bar">
        <button className="btn btn-secondary" onClick={onBack}>
          <ArrowLeft size={18} />
          Back
        </button>
        <button
          className="btn btn-primary btn-teal"
          disabled={selectedIds.size === 0}
          onClick={handleStartImport}
        >
          <Play size={16} fill="white" />
          Start Import ({selectedIds.size} Products)
        </button>
      </div>
    </div>
  );
}
