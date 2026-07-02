import { useState, useEffect } from 'react';
import CredentialsForm from './components/CredentialsForm';
import FileUploader from './components/FileUploader';
import FieldMapper from './components/FieldMapper';
import ProductPreview, { ParsedProduct } from './components/ProductPreview';
import ImportProgress from './components/ImportProgress';
import { ShoppingBag, HelpCircle, LogOut } from 'lucide-react';

type Step = 'credentials' | 'upload' | 'mapping' | 'preview' | 'import';

export default function App() {
  const [step, setStep] = useState<Step>('credentials');
  
  // App data states
  const [creds, setCreds] = useState<{ url: string; key: string; secret: string } | null>(null);
  const [excelRows, setExcelRows] = useState<any[]>([]);
  const [excelColumns, setExcelColumns] = useState<string[]>([]);
  const [excelFileName, setExcelFileName] = useState<string>('');
  const [zipImages, setZipImages] = useState<Record<string, Blob>>({});
  const [zipFileName, setZipFileName] = useState<string | null>(null);
  const [mapping, setMapping] = useState<Record<string, string> | null>(null);
  const [selectedProducts, setSelectedProducts] = useState<ParsedProduct[]>([]);

  // Load saved credentials & mapping from localStorage
  useEffect(() => {
    const savedCreds = localStorage.getItem('woo_uploader_creds');
    if (savedCreds) {
      try {
        const parsed = JSON.parse(savedCreds);
        setCreds(parsed);
        setStep('upload'); // Skip credentials step if already saved
      } catch (e) {
        console.error('Failed to parse saved credentials', e);
      }
    }

    const savedMapping = localStorage.getItem('woo_uploader_mapping');
    if (savedMapping) {
      try {
        setMapping(JSON.parse(savedMapping));
      } catch (e) {
        console.error('Failed to parse saved mapping', e);
      }
    }
  }, []);

  const handleCredentialsSuccess = (newCreds: { url: string; key: string; secret: string }) => {
    setCreds(newCreds);
    localStorage.setItem('woo_uploader_creds', JSON.stringify(newCreds));
    setStep('upload');
  };

  const handleDisconnect = () => {
    localStorage.removeItem('woo_uploader_creds');
    setCreds(null);
    setStep('credentials');
  };

  const handleExcelParsed = (rows: any[], columns: string[], fileName: string) => {
    setExcelRows(rows);
    setExcelColumns(columns);
    setExcelFileName(fileName);
  };

  const handleZipParsed = (images: Record<string, Blob>, fileName: string) => {
    setZipImages(images);
    setZipFileName(fileName);
  };

  const handleMappingCompleted = (newMapping: Record<string, string>) => {
    setMapping(newMapping);
    localStorage.setItem('woo_uploader_mapping', JSON.stringify(newMapping));
    setStep('preview');
  };

  const handleProceedToImport = (products: ParsedProduct[]) => {
    setSelectedProducts(products);
    setStep('import');
  };

  const handleReset = () => {
    setExcelRows([]);
    setExcelColumns([]);
    setExcelFileName('');
    setZipImages({});
    setZipFileName(null);
    setSelectedProducts([]);
    setStep('upload');
  };

  // Step Node rendering helper
  const renderStepIndicator = () => {
    const steps: { key: Step; label: string }[] = [
      { key: 'credentials', label: 'Credentials' },
      { key: 'upload', label: 'Upload Files' },
      { key: 'mapping', label: 'Map Columns' },
      { key: 'preview', label: 'Preview Products' },
      { key: 'import', label: 'Bulk Import' },
    ];

    const currentStepIndex = steps.findIndex((s) => s.key === step);

    return (
      <div className="step-indicator">
        {steps.map((s, idx) => {
          let nodeClass = 'step-node';
          if (idx < currentStepIndex) {
            nodeClass += ' completed';
          } else if (idx === currentStepIndex) {
            nodeClass += ' active';
          }

          return (
            <div key={s.key} className={nodeClass}>
              {idx + 1}
              <div className="step-label">{s.label}</div>
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <div className="app-container">
      {/* Header */}
      <header className="app-header">
        <div className="logo-section">
          <div className="logo-icon">
            <ShoppingBag size={24} />
          </div>
          <div>
            <h1 className="logo-text">WooCommerce Bulk Uploader</h1>
            {creds && (
              <span style={{ fontSize: '0.75rem', color: 'var(--accent-teal)' }}>
                Connected to: {creds.url.replace(/^https?:\/\//, '')}
              </span>
            )}
          </div>
        </div>

        {creds && (
          <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center' }}>
            <button className="btn btn-secondary" style={{ padding: '0.5rem 1rem', fontSize: '0.85rem' }} onClick={handleDisconnect}>
              <LogOut size={14} />
              Disconnect
            </button>
          </div>
        )}
      </header>

      {/* Step Progress Indicator */}
      {renderStepIndicator()}

      {/* Main Content Areas */}
      <main style={{ marginTop: '2.5rem' }}>
        {step === 'credentials' && (
          <CredentialsForm onSuccess={handleCredentialsSuccess} savedCreds={creds} />
        )}

        {step === 'upload' && (
          <FileUploader
            onExcelParsed={handleExcelParsed}
            onZipParsed={handleZipParsed}
            onNext={() => setStep('mapping')}
          />
        )}

        {step === 'mapping' && (
          <FieldMapper
            columns={excelColumns}
            sampleRow={excelRows[0] || {}}
            onMappingCompleted={handleMappingCompleted}
            onBack={() => setStep('upload')}
            savedMapping={mapping}
          />
        )}

        {step === 'preview' && (
          <ProductPreview
            rows={excelRows}
            imagesMap={zipImages}
            mapping={mapping || {}}
            excelFileName={excelFileName}
            zipFileName={zipFileName}
            onProceedToImport={handleProceedToImport}
            onBack={() => setStep('mapping')}
          />
        )}

        {step === 'import' && creds && (
          <ImportProgress
            selectedProducts={selectedProducts}
            creds={creds}
            onFinished={handleReset}
            onBack={() => setStep('preview')}
          />
        )}
      </main>

      {/* Help / Footer */}
      <footer style={{ marginTop: '3rem', textAlign: 'center', borderTop: '1px solid var(--border-color)', paddingTop: '1.5rem' }}>
        <p className="help-text" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem', fontSize: '0.8rem' }}>
          <HelpCircle size={14} />
           WooCommerce & WordPress Uploader Tool &bull; Cloudflare Pages Compatible &bull; Made for speed
        </p>
      </footer>
    </div>
  );
}
