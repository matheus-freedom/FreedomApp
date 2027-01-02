// Chave do banco de áudios, igual à do servidor
// (netlify/functions/lib/tts-banco.js: canonFalantes e textoDaChave).
// Fica num arquivo sem dependências para o teste conferir que os dois
// lados calculam a mesma chave (test-audio-banco.mjs).
// Mudou a voz ou o jeito de montar o áudio? Suba TTS_BANCO_VERSAO aqui
// e VERSAO em tts-banco.js.

export const TTS_BANCO_VERSAO = 1;

type Falante = { name?: string; gender?: string };

// Personagens do diálogo em forma canônica (ordem e maiúsculas não importam).
export const canonFalantes = (speakers?: Falante[] | null) =>
  (Array.isArray(speakers) ? speakers : [])
    .map((s) => `${String(s?.name || '').trim().toLowerCase()}:${String(s?.gender || '').trim().toLowerCase()}`)
    .sort()
    .join(',');

export const textoDaChave = (text: string, voiceName: string, speakers?: Falante[] | null) =>
  `v${TTS_BANCO_VERSAO}|${voiceName || ''}|${canonFalantes(speakers)}|${String(text || '').trim()}`;

export const chaveDoAudio = async (text: string, voiceName: string, speakers?: Falante[] | null): Promise<string> => {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(textoDaChave(text, voiceName, speakers)));
  return Array.from(new Uint8Array(hash)).map(b => b.toString(16).padStart(2, '0')).join('');
};
