import React, { useState, useEffect } from 'react';
import { Key, Globe, CheckCircle2, XCircle, RefreshCw } from 'lucide-react';

interface CredentialsFormProps {
  onSuccess: (creds: { url: string; key: string; secret: string }) => void;
  savedCreds: { url: string; key: string; secret: string } | null;
}

export default function CredentialsForm({ onSuccess, savedCreds }: CredentialsFormProps) {
  const [url, setUrl] = useState('');
  const [key, setKey] = useState('');
  const [secret, setSecret] = useState('');
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState<'idle' | 'success' | 'error'>('idle');
  const [errorMessage, setErrorMessage] = useState('');

  useEffect(() => {
    if (savedCreds) {
      setUrl(savedCreds.url);
      setKey(savedCreds.key);
      setSecret(savedCreds.secret);
    }
  }, [savedCreds]);

  const testConnection = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setStatus('idle');
    setErrorMessage('');

    // Normalize URL
    let formattedUrl = url.trim();
    if (!formattedUrl.startsWith('http://') && !formattedUrl.startsWith('https://')) {
      formattedUrl = 'https://' + formattedUrl;
    }
    // Remove trailing slash
    if (formattedUrl.endsWith('/')) {
      formattedUrl = formattedUrl.slice(0, -1);
    }

    try {
      const auth = btoa(`${key.trim()}:${secret.trim()}`);
      // WooCommerce REST API endpoint for system status check
      const targetUrl = `${formattedUrl}/wp-json/wc/v3/system_status`;

      const response = await fetch('/api/proxy', {
        method: 'GET',
        headers: {
          'x-target-url': targetUrl,
          'Authorization': `Basic ${auth}`,
        },
      });

      if (!response.ok) {
        let details = '';
        try {
          const errData = await response.json();
          details = errData.message || response.statusText;
        } catch {
          details = response.statusText || `HTTP ${response.status}`;
        }
        throw new Error(details);
      }

      setStatus('success');
      // Delay proceeding slightly to let the user see the success state
      setTimeout(() => {
        onSuccess({ url: formattedUrl, key: key.trim(), secret: secret.trim() });
      }, 1000);
    } catch (err: any) {
      console.error('Connection test failed:', err);
      setStatus('error');
      setErrorMessage(err.message || 'Failed to connect. Please verify your URL, credentials, and CORS proxy.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="glass-panel" style={{ maxWidth: '600px', margin: '2rem auto' }}>
      <h2 style={{ marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
        <Key style={{ color: 'var(--accent-purple)' }} />
        WooCommerce Credentials
      </h2>
      <p className="help-text" style={{ marginBottom: '1.5rem' }}>
        Enter your WooCommerce API credentials below. They are saved locally in your browser's storage and never sent anywhere else except your own WordPress site.
      </p>

      <form onSubmit={testConnection}>
        <div className="form-group">
          <label className="form-label" htmlFor="site-url">
            WordPress Site URL
          </label>
          <div style={{ position: 'relative' }}>
            <Globe size={18} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
            <input
              id="site-url"
              type="text"
              className="form-input"
              style={{ paddingLeft: '2.5rem', width: '100%' }}
              placeholder="https://yourstore.com"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              required
              disabled={loading}
            />
          </div>
        </div>

        <div className="form-group">
          <label className="form-label" htmlFor="consumer-key">
            Consumer Key
          </label>
          <input
            id="consumer-key"
            type="password"
            className="form-input"
            style={{ width: '100%' }}
            placeholder="ck_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"
            value={key}
            onChange={(e) => setKey(e.target.value)}
            required
            disabled={loading}
          />
        </div>

        <div className="form-group">
          <label className="form-label" htmlFor="consumer-secret">
            Consumer Secret
          </label>
          <input
            id="consumer-secret"
            type="password"
            className="form-input"
            style={{ width: '100%' }}
            placeholder="cs_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"
            value={secret}
            onChange={(e) => setSecret(e.target.value)}
            required
            disabled={loading}
          />
        </div>

        {status === 'success' && (
          <div className="badge badge-success" style={{ width: '100%', padding: '0.75rem', borderRadius: '8px', marginBottom: '1rem', display: 'flex', gap: '0.5rem', justifyContent: 'center' }}>
            <CheckCircle2 size={16} />
            Connection established successfully!
          </div>
        )}

        {status === 'error' && (
          <div className="alert-box" style={{ marginBottom: '1rem' }}>
            <XCircle size={18} style={{ flexShrink: 0 }} />
            <div style={{ fontSize: '0.9rem' }}>
              <strong>Connection Error:</strong> {errorMessage}
            </div>
          </div>
        )}

        <button
          type="submit"
          className="btn btn-primary"
          style={{ width: '100%', marginTop: '0.5rem' }}
          disabled={loading}
        >
          {loading ? (
            <>
              <RefreshCw className="pulsing-glow" style={{ animation: 'spin 1.5s linear infinite' }} size={18} />
              Testing Connection...
            </>
          ) : (
            'Verify & Continue'
          )}
        </button>
      </form>

      <style>{`
        @keyframes spin {
          0% { transform: rotate(0deg); }
          100% { transform: rotate(360deg); }
        }
      `}</style>
    </div>
  );
}
