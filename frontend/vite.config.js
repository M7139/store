import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const target = env.API_PROXY_TARGET || 'http://localhost:9091';
  const proxy = {
    '/api': { target, changeOrigin: true, timeout: 0, proxyTimeout: 0 },
    '/uploads': { target, changeOrigin: true },
  };
  return { plugins: [react()], server: { port: 5173, proxy }, preview: { port: 4173, proxy } };
});
