import { defineConfig } from 'vite';
import { createApiHandler } from './server/api.mjs';

export default defineConfig({
  server: { host: '127.0.0.1', port: 5173 },
  plugins: [{
    name: 'tenant-world-api',
    configureServer(server) {
      const handle = createApiHandler();
      server.middlewares.use((req, res, next) => {
        if (req.url?.startsWith('/api/')) return handle(req, res);
        next();
      });
    },
  }],
});
