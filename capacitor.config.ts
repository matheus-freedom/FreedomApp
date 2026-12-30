import type { CapacitorConfig } from '@capacitor/cli';

// App das lojas. As telas (pasta dist) vão dentro do app; o servidor e o
// banco são os mesmos de freedom.app.br. O appId NÃO pode mudar depois da
// primeira publicação: é ele que identifica o app nas duas lojas.
const config: CapacitorConfig = {
  appId: 'br.app.freedom',
  appName: 'Freedom',
  webDir: 'dist',
  backgroundColor: '#1B1714',
  ios: { contentInset: 'never' },
  // Evita conflito de nomes entre pacotes no projeto do iPhone (nota da
  // documentação do plugin de notificações).
  experimental: { ios: { spm: { packageOptions: { '@capacitor-firebase/messaging': { symlink: true } } } } },
  plugins: {
    SplashScreen: { launchAutoHide: false, backgroundColor: '#1B1714', showSpinner: false },
    FirebaseMessaging: { presentationOptions: ['alert', 'sound'] },
  },
};
export default config;
