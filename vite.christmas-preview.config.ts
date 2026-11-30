// Preview visual do Christmas Challenge (API do desafio simulada no
// próprio navegador). Uso:
//   npx vite serve --config vite.christmas-preview.config.ts
//   → http://localhost:3200/christmas.html?view=intro|dash|late|stories|share|home|guest|login|results|admin
import path from 'path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
export default defineConfig({
  plugins: [react()],
  root: path.resolve(__dirname, 'preview'),
  publicDir: path.resolve(__dirname, 'public'),
  server: { port: 3200, host: '0.0.0.0', fs: { allow: [path.resolve(__dirname)] } },
  resolve: { alias: [
    { find: /^(.*)\/services\/api$/, replacement: path.resolve(__dirname, 'preview/apiMock.ts') },
    { find: /^\.\/firebase$/, replacement: path.resolve(__dirname, 'preview/duelFirebaseMock.ts') },
    { find: /^(.*)\/services\/firebase$/, replacement: path.resolve(__dirname, 'preview/duelFirebaseMock.ts') },
  ] },
});
