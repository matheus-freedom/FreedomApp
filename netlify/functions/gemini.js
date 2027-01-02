const { GoogleGenAI, Modality } = require("@google/genai");
const { getStorage } = require("firebase-admin/storage");
const { buildTts, accentOfVoice, cleanSpeakers } = require("./lib/tts-speakers");
const banco = require("./lib/tts-banco");
const {
  buildHeaders, hasFirebaseEnv, initFirebase, FieldValue, requireUser, isAdminDoc, HttpError, todayKey,
} = require("./lib/server-base");

// ── Segurança (dez/2026) ──────────────────────────────────────
// Esta function usa a chave paga da escola no Gemini. Até aqui ela
// atendia QUALQUER pessoa da internet que descobrisse o endereço, com
// qualquer modelo. Agora: só aluno logado e liberado, só os modelos
// que o app usa, e um teto diário de chamadas por aluno.
const ALLOWED_MODELS = ["gemini-3.5-flash"];
const DEFAULT_MODEL = "gemini-3.5-flash";

// Teto diário por aluno, por tipo de pedido (decisão do Matheus em
// 02/01/2027: proteger contra abuso e contra loops sem atrapalhar o uso
// normal). Antes era um teto único de 400 chamadas de qualquer tipo.
// Os números ficam bem acima do uso normal: a cota é de 10 exercícios por
// dia (18 com o pacote extra), e passar o mouse nas palavras do texto pede
// uma tradução por palavra. O admin não tem teto.
const TETO_DIARIO = {
  generateContent: { max: 80, msg: "Você chegou ao limite de exercícios e correções com IA por hoje. Amanhã libera de novo." },
  chat: { max: 150, msg: "O Fred já conversou bastante com você hoje! Amanhã ele volta a responder." },
  translate: { max: 500, msg: "Você chegou ao limite de traduções de palavras por hoje. Amanhã libera de novo." },
  generateAudio: { max: 300, msg: "Você chegou ao limite de áudios por hoje. Amanhã libera de novo." },
};
const TETO_OUTROS = { max: 80, msg: "Você atingiu o limite de uso da IA por hoje. Volte amanhã." };

const pickModel = (m) => (ALLOWED_MODELS.includes(m) ? m : DEFAULT_MODEL);

// Conta a chamada no dia do aluno (no total e por tipo) e recusa quando
// aquele tipo passa do teto.
const countCall = async (db, uid, user, action) => {
  if (isAdminDoc(user)) return;
  const tipo = TETO_DIARIO[action] ? action : "outros";
  const teto = TETO_DIARIO[action] || TETO_OUTROS;
  const ref = db.collection("ai_usage").doc(`${uid}_${todayKey()}`);
  const snap = await ref.get();
  const usado = snap.exists ? ((snap.data().porTipo || {})[tipo] || 0) : 0;
  if (usado >= teto.max) throw new HttpError(429, teto.msg);
  await ref.set({ uid, day: todayKey(), count: FieldValue.increment(1), porTipo: { [tipo]: FieldValue.increment(1) } }, { merge: true });
};

// Crédito do Gemini esgotado (402 do Google).
const ehSemCredito = (msg) => /prepayment credits|credits are depleted|"code"\s*:\s*402/i.test(String(msg || ""));

exports.handler = async (event) => {
  const origin = event.headers.origin || "";
  const headers = buildHeaders(origin);

  if (event.httpMethod === "OPTIONS") {
    return { statusCode: 204, headers, body: "" };
  }

  if (event.httpMethod !== "POST") {
    return { statusCode: 405, headers, body: JSON.stringify({ error: "Method not allowed" }) };
  }

  if (!process.env.GEMINI_API_KEY) {
    return {
      statusCode: 500,
      headers,
      body: JSON.stringify({ error: "Configuração de servidor incompleta." }),
    };
  }

  let body;
  try {
    body = JSON.parse(event.body);
  } catch {
    return { statusCode: 400, headers, body: JSON.stringify({ error: "JSON inválido." }) };
  }

  const { action, payload = {} } = body || {};

  if (!hasFirebaseEnv()) {
    return { statusCode: 500, headers, body: JSON.stringify({ error: "Configuração de servidor incompleta." }) };
  }
  try {
    const { db, auth } = initFirebase();
    const me = await requireUser(db, auth, event);
    await countCall(db, me.uid, me.user, action);
  } catch (e) {
    const status = e instanceof HttpError ? e.status : 500;
    if (!(e instanceof HttpError)) console.error("gemini auth:", e);
    return { statusCode: status, headers, body: JSON.stringify({ error: e instanceof HttpError ? e.message : "Erro ao conferir o acesso." }) };
  }

  const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

  try {
    if (action === "generateContent") {
      const { model, contents, config } = payload;
      const response = await ai.models.generateContent({ model: pickModel(model), contents, config });
      return {
        statusCode: 200,
        headers,
        body: JSON.stringify({ text: response.text }),
      };
    }

    if (action === "generateAudio") {
      const { text, voiceName, speakers } = payload;
      // Banco de áudios (lib/tts-banco.js): o mesmo texto com a mesma
      // voz vira UM arquivo no Storage. Com `banco: true` (app novo), a
      // resposta é só o endereço do arquivo; sem ele (aba antiga da v1
      // aberta), devolve o áudio em base64 como antes.
      const querUrl = payload.banco === true;
      const chave = banco.chaveDoAudio({ text, voiceName, speakers });
      const caminho = banco.caminhoDoAudio(chave);
      const bucket = getStorage().bucket(banco.nomeDoBucket());
      const arquivo = bucket.file(caminho);

      const [existe] = await arquivo.exists().catch(() => [false]);
      if (existe) {
        if (querUrl) {
          return { statusCode: 200, headers, body: JSON.stringify({ audioUrl: banco.urlPublica(caminho, bucket.name), doBanco: true }) };
        }
        const [wav] = await arquivo.download();
        return { statusCode: 200, headers, body: JSON.stringify({ audioData: wav.subarray(banco.CABECALHO_WAV).toString("base64"), doBanco: true }) };
      }

      // Diálogo de 2 personagens ("Nome: fala") → uma voz por
      // personagem, com o gênero deduzido do nome e o sotaque
      // acompanhando a voz que o aluno escolheu. Palavra solta,
      // narração ou texto corrido → a voz única de sempre.
      // `speakers` = personagens declarados pela IA no exercício
      // ([{ name, gender }]); decidem a voz de cada um.
      const tts = buildTts(text, { accent: accentOfVoice(voiceName), fallbackVoice: voiceName, speakers: cleanSpeakers(speakers) });
      const response = await ai.models.generateContent({
        model: "gemini-2.5-flash-preview-tts",
        contents: tts.contents,
        config: {
          responseModalities: [Modality.AUDIO],
          speechConfig: tts.speechConfig,
        },
      });
      const audioPart = response.candidates?.[0]?.content?.parts?.find(p => p.inlineData);
      const audioData = audioPart?.inlineData?.data || "";

      // Guarda antes de responder (a function congela depois da
      // resposta). Se o Storage falhar, o aluno ouve do mesmo jeito.
      let audioUrl = null;
      if (audioData) {
        try {
          await arquivo.save(banco.pcmToWav(Buffer.from(audioData, "base64")), { metadata: banco.METADADOS, public: true, resumable: false });
          audioUrl = banco.urlPublica(caminho, bucket.name);
        } catch (e) {
          console.error("tts-banco: não guardou", caminho, e?.message || e);
        }
      }
      const corpo = querUrl && audioUrl ? { audioUrl } : { audioData, audioUrl };
      return { statusCode: 200, headers, body: JSON.stringify(corpo) };
    }

    if (action === "chat") {
      const { systemInstruction, history, message, model } = payload;
      const chat = ai.chats.create({
        model: pickModel(model),
        config: { systemInstruction },
        history: history || [],
      });
      const response = await chat.sendMessage({ message });
      return {
        statusCode: 200,
        headers,
        body: JSON.stringify({ text: response.text }),
      };
    }

    if (action === "translate") {
      const { word } = payload;
      const response = await ai.models.generateContent({
        model: "gemini-3.5-flash",
        contents: `Traduza para português brasileiro. Retorne APENAS a tradução literal, uma única palavra se possível. Não inclua explicações. Palavra: "${word}"`,
        config: { thinkingConfig: { thinkingBudget: 0 } },
      });
      return {
        statusCode: 200,
        headers,
        body: JSON.stringify({ text: response.text?.trim() || "" }),
      };
    }

    return {
      statusCode: 400,
      headers,
      body: JSON.stringify({ error: `Ação desconhecida: ${action}` }),
    };

  } catch (error) {
    console.error("Erro na função Gemini:", error);
    const msg = error?.message || "";
    // Sem crédito não é "aguarde um momento": o aluno precisa saber que é temporário.
    if (ehSemCredito(msg)) {
      return {
        statusCode: 503,
        headers,
        body: JSON.stringify({ error: "A IA da Freedom está temporariamente indisponível. Tente de novo mais tarde." }),
      };
    }
    if (msg.includes("429") || msg.includes("RESOURCE_EXHAUSTED")) {
      return {
        statusCode: 429,
        headers,
        body: JSON.stringify({ error: "Limite de requisições atingido. Aguarde um momento." }),
      };
    }
    return {
      statusCode: 500,
      headers,
      body: JSON.stringify({ error: "Erro ao processar requisição com a IA." }),
    };
  }
};
