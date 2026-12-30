import path from 'path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
export default defineConfig({
  plugins: [react()],
  root: path.resolve(__dirname, 'preview'),
  publicDir: path.resolve(__dirname, 'public'),
  server: { port: 3100, host: '0.0.0.0' },
  resolve: { alias: [
    { find: /^(.*)\/services\/api$/, replacement: path.resolve(__dirname, 'preview/apiMock.ts') },
    { find: /^(.*)\/services\/firebase$/, replacement: path.resolve(__dirname, 'preview/firebaseMock.ts') },
    { find: /^(.*)\/services\/nativo$/, replacement: path.resolve(__dirname, 'preview/nativoMock.ts') },
    { find: /^(.*)\/services\/convivioApi$/, replacement: path.resolve(__dirname, 'preview/convivioMock.ts') },
    { find: /^(.*)\/services\/christmasApi$/, replacement: path.resolve(__dirname, 'preview/christmasMock.ts') },
    { find: /^(.*)\/services\/instaApi$/, replacement: path.resolve(__dirname, 'preview/instaMock.ts') },
    { find: /^(.*)\/services\/minhasAulas$/, replacement: path.resolve(__dirname, 'preview/minhasAulasMock.ts') },
    { find: /^(.*)\/services\/fredVocabApi$/, replacement: path.resolve(__dirname, 'preview/fredVocabMock.ts') },
    { find: /^(.*)\/services\/tracker$/, replacement: path.resolve(__dirname, 'preview/trackerMock.ts') },
    { find: /^(.*)\/services\/activity$/, replacement: path.resolve(__dirname, 'preview/activityMock.ts') },
    { find: /^(.*)\/services\/fredChatHistory$/, replacement: path.resolve(__dirname, 'preview/fredChatMock.ts') },
    { find: /^(.*)\/services\/geminiService$/, replacement: path.resolve(__dirname, 'preview/geminiMock.ts') },
  ] },
});
