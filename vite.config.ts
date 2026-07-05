import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { ieProxy } from './ie-proxy.mjs';

export default defineConfig({
  plugins: [react(), ieProxy()],
  server: { port: 5173 },
});
