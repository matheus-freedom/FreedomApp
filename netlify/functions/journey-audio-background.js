// ============================================================
// FREEDOMAPP — Function: journey-audio-background
// ------------------------------------------------------------
// Gera UMA vez o áudio (TTS) de um exercício de listening da
// Journey e guarda o arquivo no Firebase Storage, gravando a URL
// dentro do próprio exercício em journey_bank.
//
// Por que separado da journey-content? Porque o TTS de um roteiro
// de 150+ palavras leva vários segundos e a function síncrona tem
// só 26s no total. Aqui a Netlify dá 15 minutos (sufixo
// "-background"), então o texto do exercício chega rápido ao aluno
// e o áudio é preparado em paralelo.
//
// Economia: o PRIMEIRO aluno que abre um listening ouve o áudio
// gerado na hora pelo navegador (caminho antigo, que continua
// funcionando); a partir do segundo, todos tocam o arquivo pronto
// do Storage. Sem isto, cada aluno gastaria uma geração de TTS no
// mesmo exercício, para sempre.
//
// Idempotente de propósito: se o exercício já tem audioUrl, a
// função sai na hora sem chamar a IA. É isso que impede alguém de
// disparar a rota repetidamente para queimar créditos.
// ============================================================

const { GoogleGenAI, Modality } = require("@google/genai");
const { initializeApp, getApps, cert } = require("firebase-admin/app");
const { getFirestore, FieldValue } = require("firebase-admin/firestore");
const { getStorage } = require("firebase-admin/storage");
const { verifyBankId } = require("./lib/journey-sign");
const { AUDIO_VERSION, BANK_TTS, buildTts, audioIsCurrent } = require("./lib/tts-speakers");
const crypto = require("crypto");

// Voz usada quando o roteiro NÃO é um diálogo de 2 personagens
// (narração, anúncio, podcast). Diálogos ganham uma voz por
// personagem, com o gênero deduzido do nome — ver lib/tts-speakers.js.
// Quantas vezes tentar antes de desistir de um roteiro problemático.
const MAX_FAILS = 3;
// Janela da trava: outra tentativa do MESMO áudio só depois disso.
const LOCK_MS = 5 * 60 * 1000;

const initFirebase = () => {
  if (getApps().length === 0) {
    initializeApp({
      credential: cert({
        projectId: process.env.FIREBASE_PROJECT_ID,
        clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
        privateKey: process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, "\n"),
      }),
      storageBucket: `${process.env.FIREBASE_PROJECT_ID}.firebasestorage.app`,
    });
  }
  return { db: getFirestore(), bucket: getStorage().bucket() };
};

// O TTS do Gemini devolve PCM 16-bit/24kHz/mono sem cabeçalho; sem
// os 44 bytes de WAV na frente, nenhum navegador toca o arquivo.
const pcmToWav = (pcmBuffer, sampleRate = 24000, channels = 1, bitsPerSample = 16) => {
  const byteRate = (sampleRate * channels * bitsPerSample) / 8;
  const blockAlign = (channels * bitsPerSample) / 8;
  const dataSize = pcmBuffer.length;
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + dataSize, 4);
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
  header.writeUInt32LE(dataSize, 40);
  return Buffer.concat([header, pcmBuffer]);
};

exports.handler = async (event) => {
  if (event.httpMethod !== "POST") return { statusCode: 405, body: "Method not allowed" };
  if (!process.env.GEMINI_API_KEY || !process.env.FIREBASE_PROJECT_ID) {
    console.error("journey-audio: configuração incompleta.");
    return { statusCode: 500, body: "config" };
  }

  let bankId, signature;
  try {
    const parsed = JSON.parse(event.body || "{}");
    bankId = String(parsed.bankId || "");
    signature = parsed.signature;
  } catch { return { statusCode: 400, body: "bad json" }; }
  // Formatos aceitos: jornada_sN_nN_listening (Journey) e
  // xmas_dDD_NIVEL_VERTENTE_SLOT (Christmas Challenge, coleção
  // xmas_bank). Qualquer outra coisa sai fora.
  const isXmas = /^xmas_d(0[1-9]|1\d|2[0-4])_(A1|A2|B1|B2|C1)_(work|travel|general|kids)_[0-2]$/.test(bankId);
  if (!isXmas && !/^[a-z]+_s\d_n\d{1,2}_listening$/.test(bankId)) return { statusCode: 400, body: "bad id" };
  // Só a journey-content sabe assinar (ver lib/journey-sign.js).
  if (!verifyBankId(bankId, signature)) {
    console.warn("journey-audio: chamada sem assinatura válida", bankId);
    return { statusCode: 401, body: "unauthorized" };
  }

  const { db, bucket } = initFirebase();
  const ref = db.collection(isXmas ? "xmas_bank" : "journey_bank").doc(bankId);

  try {
    const snap = await ref.get();
    if (!snap.exists) return { statusCode: 404, body: "not found" };
    const data = snap.data();
    const script = data?.content?.listeningScript;
    if (!script) return { statusCode: 400, body: "sem roteiro" };
    // "Já existe" só vale se o áudio tiver as vozes que a lógica atual
    // escolheria (audioIsCurrent). Áudio com voz única num diálogo, ou
    // mulher no lugar de homem, é regenerado — é assim que os
    // exercícios antigos do banco são corrigidos.
    if (audioIsCurrent(data)) {
      return { statusCode: 200, body: "já existe" };
    }
    // Diálogo de 2 personagens → uma voz por personagem (gênero
    // declarado pela IA ou deduzido do nome); qualquer outro formato →
    // voz única. A assinatura (ex.: "multi:Dylan=Puck|Gustavo=Charon")
    // vai para o banco junto com o áudio.
    const tts = buildTts(script, { ...BANK_TTS, speakers: data?.content?.speakers });

    // Trava contra duas gerações simultâneas + desistência após
    // MAX_FAILS. Sem o contador, um roteiro que o TTS não consegue
    // ler (caractere estranho, tamanho) faria CADA visita de aluno
    // disparar uma geração paga nova — para sempre. Com ele, a
    // plataforma tenta 3 vezes, desiste e o aluno cai no caminho
    // antigo (áudio gerado no navegador), sem prejuízo do exercício.
    const claimed = await db.runTransaction(async (tx) => {
      const s = await tx.get(ref);
      const d = s.data() || {};
      if (audioIsCurrent(d)) return false;
      // Contador de falhas vale por combinação de vozes: uma tentativa
      // antiga pode ter desistido por um problema que não existe mais.
      const fails = d.audioFailSig === tts.signature ? (d.audioFailCount || 0) : 0;
      if (fails >= MAX_FAILS) return false;
      if (d.audioLockAt && Date.now() - d.audioLockAt < LOCK_MS) return false;
      tx.update(ref, { audioLockAt: Date.now(), audioFailCount: fails, audioFailSig: tts.signature });
      return true;
    });
    if (!claimed) return { statusCode: 200, body: "em andamento, pronto ou desistido" };

    const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash-preview-tts",
      contents: tts.contents,
      config: {
        responseModalities: [Modality.AUDIO],
        speechConfig: tts.speechConfig,
      },
    });
    const part = response.candidates?.[0]?.content?.parts?.find(p => p.inlineData);
    if (!part?.inlineData?.data) throw new Error("TTS não retornou áudio.");

    // O arquivo novo vai num caminho VERSIONADO. Gravar por cima do
    // caminho antigo não daria certo: o Storage serve com cache
    // público e navegadores continuariam tocando o áudio velho.
    // O nome leva um pedaço da assinatura das vozes: se o exercício for
    // regenerado de novo um dia, o arquivo novo nunca cai no cache do velho.
    const sigHash = crypto.createHash("sha1").update(tts.signature).digest("hex").slice(0, 8);
    const filePath = `${isXmas ? "xmas_audio" : "journey_audio"}/v${AUDIO_VERSION}/${bankId}_${sigHash}.wav`;
    const file = bucket.file(filePath);
    await file.save(pcmToWav(Buffer.from(part.inlineData.data, "base64")), {
      metadata: { contentType: "audio/wav" },
      public: true,
    });
    const audioUrl = `https://storage.googleapis.com/${bucket.name}/${filePath}`;

    const previousUrl = data?.content?.audioUrl || "";
    await ref.update({
      "content.audioUrl": audioUrl,
      // Roteiro com uma fala por linha: a transcrição fica legível
      // também para quem ainda está na versão atual do app.
      "content.listeningScript": tts.text,
      audioVersion: AUDIO_VERSION, audioVoices: tts.signature,
      audioLockAt: null, audioFailCount: 0, audioFailSig: null, audioReadyAt: Date.now(),
    });

    // Apaga o arquivo anterior (vozes erradas). Best-effort.
    const prefix = `https://storage.googleapis.com/${bucket.name}/`;
    if (previousUrl.startsWith(prefix) && previousUrl !== audioUrl) {
      await bucket.file(previousUrl.slice(prefix.length)).delete().catch(() => {});
    }

    // Remove o arquivo antigo (voz errada) do Storage — pedido do
    // Matheus. Best-effort: se a exclusão falhar, o arquivo fica
    // órfão mas ninguém mais aponta para ele.
    if (!isXmas) await bucket.file(`journey_audio/${bankId}.wav`).delete().catch(() => {});

    console.log("journey-audio pronto:", bankId, tts.multi ? `(2 vozes: ${tts.speakers.map(s => `${s.speaker}=${s.voiceName}`).join(", ")})` : "(voz única)");
    return { statusCode: 200, body: audioUrl };
  } catch (error) {
    console.error("journey-audio:", error);
    // Solta a trava e conta a falha: depois de MAX_FAILS a
    // plataforma para de tentar (e de gastar) neste exercício.
    await ref.update({ audioLockAt: null, audioFailCount: FieldValue.increment(1) }).catch(() => {});
    return { statusCode: 500, body: "erro" };
  }
};
