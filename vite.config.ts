import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import https from 'https';
import http from 'http';

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [
    react(),
    {
      name: 'dynamic-cors-proxy',
      configureServer(server) {
        server.middlewares.use((req, res, next) => {
          if (req.url && req.url.startsWith('/api/proxy')) {
            const targetUrlHeader = req.headers['x-target-url'] as string;
            if (!targetUrlHeader) {
              res.statusCode = 400;
              res.end('Missing x-target-url header');
              return;
            }

            try {
              const targetUrl = new URL(targetUrlHeader);
              const isHttps = targetUrl.protocol === 'https:';
              const requestModule = isHttps ? https : http;

              // Clone headers and remove host/cors specific ones
              const headers = { ...req.headers };
              delete headers.host;
              delete headers['x-target-url'];
              delete headers.connection;

              // Setup CORS response headers
              res.setHeader('Access-Control-Allow-Origin', '*');
              res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
              res.setHeader('Access-Control-Allow-Headers', '*');

              if (req.method === 'OPTIONS') {
                res.statusCode = 204;
                res.end();
                return;
              }

              // Read request body
              const bodyChunks: Buffer[] = [];
              req.on('data', (chunk) => {
                bodyChunks.push(chunk);
              });

              req.on('end', () => {
                const bodyBuffer = Buffer.concat(bodyChunks);

                const proxyReq = requestModule.request(
                  targetUrl.toString(),
                  {
                    method: req.method,
                    headers: headers,
                  },
                  (proxyRes) => {
                    res.statusCode = proxyRes.statusCode || 500;
                    
                    // Copy response headers
                    Object.entries(proxyRes.headers).forEach(([key, val]) => {
                      if (val !== undefined) {
                        res.setHeader(key, val);
                      }
                    });
                    
                    // Ensure CORS headers override target
                    res.setHeader('Access-Control-Allow-Origin', '*');
                    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
                    res.setHeader('Access-Control-Allow-Headers', '*');

                    proxyRes.pipe(res);
                  }
                );

                proxyReq.on('error', (err) => {
                  res.statusCode = 500;
                  res.end(JSON.stringify({ error: err.message }));
                });

                if (bodyBuffer.length > 0) {
                  proxyReq.write(bodyBuffer);
                }
                proxyReq.end();
              });
              return;
            } catch (err: any) {
              res.statusCode = 500;
              res.end(JSON.stringify({ error: err.message }));
              return;
            }
          }
          next();
        });
      }
    }
  ]
});
