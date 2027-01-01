// ============================================================
// FREEDOMAPP — Banco de áudios (TTS)
// ------------------------------------------------------------
// Pedido do Matheus (01/01/2027): o mesmo áudio não deve ser gerado
// de novo a cada clique. Agora cada áudio gerado pelo Gemini TTS vira
// UM arquivo no Firebase Storage, achado pelo próprio conteúdo:
//
//   chave = sha256("v1|<voz>|<personagens>|<texto>")
//   arquivo = tts_banco/v1/<2 primeiras letras>/<chave>.wav
//
// O mesmo texto com a mesma voz dá sempre a mesma chave, então o
// segundo clique (do mesmo aluno ou de qualquer outro) toca o arquivo
// pronto, na hora e sem gastar IA. Vale para o listening do Praticar,
// a palavra tocada no quiz, os exemplos do Fred explica e a voz do
// vocabulário quando o aparelho não tem voz em inglês.
//
// O app calcula a MESMA chave (services/ttsChave.ts) e anota no
// aparelho as que já tocou: da próxima vez toca o arquivo direto, sem
// chamar a function. Se um lado mudar a regra da chave, o outro precisa
// mudar junto (test-audio-banco.mjs confere); se ficarem diferentes,
// nada quebra, só o atalho deixa de funcionar.
//
// Quando a voz ou o jeito de montar o áudio mudar (lib/tts-speakers.js),
// suba VERSAO aqui e TTS_BANCO_VERSAO em services/ttsChave.ts: os áudios novos vão para
// outra pasta e os antigos deixam de ser usados.
// ============================================================

const crypto = require("crypto");

const VERSAO = 1;

// Personagens do diálogo em forma canônica (ordem e maiúsculas não importam).
const canonFalantes = (speakers) =>
  (Array.isArray(speakers) ? speakers : [])
    .map((s) => `${String((s && s.name) || "").trim().toLowerCase()}:${String((s && s.gender) || "").trim().toLowerCase()}`)
    .sort()
    .join(",");

const textoDaChave = ({ text, voiceName, speakers }) =>
  `v${VERSAO}|${String(voiceName || "")}|${canonFalantes(speakers)}|${String(text || "").trim()}`;

const chaveDoAudio = (pedido) => crypto.createHash("sha256").update(textoDaChave(pedido), "utf8").digest("hex");

const caminhoDoAudio = (chave) => `tts_banco/v${VERSAO}/${chave.slice(0, 2)}/${chave}.wav`;

const nomeDoBucket = () => `${process.env.FIREBASE_PROJECT_ID}.firebasestorage.app`;

const urlPublica = (caminho, bucket = nomeDoBucket()) => `https://storage.googleapis.com/${bucket}/${caminho}`;

// O Gemini TTS devolve PCM cru (24 kHz, mono, 16 bits); o arquivo
// guardado leva o cabeçalho WAV para tocar direto no navegador.
const CABECALHO_WAV = 44;
const pcmToWav = (pcm, sampleRate = 24000, channels = 1, bitsPerSample = 16) => {
  const byteRate = (sampleRate * channels * bitsPerSample) / 8;
  const blockAlign = (channels * bitsPerSample) / 8;
  const header = Buffer.alloc(CABECALHO_WAV);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write("data", 36);
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
};

// O arquivo nunca muda (o nome é o próprio conteúdo): o navegador pode
// guardar por um ano e tocar as próximas vezes sem nem baixar de novo.
const METADADOS = { contentType: "audio/wav", cacheControl: "public, max-age=31536000, immutable" };

module.exports = {
  VERSAO, canonFalantes, textoDaChave, chaveDoAudio, caminhoDoAudio, nomeDoBucket, urlPublica,
  pcmToWav, CABECALHO_WAV, METADADOS,
};
