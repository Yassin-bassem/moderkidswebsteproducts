import { useState, useEffect } from 'react';
import { Settings, HelpCircle, ArrowLeft, ArrowRight } from 'lucide-react';

interface FieldMapperProps {
  columns: string[];
  sampleRow: any;
  onMappingCompleted: (mapping: Record<string, string>) => void;
  onBack: () => void;
  savedMapping: Record<string, string> | null;
}

const WOO_FIELDS = [
  { key: 'name', label: 'Product Name', required: true, desc: 'The title of your product.' },
  { key: 'sku', label: 'SKU / Product Code', required: false, desc: 'Unique identifier for inventory tracking.' },
  { key: 'regular_price', label: 'Regular Price ($)', required: true, desc: 'Standard selling price (numeric).' },
  { key: 'sale_price', label: 'Sale Price ($)', required: false, desc: 'Discounted selling price (numeric).' },
  { key: 'description', label: 'Full Description', required: false, desc: 'Main description shown on the product page.' },
  { key: 'short_description', label: 'Short Description', required: false, desc: 'Brief summary shown near the price.' },
  { key: 'stock_quantity', label: 'Stock Quantity', required: false, desc: 'Inventory level (numeric).' },
  { key: 'size', label: 'Size', required: false, desc: 'Product size attribute (e.g., L, XL, 42).' },
  { key: 'color', label: 'Color', required: false, desc: 'Product color attribute (e.g., Blue, Black).' },
  { key: 'categories', label: 'Categories', required: false, desc: 'Category names (comma-separated or single value).' },
  { key: 'image_filename', label: 'Image Filename(s) (from ZIP)', required: false, desc: 'Filename of photo in the ZIP file (e.g. t-shirt.jpg).' },
];

export default function FieldMapper({ columns, sampleRow, onMappingCompleted, onBack, savedMapping }: FieldMapperProps) {
  const [mappings, setMappings] = useState<Record<string, string>>({});

  useEffect(() => {
    // Attempt auto-mapping
    const initialMappings: Record<string, string> = { ...savedMapping };
    
    WOO_FIELDS.forEach((field) => {
      if (initialMappings[field.key]) return; // use saved mapping if exists

      // Simple keyword matching for auto-detection
      const keywords: Record<string, string[]> = {
        name: ['name', 'title', 'product name', 'الاسم', 'اسم المنتج', 'عنوان'],
        sku: ['sku', 'code', 'product code', 'id', 'الكود', 'كود', 'رمز'],
        regular_price: ['price', 'regular price', 'price$', 'price_regular', 'السعر', 'سعر', 'سعر البيع'],
        sale_price: ['sale price', 'sale_price', 'price_sale', 'discount price', 'سعر الخصم', 'التخفيض'],
        description: ['description', 'desc', 'full description', 'الوصف', 'شرح المنتج'],
        short_description: ['short description', 'short_desc', 'الوصف القصير'],
        stock_quantity: ['stock', 'qty', 'quantity', 'stock quantity', 'الكمية', 'المخزون', 'مخزن'],
        size: ['size', 'sizes', 'المقاس', 'مقاس', 'الحجم'],
        color: ['color', 'colors', 'colour', 'اللون', 'لون'],
        categories: ['category', 'categories', 'tags', 'القسم', 'الفئة', 'تصنيف'],
        image_filename: ['image', 'images', 'photo', 'picture', 'file', 'filename', 'الصورة', 'صور'],
      };

      const match = columns.find((col) => {
        const normalized = col.toLowerCase().trim();
        return keywords[field.key]?.some((kw) => normalized === kw || normalized.includes(kw));
      });

      if (match) {
        initialMappings[field.key] = match;
      }
    });

    setMappings(initialMappings);
  }, [columns, savedMapping]);

  const handleSelectChange = (fieldKey: string, column: string) => {
    setMappings((prev) => ({
      ...prev,
      [fieldKey]: column,
    }));
  };

  const handleProceed = () => {
    onMappingCompleted(mappings);
  };

  // Check if required fields are mapped
  const canProceed = WOO_FIELDS.filter((f) => f.required).every((f) => mappings[f.key]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '2rem' }}>
      <div className="glass-panel">
        <h2 style={{ marginBottom: '0.5rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <Settings style={{ color: 'var(--accent-purple)' }} />
          Map Excel Columns
        </h2>
        <p className="help-text" style={{ marginBottom: '2rem' }}>
          Map the headers of your Excel sheet to the corresponding fields in WooCommerce. Required fields are marked with an asterisk (*).
        </p>

        <div className="mapper-layout">
          {/* Mapping table */}
          <div>
            <table className="mapper-table">
              <thead>
                <tr>
                  <th>WooCommerce Field</th>
                  <th>Excel Column Mapping</th>
                </tr>
              </thead>
              <tbody>
                {WOO_FIELDS.map((field) => (
                  <tr key={field.key}>
                    <td>
                      <div style={{ fontWeight: 600 }}>
                        {field.label} {field.required && <span style={{ color: 'var(--accent-red)' }}>*</span>}
                      </div>
                      <div className="help-text" style={{ fontSize: '0.75rem', marginTop: '0.25rem' }}>
                        {field.desc}
                      </div>
                    </td>
                    <td>
                      <select
                        className="mapper-select"
                        value={mappings[field.key] || ''}
                        onChange={(e) => handleSelectChange(field.key, e.target.value)}
                      >
                        <option value="">-- Skip Field --</option>
                        {columns.map((col) => (
                          <option key={col} value={col}>
                            {col}
                          </option>
                        ))}
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mapping Live Preview */}
          <div>
            <div className="glass-panel" style={{ background: 'rgba(0, 0, 0, 0.15)', height: '100%' }}>
              <h3 style={{ marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <HelpCircle size={18} style={{ color: 'var(--accent-blue)' }} />
                Row 1 Preview
              </h3>
              <p className="help-text" style={{ marginBottom: '1.25rem' }}>
                See how the first product in your Excel sheet will be parsed based on the current mappings.
              </p>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                {WOO_FIELDS.map((field) => {
                  const mappedCol = mappings[field.key];
                  const rawVal = mappedCol ? sampleRow[mappedCol] : null;
                  
                  return (
                    <div
                      key={field.key}
                      style={{
                        paddingBottom: '0.75rem',
                        borderBottom: '1px solid rgba(255,255,255,0.04)',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'baseline',
                        gap: '1rem'
                      }}
                    >
                      <span style={{ fontSize: '0.85rem', fontWeight: 550, color: 'var(--text-secondary)' }}>
                        {field.label}:
                      </span>
                      <span
                        style={{
                          fontSize: '0.85rem',
                          color: rawVal !== undefined && rawVal !== null ? '#fff' : 'var(--text-muted)',
                          wordBreak: 'break-all',
                          textAlign: 'right'
                        }}
                      >
                        {rawVal !== undefined && rawVal !== null ? String(rawVal) : '(Skipped)'}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="navigation-bar">
        <button className="btn btn-secondary" onClick={onBack}>
          <ArrowLeft size={18} />
          Back
        </button>
        <button
          className="btn btn-primary"
          disabled={!canProceed}
          onClick={handleProceed}
        >
          Preview Products
          <ArrowRight size={18} />
        </button>
      </div>
    </div>
  );
}
