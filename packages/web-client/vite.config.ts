import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig } from 'vitest/config';

// In development the Vite server proxies /api to the server on port 3001, as nginx does in
// Docker. Host is kept (no changeOrigin): the server only answers local host names.
export default defineConfig({
  plugins: [svelte()],
  server: {
    host: '127.0.0.1',
    proxy: { '/api': 'http://127.0.0.1:3001' },
  },
  test: {
    include: ['src/**/*.test.ts'],
  },
});
