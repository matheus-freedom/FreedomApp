// Confere se está tudo pronto para gerar o app, antes de gastar 15 minutos
// de compilação. Uso: node scripts/conferir-app.mjs android|ios
import { existsSync, readFileSync } from 'fs';
const qual = process.argv[2];
const falta = [];
const env = (n, porque) => { if (!process.env[n]) falta.push(`${n}: ${porque}`); };
for (const n of ['API_KEY', 'AUTH_DOMAIN', 'PROJECT_ID', 'STORAGE_BUCKET', 'MESSAGING_SENDER_ID', 'APP_ID']) env(`VITE_FIREBASE_${n}`, 'o mesmo valor que está na Netlify (a API_KEY é a chave do app, ver o passo a passo)');
const arquivo = (p, onde) => {
  if (!existsSync(p)) return falta.push(`${p}: baixe em ${onde}`);
  if (!readFileSync(p, 'utf8').includes('br.app.freedom')) falta.push(`${p}: é de outro app; precisa ser do br.app.freedom`);
};
if (qual === 'android') {
  arquivo('android/app/google-services.json', 'Firebase > Configurações > app Android');
  for (const n of ['ANDROID_KEYSTORE', 'ANDROID_KEYSTORE_SENHA', 'ANDROID_CHAVE_NOME']) env(n, 'a chave que assina o app');
} else if (qual === 'ios') {
  arquivo('ios/App/App/GoogleService-Info.plist', 'Firebase > Configurações > app iOS');
  for (const n of ['APPLE_TEAM_ID', 'ASC_KEY_ID', 'ASC_ISSUER_ID', 'ASC_KEY_P8']) env(n, 'App Store Connect > Usuários e acesso > Integrações');
} else falta.push('diga android ou ios');
if (falta.length) { console.error('Ainda falta:\n- ' + falta.join('\n- ')); process.exit(1); }
console.log('Tudo pronto para gerar o app', qual);
