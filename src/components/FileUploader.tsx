import React, { useState, useRef } from 'react';
import * as XLSX from 'xlsx';
import JSZip from 'jszip';
import { FileSpreadsheet, Archive, Check, ArrowRight, AlertTriangle, Download } from 'lucide-react';

interface FileUploaderProps {
  onExcelParsed: (data: any[], columns: string[], fileName: string) => void;
  onZipParsed: (images: Record<string, Blob>, fileName: string) => void;
  onNext: () => void;
}

export default function FileUploader({ onExcelParsed, onZipParsed, onNext }: FileUploaderProps) {
  const [excelFile, setExcelFile] = useState<File | null>(null);
  const [zipFile, setZipFile] = useState<File | null>(null);
  const [excelStatus, setExcelStatus] = useState<'idle' | 'parsing' | 'success' | 'error'>('idle');
  const [zipStatus, setZipStatus] = useState<'idle' | 'parsing' | 'success' | 'error'>('idle');
  const [parsedRowsCount, setParsedRowsCount] = useState<number>(0);
  const [parsedImagesCount, setParsedImagesCount] = useState<number>(0);
  const [errorMsg, setErrorMsg] = useState('');

  const excelInputRef = useRef<HTMLInputElement>(null);
  const zipInputRef = useRef<HTMLInputElement>(null);

  const downloadTemplate = () => {
    // Define columns in Arabic
    const headers = [
      'اسم المنتج', 
      'الكود / رمز المنتج', 
      'السعر الإفتراضي', 
      'سعر الخصم', 
      'الوصف الكامل', 
      'الوصف القصير', 
      'كمية المخزون', 
      'المقاس',
      'اللون',
      'الأقسام (مفصولة بفاصلة)', 
      'أسماء ملفات الصور (مفصولة بفاصلة)'
    ];
    
    // Sample rows (in Arabic)
    const sampleData = [
      headers,
      [
        'تي شيرت قطن مميز',
        'TSHIRT-VAR',
        '120.00',
        '99.00',
        'تي شيرت مصنوع من القطن المصري الفاخر 100%، مريح جداً ومناسب للارتداء اليومي.',
        'تي شيرت قطن مميز بمقاسات وألوان مختلفة',
        '100',
        'أزرق, S, M, أحمر, M, L',
        'أزرق, أحمر',
        'ملابس رجالية, تي شيرتات',
        'blue-tshirt-front.jpg, blue-tshirt-back.jpg'
      ],
      [
        'حذاء رياضي أنيق',
        'SHOES-RUN',
        '250.00',
        '',
        'حذاء رياضي مخصص للجري وممارسة التمارين الرياضية، خفيف الوزن ويدعم القدم بشكل ممتاز.',
        'حذاء جري رياضي مريح بمقاسات مختلفة',
        '25',
        '42, 43',
        'أسود',
        'أحذية رياضية',
        'running-shoes.png'
      ]
    ];

    const worksheet = XLSX.utils.aoa_to_sheet(sampleData);
    
    // Set cell widths for better layout out-of-the-box
    worksheet['!cols'] = [
      { wch: 25 }, // Product name
      { wch: 20 }, // SKU
      { wch: 15 }, // Regular price
      { wch: 15 }, // Sale price
      { wch: 45 }, // Full desc
      { wch: 30 }, // Short desc
      { wch: 15 }, // Stock quantity
      { wch: 10 }, // Size
      { wch: 10 }, // Color
      { wch: 30 }, // Categories
      { wch: 40 }, // Images
    ];

    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'نموذج المنتجات');
    
    XLSX.writeFile(workbook, 'نموذج_رفع_المنتجات.xlsx');
  };

  const handleExcelChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setExcelFile(file);
    setExcelStatus('parsing');
    setErrorMsg('');

    try {
      const reader = new FileReader();
      reader.onload = (evt) => {
        try {
          const bstr = evt.target?.result;
          const workbook = XLSX.read(bstr, { type: 'binary' });
          const firstSheetName = workbook.SheetNames[0];
          const worksheet = workbook.Sheets[firstSheetName];
          // Get rows as array of objects
          const rows = XLSX.utils.sheet_to_json<any>(worksheet);

          if (rows.length === 0) {
            throw new Error('The selected sheet is empty.');
          }

          // Extract headers
          const headers = XLSX.utils.sheet_to_json<string[]>(worksheet, { header: 1 })[0] || [];
          
          setExcelStatus('success');
          setParsedRowsCount(rows.length);
          onExcelParsed(rows, headers, file.name);
        } catch (err: any) {
          console.error(err);
          setExcelStatus('error');
          setErrorMsg(err.message || 'Failed to parse Excel file.');
        }
      };
      reader.onerror = () => {
        setExcelStatus('error');
        setErrorMsg('File reading failed.');
      };
      reader.readAsBinaryString(file);
    } catch (err: any) {
      console.error(err);
      setExcelStatus('error');
      setErrorMsg(err.message || 'Failed to read Excel file.');
    }
  };

  const handleZipChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setZipFile(file);
    setZipStatus('parsing');
    setErrorMsg('');

    try {
      const zip = new JSZip();
      const contents = await zip.loadAsync(file);
      const imagesMap: Record<string, Blob> = {};
      let imageCount = 0;

      // Extract all file names and read them as blob
      const promises = Object.keys(contents.files).map(async (filename) => {
        const fileEntry = contents.files[filename];
        // Skip directories and system files (e.g. __MACOSX)
        if (!fileEntry.dir && !filename.includes('__MACOSX')) {
          const lowerName = filename.toLowerCase();
          const isImage = lowerName.endsWith('.jpg') || 
                          lowerName.endsWith('.jpeg') || 
                          lowerName.endsWith('.png') || 
                          lowerName.endsWith('.webp') ||
                          lowerName.endsWith('.gif');
          if (isImage) {
            const blob = await fileEntry.async('blob');
            // Store just the basename (or path relative to root) in lowercase
            const baseName = filename.substring(filename.lastIndexOf('/') + 1).toLowerCase();
            imagesMap[baseName] = blob;
            imageCount++;
          }
        }
      });

      await Promise.all(promises);

      setZipStatus('success');
      setParsedImagesCount(imageCount);
      onZipParsed(imagesMap, file.name);
    } catch (err: any) {
      console.error(err);
      setZipStatus('error');
      setErrorMsg(err.message || 'Failed to parse ZIP file.');
    }
  };

  const triggerExcelSelect = () => excelInputRef.current?.click();
  const triggerZipSelect = () => zipInputRef.current?.click();

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
  };

  const handleExcelDrop = (e: React.DragEvent) => {
    e.preventDefault();
    const file = e.dataTransfer.files?.[0];
    if (file && (file.name.endsWith('.xlsx') || file.name.endsWith('.xls') || file.name.endsWith('.csv'))) {
      const input = excelInputRef.current;
      if (input) {
        const dataTransfer = new DataTransfer();
        dataTransfer.items.add(file);
        input.files = dataTransfer.files;
        handleExcelChange({ target: input } as any);
      }
    }
  };

  const handleZipDrop = (e: React.DragEvent) => {
    e.preventDefault();
    const file = e.dataTransfer.files?.[0];
    if (file && file.name.endsWith('.zip')) {
      const input = zipInputRef.current;
      if (input) {
        const dataTransfer = new DataTransfer();
        dataTransfer.items.add(file);
        input.files = dataTransfer.files;
        handleZipChange({ target: input } as any);
      }
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '2rem' }}>
      <div className="glass-panel">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '1.5rem', marginBottom: '2rem' }}>
          <div style={{ flex: 1, minWidth: '300px' }}>
            <h2 style={{ marginBottom: '0.5rem' }}>Upload Excel & Images</h2>
            <p className="help-text">
              Select the Excel file containing your WooCommerce product data. Optionally, upload a ZIP file containing the product images named identically to the reference column in your sheet.
            </p>
          </div>
          <button
            className="btn btn-secondary"
            style={{ 
              borderColor: 'var(--accent-purple)', 
              color: 'var(--accent-purple)', 
              display: 'inline-flex', 
              gap: '0.5rem',
              background: 'rgba(139, 92, 246, 0.05)'
            }}
            onClick={downloadTemplate}
          >
            <Download size={16} />
            تحميل نموذج ملف المنتجات (Excel Template)
          </button>
        </div>

        <div className="uploader-grid">
          {/* Excel Dropzone */}
          <div
            className={`dropzone ${excelStatus === 'success' ? 'success' : ''}`}
            onClick={triggerExcelSelect}
            onDragOver={handleDragOver}
            onDrop={handleExcelDrop}
          >
            <input
              type="file"
              ref={excelInputRef}
              style={{ display: 'none' }}
              accept=".xlsx,.xls,.csv"
              onChange={handleExcelChange}
            />
            <FileSpreadsheet size={48} className="dropzone-icon" />
            <div>
              <h3>Excel / CSV File</h3>
              <p className="help-text" style={{ marginTop: '0.25rem' }}>
                Drag and drop your spreadsheet, or click to browse
              </p>
            </div>

            {excelFile && (
              <div className="file-info">
                <span>{excelFile.name}</span>
                {excelStatus === 'success' && <span style={{ color: 'var(--accent-teal)', display: 'inline-flex', alignItems: 'center' }}><Check size={14} /> Ready ({parsedRowsCount} products)</span>}
                {excelStatus === 'parsing' && <span style={{ color: 'var(--accent-purple)' }}>Parsing...</span>}
              </div>
            )}
          </div>

          {/* ZIP Dropzone */}
          <div
            className={`dropzone ${zipStatus === 'success' ? 'success' : ''}`}
            onClick={triggerZipSelect}
            onDragOver={handleDragOver}
            onDrop={handleZipDrop}
          >
            <input
              type="file"
              ref={zipInputRef}
              style={{ display: 'none' }}
              accept=".zip"
              onChange={handleZipChange}
            />
            <Archive size={48} className="dropzone-icon" />
            <div>
              <h3>Product Images ZIP (Optional)</h3>
              <p className="help-text" style={{ marginTop: '0.25rem' }}>
                Drag and drop your ZIP archive, or click to browse
              </p>
            </div>

            {zipFile && (
              <div className="file-info">
                <span>{zipFile.name}</span>
                {zipStatus === 'success' && <span style={{ color: 'var(--accent-teal)', display: 'inline-flex', alignItems: 'center' }}><Check size={14} /> Ready ({parsedImagesCount} images found)</span>}
                {zipStatus === 'parsing' && <span style={{ color: 'var(--accent-purple)' }}>Parsing...</span>}
              </div>
            )}
          </div>
        </div>

        {errorMsg && (
          <div className="alert-box" style={{ marginTop: '1.5rem', marginBottom: 0 }}>
            <AlertTriangle size={18} style={{ flexShrink: 0 }} />
            <div>
              <strong>Parsing Error:</strong> {errorMsg}
            </div>
          </div>
        )}
      </div>

      <div className="navigation-bar">
        <div></div>
        <button
          className="btn btn-primary"
          disabled={excelStatus !== 'success'}
          onClick={onNext}
        >
          Proceed to Mapping
          <ArrowRight size={18} />
        </button>
      </div>
    </div>
  );
}
