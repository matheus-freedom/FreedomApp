
import React, { useState, useEffect, useRef } from 'react';
// Áudio tocando é sinal de vida: sem isto, ouvir um listening longo
// sem tocar na tela contava como inatividade e derrubava a sessão.
import { pingActivity } from '../services/activity';
import { GeneratedContent, QuizQuestion, VoiceGender, VoiceAccent, Level, Theme, GuideCharacter } from '../types';
import { separarFalas, personagensDoDialogo } from '../services/falas';
import { generateAudioFromText, translateWordToPortuguese } from '../services/geminiService';
import FredReacao from '../v2/FredReacao';
import { reacaoDoFred, ReacaoFred } from '../v2/fredReage';
import { ArrowRight, Check, X, Home, Play, Pause, Volume2, FileText, Loader2, Languages, ChevronDown, ChevronUp, FastForward, Rewind, Image as ImageIcon, Sparkles, Gauge } from 'lucide-react';

import { showToast } from './Toast';
interface QuizScreenProps {
  content: GeneratedContent;
  onFinish: (score: number, total: number) => void;
  onHome: () => void;
  level: Level;
  theme: Theme;
  topic: string;
  // Guia (Fred/Frida) que reage aos acertos e erros. Opcional: quando
  // não vem, o quiz funciona exatamente como antes, sem balões.
  guide?: GuideCharacter;
  userName?: string;
  // Rótulo do contexto da trilha, ex.: "Season 1 · Step 3".
  journeyLabel?: string;
  // ── Retomada ────────────────────────────────────────────────
  // Questão e acertos de onde recomeçar (exercício recuperado de um
  // rascunho) e o aviso de progresso que mantém o rascunho em dia.
  initialIndex?: number;
  initialScore?: number;
  onProgress?: (index: number, score: number) => void;
}

// Singleton AudioContext para evitar overhead de criação
let sharedAudioCtx: AudioContext | null = null;

const playFeedbackSound = (isCorrect: boolean) => {
  try {
    if (!sharedAudioCtx) {
      const AudioContext = window.AudioContext || (window as any).webkitAudioContext;
      sharedAudioCtx = new AudioContext();
    }
    const ctx = sharedAudioCtx;
    if (ctx.state === 'suspended') ctx.resume();

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    
    osc.connect(gain);
    gain.connect(ctx.destination);
    
    const now = ctx.currentTime;
    
    if (isCorrect) {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(523.25, now);
      osc.frequency.exponentialRampToValueAtTime(880, now + 0.1);
      gain.gain.setValueAtTime(0.1, now);
      gain.gain.exponentialRampToValueAtTime(0.01, now + 0.3);
    } else {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(220, now);
      osc.frequency.linearRampToValueAtTime(110, now + 0.2);
      gain.gain.setValueAtTime(0.05, now);
      gain.gain.linearRampToValueAtTime(0, now + 0.3);
    }
    
    osc.start(now);
    osc.stop(now + 0.3);
  } catch (e) {
    console.warn("Audio feedback failed", e);
  }
};

export function decode(base64: string) {
  try {
    const binaryString = atob(base64);
    const bytes = new Uint8Array(binaryString.length);
    for (let i = 0; i < binaryString.length; i++) {
      bytes[i] = binaryString.charCodeAt(i);
    }
    return bytes;
  } catch (e) {
    console.error("Base64 decoding failed", e);
    return new Uint8Array(0);
  }
}

export function createWavBlob(pcmData: Uint8Array, sampleRate: number = 24000): Blob {
  if (!pcmData || pcmData.length === 0) return new Blob([], { type: 'audio/wav' });
  const header = new ArrayBuffer(44);
  const view = new DataView(header);
  const dataLen = pcmData.length;
  const writeString = (v: DataView, o: number, s: string) => {
    for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i));
  };
  writeString(view, 0, 'RIFF');
  view.setUint32(4, 36 + dataLen, true);
  writeString(view, 8, 'WAVE');
  writeString(view, 12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeString(view, 36, 'data');
  view.setUint32(40, dataLen, true);
  return new Blob([header, pcmData], { type: 'audio/wav' });
}

export const InteractiveWord: React.FC<{ word: string; voiceGender?: VoiceGender; voiceAccent?: VoiceAccent }> = ({ word, voiceGender = 'Female', voiceAccent = 'American' }) => {
  const [translation, setTranslation] = useState<string | null>(null);
  const [loadingTranslation, setLoadingTranslation] = useState(false);
  const [loadingAudio, setLoadingAudio] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  // Posição do balão de tradução NA TELA (não dentro do cartão).
  // O texto de leitura vive num contêiner com rolagem, e contêiner
  // com rolagem corta qualquer coisa que ultrapasse a borda — era
  // por isso que a tradução aparecia espremida/cortada. Com posição
  // fixa na tela, o balão flutua por cima de tudo, sem corte.
  const [tipPos, setTipPos] = useState<{ x: number; y: number } | null>(null);
  const wordRef = useRef<HTMLSpanElement | null>(null);
  const cleanWord = word.trim().replace(/[^\w\s-]/gi, '');

  const showTip = () => {
    const rect = wordRef.current?.getBoundingClientRect();
    if (!rect) return;
    // Centraliza no meio da palavra, mas nunca deixa o balão sair
    // da tela (margem de 130px de cada lado ≈ metade da largura máx).
    const margin = 130;
    const x = Math.min(Math.max(rect.left + rect.width / 2, margin), window.innerWidth - margin);
    setTipPos({ x, y: rect.top });
  };

  const handleMouseEnter = async () => {
    showTip();
    if (cleanWord.length < 2 || translation || loadingTranslation) return;
    setLoadingTranslation(true);
    try {
      const result = await translateWordToPortuguese(cleanWord);
      setTranslation(result);
    } catch (e) {
      console.error("Translation error", e);
    } finally {
      setLoadingTranslation(false);
    }
  };

  const handleClick = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!cleanWord || isPlaying || loadingAudio) return;
    
    setLoadingAudio(true);
    let audioUrl: string | null = null;
    try {
      const b64 = await generateAudioFromText(cleanWord, voiceGender as VoiceGender, voiceAccent as VoiceAccent);
      if (!b64 || b64.length < 10) throw new Error("Invalid audio data");
      
      const pcm = decode(b64);
      const blob = createWavBlob(pcm);
      audioUrl = URL.createObjectURL(blob);
      const audio = new Audio(audioUrl);
      
      audio.onplay = () => {
        setLoadingAudio(false);
        setIsPlaying(true);
      };

      audio.onended = () => {
        setIsPlaying(false);
        if (audioUrl) URL.revokeObjectURL(audioUrl);
      };
      
      await audio.play();
    } catch (error) {
      console.warn("Word audio play failed", error);
      setLoadingAudio(false);
      setIsPlaying(false);
      if (audioUrl) URL.revokeObjectURL(audioUrl);
    }
  };

  if (!cleanWord) return <span>{word}</span>;

  return (
    <span
      ref={wordRef}
      className={`group cursor-pointer inline-block mx-0.5 transition-all rounded px-0.5 ${isPlaying || loadingAudio ? 'text-[#f7931e] font-bold bg-[#f7931e]/10 scale-105' : 'hover:text-[#f7931e] hover:bg-white/5'}`}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={() => setTipPos(null)}
      onClick={handleClick}
    >
      <span className={`decoration-dotted underline-offset-4 group-hover:underline ${loadingAudio ? 'animate-pulse' : ''}`}>{word}</span>
      {tipPos && (
        <span
          className="fixed z-[950] -translate-x-1/2 pointer-events-none animate-pop"
          style={{ left: tipPos.x, top: tipPos.y - 12, transform: 'translate(-50%, -100%)' }}
        >
          <span className="bg-[#1a1a1a] text-white text-xs px-4 py-2.5 rounded-xl border-2 border-[#f7931e] shadow-[0_10px_30px_rgba(0,0,0,0.6)] whitespace-normal min-w-[110px] max-w-[240px] text-center leading-snug flex items-center justify-center gap-2">
            {loadingTranslation ? <Loader2 className="w-3.5 h-3.5 animate-spin text-[#f7931e] shrink-0" /> : <span className="font-bold break-words">{translation || "..."}</span>}
            {(isPlaying || loadingAudio) && <Volume2 className={`w-3.5 h-3.5 text-[#f7931e] shrink-0 ${loadingAudio ? 'animate-bounce' : 'animate-pulse'}`} />}
          </span>
        </span>
      )}
    </span>
  );
};

export const InteractiveText: React.FC<{ text: string; voiceGender?: VoiceGender; voiceAccent?: VoiceAccent }> = ({ text, voiceGender, voiceAccent }) => {
  const paragraphs = text.split(/\n\s*\n/);
  
  return (
    <div className="space-y-8 pt-10">
      {paragraphs.map((para, pIdx) => (
        <div key={pIdx} className="leading-relaxed whitespace-pre-wrap text-gray-100">
          {para.split(/(\s+)/).map((part, i) => (
            /^\s+$/.test(part) ? <span key={i}>{part}</span> : <InteractiveWord key={i} word={part} voiceGender={voiceGender} voiceAccent={voiceAccent} />
          ))}
        </div>
      ))}
    </div>
  );
};

const QuizScreen: React.FC<QuizScreenProps> = ({ content, onFinish, onHome, theme, level, topic, guide, userName, journeyLabel, initialIndex = 0, initialScore = 0, onProgress }) => {
  // Math.min protege contra rascunho apontando para além da última questão.
  const [currentIdx, setCurrentIdx] = useState(() => Math.max(0, Math.min(initialIndex, content.questions.length - 1)));
  // Reação do Fred à última resposta (pose + frase), sorteada no clique.
  const [reacao, setReacao] = useState<ReacaoFred | null>(null);
  const streaks = useRef({ correct: 0, wrong: 0, seq: 0 });
  const [selectedOptionIdx, setSelectedOptionIdx] = useState<number | null>(null);
  const [isAnswered, setIsAnswered] = useState(false);
  const [score, setScore] = useState(initialScore);
  const [showTranscript, setShowTranscript] = useState(false);
  const [showQuestionTranslation, setShowQuestionTranslation] = useState(false);
  const [localAudioData, setLocalAudioData] = useState<string | null>(null);
  // Vira true quando o arquivo de áudio pronto (Storage) não carrega:
  // daí em diante o exercício usa o TTS gerado no navegador.
  const [audioUrlFailed, setAudioUrlFailed] = useState(false);
  const [isGeneratingAudio, setIsGeneratingAudio] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playbackRate, setPlaybackRate] = useState(1);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const explanationRef = useRef<HTMLDivElement>(null);

  const currentQuestion: QuizQuestion = content.questions[currentIdx];
  const isListening = theme === Theme.Listening;
  const isReading = theme === Theme.Reading || theme === Theme.Business;
  const isBusiness = theme === Theme.Business;
  
  const voiceGender = content.voiceConfig?.gender || 'Female';
  const voiceAccent = content.voiceConfig?.accent || 'American';

  const audioRates = [0.5, 0.75, 1, 1.5, 2];

  useEffect(() => {
    setShowQuestionTranslation(false);
  }, [currentIdx]);

  // Avisa o App a cada TROCA de questão, para o rascunho guardar a
  // posição. Só na troca (e não a cada acerto) de propósito: se o
  // rascunho guardasse o ponto da questão atual e o aluno voltasse
  // nela, responder de novo contaria o mesmo acerto duas vezes.
  useEffect(() => {
    onProgress?.(currentIdx, score);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentIdx]);

  useEffect(() => {
    if (isAnswered && explanationRef.current) {
      explanationRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [isAnswered]);

  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
    };
  }, []);

  const formatTime = (time: number) => {
    const minutes = Math.floor(time / 60);
    const seconds = Math.floor(time % 60);
    return `${minutes}:${seconds.toString().padStart(2, '0')}`;
  };

  const handleGenerateAudio = async () => {
    // ── Caminho barato: áudio já pronto no Storage ───────────────
    // Exercícios da Journey têm o WAV gerado UMA vez pelo servidor e
    // guardado no Firebase Storage. Quando a URL existe, não se pede
    // TTS nenhum: é só tocar o arquivo.
    if (content.audioUrl && !audioUrlFailed) {
      setIsGeneratingAudio(true);
      const ok = await new Promise<boolean>((resolve) => {
        const audio = new Audio(content.audioUrl);
        // new Audio() NUNCA lança erro para URL quebrada — a falha
        // chega por onerror. Sem escutar isso, o player abriria mudo
        // e o aluno ficaria olhando um botão de "Pause" que não toca.
        audio.onerror = () => resolve(false);
        audio.onloadedmetadata = () => { setDuration(audio.duration); resolve(true); };
        audio.ontimeupdate = () => { setCurrentTime(audio.currentTime); pingActivity(); };
        audio.onended = () => { setIsPlaying(false); setCurrentTime(0); };
        audioRef.current = audio;
        // Rede lenta não é falha: passados 12s seguimos para o TTS.
        setTimeout(() => resolve(false), 12000);
      });
      if (ok) {
        setLocalAudioData(content.audioUrl);
        setIsGeneratingAudio(false);
        return;
      }
      // Arquivo indisponível: cai no caminho antigo (gerar no
      // navegador) em vez de deixar o exercício sem áudio.
      console.warn('Áudio pronto indisponível; gerando na hora.');
      audioRef.current = null;
      setAudioUrlFailed(true);
      setIsGeneratingAudio(false);
    }

    const text = content.listeningScript || content.readingText;
    if (!text) return;
    setIsGeneratingAudio(true);
    try {
      const b64 = await generateAudioFromText(text, voiceGender as VoiceGender, voiceAccent as VoiceAccent, content.speakers);
      if (!b64) throw new Error("No audio data received");
      
      setLocalAudioData(b64);
      const pcm = decode(b64);
      const blob = createWavBlob(pcm);
      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      
      audio.onloadedmetadata = () => setDuration(audio.duration);
      audio.ontimeupdate = () => { setCurrentTime(audio.currentTime); pingActivity(); };
      audio.onended = () => {
        setIsPlaying(false);
        setCurrentTime(0);
      };

      audioRef.current = audio;
    } catch (error) {
      showToast("Não foi possível carregar o áudio. Tente de novo em instantes.", 'error');
    }
    setIsGeneratingAudio(false);
  };

  const toggleAudio = () => {
    if (!audioRef.current) return;
    if (isPlaying) {
      audioRef.current.pause();
      setIsPlaying(false);
    } else {
      audioRef.current.playbackRate = playbackRate;
      audioRef.current.play().catch(console.error);
      setIsPlaying(true);
    }
  };

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!audioRef.current) return;
    const time = parseFloat(e.target.value);
    audioRef.current.currentTime = time;
    setCurrentTime(time);
  };

  const handleRateChange = (rate: number) => {
    setPlaybackRate(rate);
    if (audioRef.current) {
      audioRef.current.playbackRate = rate;
    }
  };

  const handleOptionClick = (idx: number) => {
    if (isAnswered) return;
    setSelectedOptionIdx(idx);
    setIsAnswered(true);
    const isCorrect = idx === currentQuestion.correctAnswerIndex;
    playFeedbackSound(isCorrect);
    if (isCorrect) setScore(s => s + 1);

    // Reação do Fred: a empolgação sobe com a sequência de acertos e,
    // no erro, ele anima em vez de lamentar (ver v2/fredReage.ts).
    // Contadores em ref para não disparar re-render extra.
    const seguidasAntes = streaks.current.correct, errosAntes = streaks.current.wrong;
    streaks.current.correct = isCorrect ? streaks.current.correct + 1 : 0;
    streaks.current.wrong = isCorrect ? 0 : streaks.current.wrong + 1;
    streaks.current.seq += 1;
    setReacao(reacaoDoFred({
      acertou: isCorrect, seguidas: streaks.current.correct, errosSeguidos: streaks.current.wrong,
      seguidasAntes, errosAntes, indice: currentIdx, total: content.questions.length,
      acertos: score + (isCorrect ? 1 : 0),
    }, userName));
  };

  const handleNext = () => {
    if (currentIdx < content.questions.length - 1) {
      setCurrentIdx(currentIdx + 1);
      setIsAnswered(false);
      setSelectedOptionIdx(null);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else {
      onFinish(score, content.questions.length);
    }
  };

  const isLastQuestion = currentIdx === content.questions.length - 1;
  const showAudioControls = isListening || isBusiness;
  const total = content.questions.length;
  const acertou = isAnswered && selectedOptionIdx === currentQuestion.correctAnswerIndex;
  const temApoio = isReading || isListening;
  const nomeTema = theme === Theme.Reading ? 'Leitura' : theme;
  const rotulo = `${journeyLabel ? `${journeyLabel}, ` : ''}${nomeTema}, nível ${level}`;
  // Diálogo de 2 pessoas: cada uma tem a própria voz, então o rótulo
  // mostra quem conversa em vez de "Voz feminina".
  const dupla = isListening ? personagensDoDialogo(content.listeningScript || '', content.speakers) : [];
  const vozTexto = dupla.length === 2
    ? `Conversa entre ${dupla[0]} e ${dupla[1]}`
    : `Voz ${voiceGender === 'Male' ? 'masculina' : 'feminina'}, sotaque ${({ American: 'americano', British: 'britânico', Australian: 'australiano', Indian: 'indiano' } as Record<string, string>)[voiceAccent] || 'americano'}`;

  // ── Atalhos no computador: 1 a 4 escolhem, Enter continua ────
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const alvo = e.target as HTMLElement | null;
      if (alvo && (alvo.tagName === 'INPUT' || alvo.tagName === 'TEXTAREA' || alvo.isContentEditable)) return;
      // Janela por cima (ex.: "Sair do exercício?"): as teclas são dela.
      if (document.querySelector('[aria-modal="true"]')) return;
      if (!isAnswered && /^[1-9]$/.test(e.key)) {
        const i = Number(e.key) - 1;
        if (i < currentQuestion.options.length) { e.preventDefault(); handleOptionClick(i); }
      } else if (isAnswered && e.key === 'Enter' && alvo?.tagName !== 'BUTTON') {
        // Com o foco num botão, o próprio Enter já clica nele: sem isto avançava duas questões.
        e.preventDefault(); handleNext();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const leitor = (
    <div className="v2-ex__texto">
      <InteractiveText text={content.readingText || ''} voiceGender={voiceGender as VoiceGender} voiceAccent={voiceAccent as VoiceAccent} />
    </div>
  );

  const player = (
    <div className="v2-cartao v2-ex__audio">
      {!localAudioData ? (
        <button type="button" onClick={handleGenerateAudio} disabled={isGeneratingAudio} className="v2-ex__ouvir">
          <span className="v2-ex__play" aria-hidden="true">{isGeneratingAudio ? <Loader2 className="w-6 h-6 animate-spin" /> : <Play className="w-6 h-6" fill="currentColor" />}</span>
          <span style={{ textAlign: 'left' }}>
            <span style={{ display: 'block', fontSize: 16, fontWeight: 800 }}>{isGeneratingAudio ? 'Preparando o áudio…' : 'Ouvir o áudio'}</span>
            <span className="v2-suave" style={{ display: 'block', fontSize: 13, fontWeight: 600 }}>{vozTexto}</span>
          </span>
        </button>
      ) : (
        <>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <button type="button" onClick={toggleAudio} className="v2-ex__play" aria-label={isPlaying ? 'Pausar o áudio' : 'Tocar o áudio'}>
              {isPlaying ? <Pause className="w-6 h-6" fill="currentColor" /> : <Play className="w-6 h-6" fill="currentColor" style={{ marginLeft: 2 }} />}
            </button>
            <span style={{ flex: 1, minWidth: 0 }}>
              <span style={{ display: 'block', fontSize: 16, fontWeight: 800 }}>{isBusiness ? 'Áudio da situação' : 'Áudio'}</span>
              <span className="v2-suave" style={{ display: 'block', fontSize: 13, fontWeight: 600 }}>{vozTexto}</span>
            </span>
            <button type="button" className="v2-redondo" aria-label="Voltar ao começo do áudio"
              onClick={() => { if (audioRef.current) { audioRef.current.currentTime = 0; setCurrentTime(0); } }}>
              <Rewind className="w-5 h-5" />
            </button>
          </div>
          <input type="range" min="0" max={duration || 0} step="0.1" value={currentTime} onChange={handleSeek}
            aria-label="Posição do áudio" className="v2-ex__linha-tempo" style={{ ['--p' as any]: `${duration ? (currentTime / duration) * 100 : 0}%` }} />
          <div className="v2-suave" style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, fontWeight: 700 }}>
            <span>{formatTime(currentTime)}</span><span>{formatTime(duration)}</span>
          </div>
          <div role="radiogroup" aria-label="Velocidade do áudio" className="v2-ex__velocidades">
            {audioRates.map(rate => (
              <button key={rate} type="button" role="radio" aria-checked={playbackRate === rate} className="v2-opcao" onClick={() => handleRateChange(rate)}>{rate}x</button>
            ))}
          </div>
        </>
      )}
    </div>
  );

  return (
    <div className={`v2 v2-ex${temApoio ? ' v2-ex--duplo' : ''}`}>
      <header className="v2-ex__topo">
        <button type="button" className="v2-redondo" aria-label="Sair do exercício" onClick={onHome}><X className="w-5 h-5" /></button>
        <div className="v2-ex__progresso" role="progressbar" aria-label="Progresso do exercício" aria-valuemin={0} aria-valuemax={total} aria-valuenow={currentIdx + (isAnswered ? 1 : 0)}>
          <span style={{ width: `${((currentIdx + (isAnswered ? 1 : 0)) / total) * 100}%` }} />
        </div>
        <span className="v2-ex__conta">{currentIdx + 1}/{total}</span>
      </header>

      <p className="v2-ex__rotulo">{rotulo}</p>

      <div className="v2-ex__grade">
        {temApoio && (
          <section className="v2-ex__apoio" aria-label={isReading ? 'Texto' : 'Áudio'}>
            {showAudioControls && player}
            {isReading && (
              <>
                <div className="v2-cartao v2-ex__caixa-texto">{leitor}</div>
                <p className="v2-suave" style={{ margin: '8px 2px 0', fontSize: 13, fontWeight: 600 }}>Toque numa palavra para ver a tradução e ouvir.</p>
              </>
            )}
            {isListening && (
              isAnswered ? (
                <div>
                  <button type="button" className="v2-chip" onClick={() => setShowTranscript(!showTranscript)} aria-expanded={showTranscript}>
                    <FileText className="w-4 h-4" /> {showTranscript ? 'Esconder a transcrição' : 'Ver a transcrição'}
                  </button>
                  {showTranscript && (
                    <div className="v2-cartao v2-ex__caixa-texto" style={{ marginTop: 10 }}>
                      <div className="v2-ex__texto"><InteractiveText text={separarFalas(content.listeningScript || '', content.speakers)} voiceGender={voiceGender as VoiceGender} voiceAccent={voiceAccent as VoiceAccent} /></div>
                    </div>
                  )}
                </div>
              ) : (
                <p className="v2-suave" style={{ margin: '2px 2px 0', fontSize: 13, fontWeight: 600, display: 'flex', gap: 6, alignItems: 'center' }}>
                  <FileText className="w-4 h-4" /> A transcrição aparece depois que você responder.
                </p>
              )
            )}
          </section>
        )}

        <section className="v2-ex__pergunta" aria-live="polite">
          <h1 className="v2-ex__enunciado">{currentQuestion.question}</h1>
          <div>
            <button type="button" className="v2-chip" onClick={() => setShowQuestionTranslation(!showQuestionTranslation)} aria-expanded={showQuestionTranslation}>
              <Languages className="w-4 h-4" /> {showQuestionTranslation ? 'Esconder tradução' : 'Traduzir pergunta'}
            </button>
            {showQuestionTranslation && <p className="v2-ex__traducao">{currentQuestion.questionPT || 'Tradução não disponível.'}</p>}
          </div>
          <ul className="v2-ex__opcoes">
            {currentQuestion.options.map((opt, i) => {
              const certa = i === currentQuestion.correctAnswerIndex;
              const marcada = i === selectedOptionIdx;
              const estado = !isAnswered ? '' : certa ? ' v2-ex__opcao--certa' : marcada ? ' v2-ex__opcao--errada' : ' v2-ex__opcao--apagada';
              return (
                <li key={i}>
                  <button type="button" onClick={() => handleOptionClick(i)} disabled={isAnswered} className={`v2-ex__opcao${estado}`}
                    aria-label={`${i + 1}. ${opt}${isAnswered && certa ? ', resposta certa' : isAnswered && marcada ? ', sua resposta, errada' : ''}`}>
                    <span className="v2-ex__radio" aria-hidden="true">
                      {isAnswered && certa ? <Check className="w-4 h-4" strokeWidth={3.5} /> : isAnswered && marcada ? <X className="w-4 h-4" strokeWidth={3.5} /> : null}
                    </span>
                    <span style={{ flex: 1 }}>{opt}</span>
                    <kbd className="v2-ex__tecla" aria-hidden="true">{i + 1}</kbd>
                  </button>
                </li>
              );
            })}
          </ul>
          {isAnswered && <div aria-hidden="true" className="v2-ex__respiro" />}
        </section>
      </div>

      {isAnswered && (
        <div ref={explanationRef} className={`v2-ex__retorno ${acertou ? 'v2-ex__retorno--certo' : 'v2-ex__retorno--errado'}`} role="status">
          <div className="v2-ex__retorno-caixa">
            {reacao && (
              <FredReacao
                reacao={reacao}
                veredito={!acertou ? 'Quase' : reacao.nivel === 5 ? `${score} de ${total}!` : 'Isso!'}
                sequencia={acertou ? streaks.current.correct : 0}
                detalhe={!acertou && <p className="v2-fredreage__certa">A certa era “{currentQuestion.options[currentQuestion.correctAnswerIndex]}”</p>}
              />
            )}
            {currentQuestion.explanation && <div className="v2-ex__explicacao">{currentQuestion.explanation}</div>}
            <button type="button" onClick={handleNext} className="v2-botao v2-botao--principal v2-botao--largo" style={{ height: 54, fontSize: 17 }} autoFocus>
              {isLastQuestion ? 'Ver resultado' : 'Continuar'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default QuizScreen;
