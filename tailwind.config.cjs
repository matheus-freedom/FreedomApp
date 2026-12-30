// O Tailwind agora é gerado no build. Antes o app baixava o gerador de um
// site externo toda vez que abria: mais lento, e em branco sem esse site.
// Só entram as classes que aparecem ESCRITAS POR INTEIRO nestes arquivos.
module.exports = {
  content: ['./index.html', './App.tsx', './*.ts', './components/**/*.{ts,tsx}', './v2/**/*.{ts,tsx}', './vocab/**/*.{ts,tsx}', './services/**/*.ts'],
  theme: { extend: {} },
  plugins: [],
};
