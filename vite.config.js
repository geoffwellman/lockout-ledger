import { resolve } from 'node:path';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [
    {
      name: 'clean-data-route',
      configureServer(server) {
        server.middlewares.use((req, _res, next) => {
          if (req.url === '/data' || req.url?.startsWith('/data?')) {
            req.url = req.url.replace('/data', '/data.html');
          }
          if (req.url === '/analytics' || req.url?.startsWith('/analytics?')) {
            req.url = req.url.replace('/analytics', '/analytics.html');
          }
          next();
        });
      }
    }
  ],
  server: {
    port: 4030,
    host: true,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:4033',
        changeOrigin: true
      }
    }
  },
  build: {
    target: 'esnext',
    sourcemap: false,
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, 'index.html'),
        data: resolve(import.meta.dirname, 'data.html'),
        analytics: resolve(import.meta.dirname, 'analytics.html')
      }
    }
  }
});
