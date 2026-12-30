// ============================================================
// App do celular (Android e iPhone). No site, nada disto roda.
// ------------------------------------------------------------
// O app das lojas leva as telas dentro dele e conversa com o mesmo
// servidor e o mesmo banco do site. Aqui ficam só as diferenças.
// ============================================================
import { Capacitor } from '@capacitor/core';
import { auth } from './firebase';

export const ehApp = Capacitor.isNativePlatform();
const SITE = 'https://freedom.app.br';
const LS_AVISO = 'freedom_avisos_ligados';

// As telas pedem '/.netlify/functions/...'. No site isso é o próprio
// endereço; no app, é preciso dizer qual é o servidor.
const apontarParaOServidor = () => {
  const original = window.fetch.bind(window);
  window.fetch = (alvo: RequestInfo | URL, opcoes?: RequestInit) =>
    original(typeof alvo === 'string' && alvo.startsWith('/.netlify/') ? SITE + alvo : alvo, opcoes);
};

// Links de fora: a aula e o worksheet abrem numa janela dentro do app, com
// botão de fechar. O WhatsApp abre o próprio WhatsApp.
const abrir = async (url: string) => {
  if (/^https:\/\/(wa\.me|api\.whatsapp\.com)\//.test(url)) { window.location.href = url; return; }
  const { Browser } = await import('@capacitor/browser');
  await Browser.open({ url, toolbarColor: '#1B1714' });
};
const cuidarDosLinks = () => {
  document.addEventListener('click', (e) => {
    const a = (e.target as HTMLElement | null)?.closest?.('a[target="_blank"]') as HTMLAnchorElement | null;
    if (!a || !/^https?:/.test(a.href)) return;
    e.preventDefault();
    void abrir(a.href);
  });
  window.open = ((url?: string | URL) => { if (url) void abrir(String(url)); return null; }) as typeof window.open;
};

export const iniciarApp = async () => {
  if (!ehApp) return;
  apontarParaOServidor();
  cuidarDosLinks();
  document.documentElement.classList.add('no-app');
  const [{ App }, { StatusBar, Style }, { SplashScreen }] = await Promise.all([import('@capacitor/app'), import('@capacitor/status-bar'), import('@capacitor/splash-screen')]);
  await StatusBar.setStyle({ style: Style.Dark }).catch(() => {});
  // Botão voltar do Android: mesma regra do navegador (v2/useBackButton).
  App.addListener('backButton', ({ canGoBack }) => { if (canGoBack) window.history.back(); else void App.exitApp(); });
  setTimeout(() => { void SplashScreen.hide(); }, 300);
};

// Salvar ou compartilhar uma imagem (card do dia). A tela do Android não
// tem o "compartilhar" do navegador, então vai pelo do próprio sistema.
export const compartilharNoApp = async (arquivo: File, titulo: string): Promise<boolean> => {
  if (!ehApp) return false;
  const [{ Filesystem, Directory }, { Share }] = await Promise.all([import('@capacitor/filesystem'), import('@capacitor/share')]);
  const base64 = await new Promise<string>((ok, erro) => {
    const r = new FileReader(); r.onerror = () => erro(r.error); r.onload = () => ok(String(r.result).split(',')[1]); r.readAsDataURL(arquivo);
  });
  const { uri } = await Filesystem.writeFile({ path: arquivo.name, data: base64, directory: Directory.Cache });
  try { await Share.share({ title: titulo, files: [uri] }); } catch { /* a pessoa fechou */ }
  return true;
};

// ── Notificações ──────────────────────────────────────────────
const pedir = async (acao: 'ligar' | 'desligar', token: string) => {
  const login = await auth.currentUser?.getIdToken();
  if (!login) throw new Error('Sua sessão expirou. Faça login novamente.');
  const r = await fetch('/.netlify/functions/push', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${login}` }, body: JSON.stringify({ acao, token, plataforma: Capacitor.getPlatform() }),
  });
  if (!r.ok) throw new Error('Não consegui salvar agora. Tente de novo.');
};
const ler = () => { try { return localStorage.getItem(LS_AVISO) === '1'; } catch { return false; } };
const guardar = (v: boolean) => { try { localStorage.setItem(LS_AVISO, v ? '1' : '0'); } catch { /* sem armazenamento */ } };

export const avisosLigados = ler;

export const ligarAvisos = async (): Promise<void> => {
  const { FirebaseMessaging } = await import('@capacitor-firebase/messaging');
  const p = await FirebaseMessaging.requestPermissions();
  if (p.receive !== 'granted') throw new Error('As notificações estão desligadas para o app Freedom. Ligue nos ajustes do celular.');
  if (Capacitor.getPlatform() === 'android') await FirebaseMessaging.createChannel({ id: 'aulas', name: 'Lembretes de aula', importance: 4 });
  await pedir('ligar', (await FirebaseMessaging.getToken()).token);
  guardar(true);
};
export const desligarAvisos = async (): Promise<void> => {
  const { FirebaseMessaging } = await import('@capacitor-firebase/messaging');
  await pedir('desligar', (await FirebaseMessaging.getToken()).token);
  guardar(false);
};
// Ao abrir: o token muda de tempos em tempos, então registra de novo.
export const renovarAvisos = async () => { if (ehApp && ler()) await ligarAvisos().catch(() => {}); };
// Ao sair da conta: este aparelho para de receber avisos daquele aluno.
export const esquecerAparelho = async () => { if (ehApp && ler()) await desligarAvisos().catch(() => {}); };
