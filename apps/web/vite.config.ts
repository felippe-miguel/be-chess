import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    host: true,
    proxy: {
      '/api': {
        // 127.0.0.1 e nao `localhost`: `localhost` pode resolver para ::1,
        // onde a API nao escuta. A porta e a mesma do default de `PORT` em
        // `apps/api/src/config.ts` (3100) — a 3000 esta ocupada por outro
        // projeto nesta maquina.
        target: 'http://127.0.0.1:3100',
        changeOrigin: true,
      },
    },
  },
});
