// ============================================================
// Mensagens, bloqueio, denúncia e exclusão da conta.
// Regras no servidor: netlify/functions/convivio.js e excluir-conta.js.
// ============================================================
import { EmailAuthProvider, reauthenticateWithCredential } from 'firebase/auth';
import { auth } from './firebase';
import type { DirectMessage } from '../types';

const url = (nome: string) => (import.meta.env.DEV ? 'http://localhost:8888' : '') + `/.netlify/functions/${nome}`;

const call = async <T = any>(nome: string, corpo: Record<string, unknown>, tokenNovo = false): Promise<T> => {
  const token = await auth.currentUser?.getIdToken(tokenNovo);
  if (!token) throw new Error('Sua sessão expirou. Faça login novamente.');
  const res = await fetch(url(nome), {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify(corpo),
  }).catch(() => { throw new Error('Sem conexão com o servidor. Confira sua internet e tente de novo.'); });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Erro ${res.status}`);
  return data as T;
};

export type MotivoDenuncia = 'ofensa' | 'conteudo_sexual' | 'assedio' | 'spam' | 'outro';
export const MOTIVOS: { id: MotivoDenuncia; rotulo: string }[] = [
  { id: 'ofensa', rotulo: 'Ofensa ou xingamento' },
  { id: 'assedio', rotulo: 'Assédio ou perseguição' },
  { id: 'conteudo_sexual', rotulo: 'Conteúdo sexual' },
  { id: 'spam', rotulo: 'Propaganda ou golpe' },
  { id: 'outro', rotulo: 'Outro motivo' },
];

interface Pessoa { uid: string; nome: string; usuario: string }
export interface Denuncia {
  id: string; situacao: 'aberta' | 'resolvida'; em: number; motivo: MotivoDenuncia; detalhe: string; nota?: string;
  de: Pessoa; alvo: Pessoa; conversa: { de: string; texto: string; em: number; marcada: boolean }[];
}

export const convivioApi = {
  enviar: (para: string, texto: string) => call<{ mensagem: DirectMessage }>('convivio', { acao: 'enviar', para, texto }),
  bloquear: (alvo: string) => call('convivio', { acao: 'bloquear', alvo }),
  desbloquear: (alvo: string) => call('convivio', { acao: 'desbloquear', alvo }),
  denunciar: (alvo: string, motivo: MotivoDenuncia, detalhe: string, mensagemId?: string) => call('convivio', { acao: 'denunciar', alvo, motivo, detalhe, mensagemId }),
  denuncias: (situacao: Denuncia['situacao']) => call<{ denuncias: Denuncia[] }>('convivio', { acao: 'denuncias', situacao }),
  resolver: (id: string, situacao: Denuncia['situacao'], nota = '') => call('convivio', { acao: 'resolver', id, situacao, nota }),
};

// Pede a senha de novo (prova que é o dono) e apaga tudo no servidor.
export const excluirMinhaConta = async (senha: string): Promise<void> => {
  const u = auth.currentUser;
  if (!u?.email) throw new Error('Sua sessão expirou. Faça login novamente.');
  try {
    await reauthenticateWithCredential(u, EmailAuthProvider.credential(u.email, senha));
  } catch (e: any) {
    if (e?.code === 'auth/network-request-failed') throw new Error('Sem conexão. Confira sua internet e tente de novo.');
    if (e?.code === 'auth/too-many-requests') throw new Error('Muitas tentativas. Espere alguns minutos.');
    throw new Error('Senha incorreta.');
  }
  await call('excluir-conta', { confirmacao: 'EXCLUIR' }, true);
};

// Sai e recarrega: nada do aluno fica na memória nem neste aparelho.
export const contaExcluida = async () => {
  try { await auth.signOut(); } catch { /* o login já não existe */ }
  try { localStorage.clear(); sessionStorage.clear(); } catch { /* sem armazenamento */ }
  window.location.replace('/?conta=excluida');
};
