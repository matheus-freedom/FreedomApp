import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, X, Check, Lightbulb, Volume2, Loader2, RefreshCw, ThumbsUp, ThumbsDown, Zap } from 'lucide-react';
import { Level, Theme, UserSession } from '../types';
import { CatalogEntry, FRED_CATALOG, FredLesson, FredOrigin, LessonProgress, LessonQuiz, LESSON_PASS_PCT, LESSON_XP, parseBold, splitParagraphs } from '../fredExplains';
import { api } from '../services/api';
import { showToast } from './Toast';
import { saveFredDraft, loadFredDraft, clearFredDraft } from '../services/fredDraft';
import { pingActivity } from '../services/activity';
import { generateAudioFromText } from '../services/geminiService';
import { decode, createWavBlob } from './QuizScreen';
import { sons } from '../services/sons';
import { FredImagem, FredFala } from '../v2/FredReacao';
import { FredPose, reacaoDoCheckpoint } from '../v2/fredReage';

// ══════════════════════════════════════════════════════════════
// FRED EXPLICA — a aula (visual da v2)
// ──────────────────────────────────────────────────────────────
// Como funciona:
//  1) A tela pede a aula à function (api.getFredLesson). Se ela já
//     existe no banco, chega na hora. Se não, o servidor manda gerar e
//     a tela escuta o documento no Firestore até a aula aparecer.
//  2) Uma página por vez: cada seção, depois as pegadinhas, o resumo
//     e o checkpoint (uma questão por página). Ler tudo de uma vez é o
//     que faz gramática parecer um muro de texto. Seção com mini-quiz
//     só libera o "Próxima" depois da resposta.
//  3) No fim do checkpoint o servidor corrige e dá +XP uma vez por
//     tema. Quem já concluiu o tema pode pular entre as páginas.
//  O progresso fica salvo neste aparelho (fredDraft) para retomar.
// ══════════════════════════════════════════════════════════════

interface FredLessonScreenProps {
  user: UserSession;
  entry: CatalogEntry;
  onBack: () => void;
  onOpenLesson: (entry: CatalogEntry) => void;
  onUserUpdate: (u: UserSession) => void;
  // "Praticar este tema": abre um exercício normal de gramática.
  onPractice: (level: Level, theme: Theme, topic: string) => void;
  // Quando a aula foi aberta de um Step da Journey: o fim oferece o
  // exercício seguinte daquele Step em vez de "próximo tema".
  journeyOrigin?: FredOrigin | null;
  // Inicia o exercício da trilha. Devolve false se foi recusado (cota
  // do dia estourada abre o modal de compra) e o botão destrava.
  onStartJourneyExercise?: () => Promise<boolean>;
  // O voltar do celular volta uma página antes de sair da aula.
  backOverride?: React.MutableRefObject<(() => boolean) | null>;
}

type DocState = 'loading' | 'generating' | 'ready' | 'failed' | 'error';
type Pagina =
  | { tipo: 'secao'; i: number }
  | { tipo: 'pegadinhas' }
  | { tipo: 'resumo' }
  | { tipo: 'checkpoint'; i: number }
  | { tipo: 'resultado' };
type Resultado = { score: number; total: number; pct: number; passed: boolean; xpGained: number; alreadyCompleted: boolean };

// ── Texto do Fred: parágrafos + **negrito** ───────────────────
const FredTexto: React.FC<{ text: string; className?: string }> = ({ text, className = 'v2-aula__texto' }) => (
  <div className={className}>
    {splitParagraphs(text).map((p, i) => (
      <p key={i}>{parseBold(p).map((piece, j) => piece.bold ? <strong key={j}>{piece.text}</strong> : <React.Fragment key={j}>{piece.text}</React.Fragment>)}</p>
    ))}
  </div>
);
const Negrito: React.FC<{ text: string }> = ({ text }) => (
  <>{parseBold(text).map((piece, j) => piece.bold ? <strong key={j}>{piece.text}</strong> : <React.Fragment key={j}>{piece.text}</React.Fragment>)}</>
);

// ── Botão de ouvir uma frase (voz do app, com cache) ──────────
const Ouvir: React.FC<{ texto: string }> = ({ texto }) => {
  const [estado, setEstado] = useState<'parado' | 'carregando' | 'tocando'>('parado');
  const tocar = async () => {
    if (estado !== 'parado') return;
    setEstado('carregando');
    try {
      const b64 = await generateAudioFromText(texto, 'Female', 'American');
      if (!b64) throw new Error('sem áudio');
      const url = URL.createObjectURL(createWavBlob(decode(b64)));
      const a = new Audio(url);
      a.onended = () => { setEstado('parado'); URL.revokeObjectURL(url); };
      a.onerror = () => { setEstado('parado'); URL.revokeObjectURL(url); };
      setEstado('tocando');
      await a.play();
    } catch {
      setEstado('parado');
      showToast('Não consegui tocar o áudio agora.', 'error');
    }
  };
  return (
    <button type="button" className="v2-aula__ouvir" onClick={tocar} aria-label={`Ouvir: ${texto}`}>
      {estado === 'carregando' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Volume2 className="w-4 h-4" />}
    </button>
  );
};

// ── Questão com correção na hora (mini-quiz e checkpoint) ─────
const Questao: React.FC<{ quiz: LessonQuiz; escolhida: number | null; onEscolher: (i: number) => void; grande?: boolean }> = ({ quiz, escolhida, onEscolher, grande }) => {
  const respondida = escolhida !== null;
  const acertou = respondida && escolhida === quiz.correctIndex;
  return (
    <div className="v2-aula__questao">
      <p className={grande ? 'v2-ex__enunciado' : 'v2-aula__pergunta'}>{quiz.question}</p>
      <ul className="v2-ex__opcoes">
        {quiz.options.map((opt, i) => {
          const certa = i === quiz.correctIndex;
          const marcada = i === escolhida;
          const estado = !respondida ? '' : certa ? ' v2-ex__opcao--certa' : marcada ? ' v2-ex__opcao--errada' : ' v2-ex__opcao--apagada';
          return (
            <li key={i}>
              <button type="button" disabled={respondida} onClick={() => { if (i === quiz.correctIndex) sons.acerto(1); else sons.erro(); onEscolher(i); }} className={`v2-ex__opcao${estado}`}
                aria-label={`${opt}${respondida && certa ? ', resposta certa' : respondida && marcada ? ', sua resposta, errada' : ''}`}>
                <span className="v2-ex__radio" aria-hidden="true">
                  {respondida && certa ? <Check className="w-4 h-4" strokeWidth={3.5} /> : respondida && marcada ? <X className="w-4 h-4" strokeWidth={3.5} /> : null}
                </span>
                <span style={{ flex: 1 }}>{opt}</span>
              </button>
            </li>
          );
        })}
      </ul>
      {respondida && (
        <p className={`v2-aula__retorno ${acertou ? 'v2-aula__retorno--certo' : 'v2-aula__retorno--errado'}`} role="status">
          <strong>{acertou ? 'Isso! ' : 'Quase. '}</strong>
          <Negrito text={quiz.explanation || (acertou ? 'Você pegou a ideia.' : `A certa era "${quiz.options[quiz.correctIndex]}".`)} />
        </p>
      )}
    </div>
  );
};

// Frase do checkpoint com a lacuna preenchida: "She ~~lived~~ has lived here".
const FraseCorrigida: React.FC<{ quiz: LessonQuiz; marcada: number }> = ({ quiz, marcada }) => {
  const certa = quiz.options[quiz.correctIndex];
  const errada = marcada >= 0 ? quiz.options[marcada] : '';
  const m = quiz.question.match(/_{2,}/);
  if (!m || m.index === undefined) {
    return (
      <>
        <p className="v2-aula__errou-pergunta">{quiz.question}</p>
        <p className="v2-aula__errou-frase">{errada && <del>{errada}</del>}{errada && ' '}<ins>{certa}</ins></p>
      </>
    );
  }
  return (
    <p className="v2-aula__errou-frase">
      {quiz.question.slice(0, m.index)}{errada && <del>{errada}</del>}{errada && ' '}<ins>{certa}</ins>{quiz.question.slice(m.index + m[0].length)}
    </p>
  );
};

const FredLessonScreen: React.FC<FredLessonScreenProps> = ({ user, entry, onBack, onOpenLesson, onUserUpdate, onPractice, journeyOrigin = null, onStartJourneyExercise, backOverride }) => {
  const [docState, setDocState] = useState<DocState>('loading');
  const [lesson, setLesson] = useState<FredLesson | null>(null);
  const [progress, setProgress] = useState<LessonProgress | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [waitSeconds, setWaitSeconds] = useState(0);

  const [pagina, setPagina] = useState(0);
  const [maxPagina, setMaxPagina] = useState(0);
  const [sectionAnswers, setSectionAnswers] = useState<Record<number, number>>({});
  const [finalAnswers, setFinalAnswers] = useState<Record<number, number>>({});
  const [submitting, setSubmitting] = useState(false);
  const [finalResult, setFinalResult] = useState<Resultado | null>(null);
  const [vote, setVote] = useState<'up' | 'down' | null>(null);
  const [startingJourney, setStartingJourney] = useState(false);
  const rascunho = useRef<{ revealed: number; temCheckpoint: boolean } | null>(null);
  const topoRef = useRef<HTMLDivElement>(null);

  const nome = user.fullName || user.userName;
  const alreadyDone = !!progress?.completedAt;

  // ── Carrega (ou acompanha a geração) ──────────────────────────
  useEffect(() => {
    let unsub: (() => void) | null = null;
    let alive = true;
    setDocState('loading'); setLesson(null); setProgress(null); setPagina(0); setMaxPagina(0);
    setSectionAnswers({}); setFinalAnswers({}); setFinalResult(null); setVote(null); setWaitSeconds(0);
    rascunho.current = null;
    // Retomada: se este aluno já tinha começado ESTA aula, volta para onde parou.
    const draft = loadFredDraft(user.userId);
    if (draft && draft.lessonId === entry.id) {
      setSectionAnswers(draft.sectionAnswers);
      setFinalAnswers(draft.finalAnswers);
      rascunho.current = { revealed: draft.revealed, temCheckpoint: Object.keys(draft.finalAnswers || {}).length > 0 };
    }

    (async () => {
      try {
        const res = await api.getFredLesson(entry.id);
        if (!alive) return;
        if (res.status === 'ready' && res.lesson) {
          setLesson(res.lesson); setProgress(res.progress || null); setDocState('ready');
          return;
        }
        if (res.status === 'failed') { setErrorMsg(res.error || ''); setDocState('failed'); return; }
        setDocState('generating');
        unsub = api.subscribeFredLesson(entry.id, (d) => {
          if (!alive || !d) return;
          if (d.status === 'ready' && d.lesson) {
            setLesson(d.lesson); setDocState('ready');
            api.getFredProgress(user.userId).then(p => alive && setProgress(p?.lessons?.[entry.id] || null));
            unsub?.(); unsub = null;
          } else if (d.status === 'error' && (d.attempts || 0) >= 3) {
            setErrorMsg('O Fred tentou algumas vezes e não conseguiu preparar esta aula. Avise o professor, por favor.');
            setDocState('failed'); unsub?.(); unsub = null;
          } else if (d.status === 'error') {
            // Ainda há tentativas: pedir de novo faz o servidor redisparar.
            api.getFredLesson(entry.id).catch(() => {});
          }
        });
      } catch (e) {
        if (!alive) return;
        setErrorMsg(e instanceof Error ? e.message : 'Não consegui carregar a aula.');
        setDocState('error');
      }
    })();
    return () => { alive = false; unsub?.(); };
  }, [entry.id, user.userId]);

  useEffect(() => {
    if (docState !== 'generating') return;
    const t = setInterval(() => setWaitSeconds(s => s + 1), 1000);
    return () => clearInterval(t);
  }, [docState]);

  // ── As páginas da aula ───────────────────────────────────────
  const total = lesson?.sections.length || 0;
  const paginas: Pagina[] = useMemo(() => {
    if (!lesson) return [];
    const p: Pagina[] = lesson.sections.map((_, i) => ({ tipo: 'secao' as const, i }));
    if (lesson.mistakes.length) p.push({ tipo: 'pegadinhas' });
    p.push({ tipo: 'resumo' });
    lesson.finalQuiz.forEach((_, i) => p.push({ tipo: 'checkpoint', i }));
    p.push({ tipo: 'resultado' });
    return p;
  }, [lesson]);
  const primeiraCheckpoint = paginas.findIndex(p => p.tipo === 'checkpoint');
  const posResumo = paginas.findIndex(p => p.tipo === 'pegadinhas' || p.tipo === 'resumo');
  const atual: Pagina | undefined = paginas[pagina];

  // Etapas da lista lateral e da barra: seções, pegadinhas, resumo, checkpoint.
  const etapas = useMemo(() => {
    if (!lesson) return [] as { nome: string; pagina: number }[];
    const e = lesson.sections.map((s, i) => ({ nome: s.heading, pagina: i }));
    paginas.forEach((p, i) => {
      if (p.tipo === 'pegadinhas') e.push({ nome: 'Pegadinhas', pagina: i });
      if (p.tipo === 'resumo') e.push({ nome: 'Resumo', pagina: i });
    });
    if (primeiraCheckpoint >= 0) e.push({ nome: 'Checkpoint', pagina: primeiraCheckpoint });
    return e;
  }, [lesson, paginas, primeiraCheckpoint]);
  const etapaAtual = (() => {
    let k = 0;
    etapas.forEach((e, i) => { if (pagina >= e.pagina) k = i; });
    return k;
  })();

  // Aula pronta: posiciona na página do rascunho (ou tudo aberto para
  // quem já concluiu, a partir do começo).
  useEffect(() => {
    if (docState !== 'ready' || !lesson || paginas.length === 0) return;
    const r = rascunho.current;
    let inicio = 0;
    if (r) {
      if (r.temCheckpoint && primeiraCheckpoint >= 0) {
        const respondidas = Object.keys(finalAnswers).length;
        inicio = Math.min(primeiraCheckpoint + respondidas, primeiraCheckpoint + lesson.finalQuiz.length - 1);
      } else if (r.revealed > total) inicio = posResumo >= 0 ? posResumo : total;
      else inicio = Math.max(0, r.revealed - 1);
    }
    setPagina(inicio);
    setMaxPagina(m => Math.max(m, inicio));
    rascunho.current = null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [docState, lesson]);

  // Quem já concluiu pode pular entre as páginas (modo revisão).
  useEffect(() => {
    if (alreadyDone && paginas.length) setMaxPagina(paginas.length - 2);
  }, [alreadyDone, paginas.length]);

  // Salva o progresso a cada mudança (JSON pequeno no localStorage) e
  // conta como "sinal de vida" para o timer de inatividade.
  useEffect(() => {
    if (docState !== 'ready' || !lesson || finalResult) return;
    pingActivity();
    const revealed = atual?.tipo === 'secao' ? atual.i + 1 : total + 1;
    saveFredDraft(user.userId, { lessonId: entry.id, revealed, sectionAnswers, finalAnswers, origin: journeyOrigin, active: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [docState, pagina, sectionAnswers, finalAnswers]);

  // Página nova: volta ao topo.
  useEffect(() => {
    if (docState === 'ready') window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [pagina, docState]);

  // Voltar do celular: página anterior antes de sair da aula.
  useEffect(() => {
    if (!backOverride) return;
    backOverride.current = () => {
      if (docState === 'ready' && pagina > 0 && atual?.tipo !== 'resultado') { setPagina(p => p - 1); return true; }
      return false;
    };
    return () => { backOverride.current = null; };
  }, [backOverride, docState, pagina, atual]);

  const irPara = (p: number) => { setPagina(p); setMaxPagina(m => Math.max(m, p)); };

  const nextEntry = useMemo(() => {
    const same = FRED_CATALOG.filter(c => c.level === entry.level);
    return same.find(c => c.order === entry.order + 1) || null;
  }, [entry]);

  const handleSubmitFinal = async () => {
    if (!lesson || submitting) return;
    setSubmitting(true);
    try {
      const answers = lesson.finalQuiz.map((_, i) => finalAnswers[i] ?? -1);
      const r = await api.completeFredLesson(entry.id, answers);
      setFinalResult({ score: r.score, total: r.total, pct: r.pct, passed: r.passed, xpGained: r.xpGained, alreadyCompleted: r.alreadyCompleted });
      sons.fim(r.pct);
      clearFredDraft(user.userId);
      setProgress(r.progress);
      if (r.xpGained > 0 && r.totalXp !== null) {
        const today = new Date().toISOString().split('T')[0];
        onUserUpdate({
          ...user,
          gamification: {
            ...user.gamification,
            xp: r.totalXp,
            dailyXpEarned: (user.gamification.lastXpGainDate === today ? user.gamification.dailyXpEarned : 0) + r.xpGained,
            lastXpGainDate: today,
          },
        });
      }
      irPara(paginas.length - 1);
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Não consegui registrar seu checkpoint. Tente de novo.', 'error', 7000);
    }
    setSubmitting(false);
  };

  const refazerCheckpoint = () => { setFinalAnswers({}); setFinalResult(null); if (primeiraCheckpoint >= 0) setPagina(primeiraCheckpoint); };

  const handleVote = async (v: 'up' | 'down') => {
    if (vote === v) return;
    setVote(v);
    try { await api.sendFredFeedback(entry.id, v); showToast(v === 'up' ? 'Valeu! O Fred agradece.' : 'Anotado. O professor vai revisar esta aula.', 'info'); }
    catch { /* feedback é opcional */ }
  };

  const goToJourneyExercise = async () => {
    if (!onStartJourneyExercise || startingJourney) return;
    setStartingJourney(true);
    const ok = await onStartJourneyExercise();
    if (!ok) setStartingJourney(false);
  };

  const retryLoad = async () => {
    setDocState('loading');
    try {
      const res = await api.getFredLesson(entry.id);
      if (res.status === 'ready' && res.lesson) { setLesson(res.lesson); setProgress(res.progress || null); setDocState('ready'); }
      else if (res.status === 'failed') { setErrorMsg(res.error || ''); setDocState('failed'); }
      else { setDocState('generating'); setWaitSeconds(0); }
    } catch (e) { setErrorMsg(e instanceof Error ? e.message : 'Erro'); setDocState('error'); }
  };

  // ── Estados de carregamento ───────────────────────────────────
  if (docState !== 'ready' || !lesson || !atual) {
    return (
      <div className="v2 v2-aula">
        <header className="v2-aula__topo">
          <button type="button" className="v2-redondo" aria-label={journeyOrigin ? 'Voltar à trilha' : 'Voltar aos temas'} onClick={onBack}><ChevronLeft className="w-5 h-5" /></button>
          <div style={{ minWidth: 0 }}>
            <p className="v2-aula__titulo">{entry.topic}</p>
            <p className="v2-aula__sub">Fred explica · {entry.level}</p>
          </div>
        </header>
        <div className="v2-aula__espera">
          {docState === 'loading' && (<><Loader2 className="w-10 h-10 animate-spin" style={{ color: 'var(--laranja)' }} /><p className="v2-aula__espera-titulo">Abrindo a aula...</p></>)}
          {docState === 'generating' && (<>
            <img src="/fred/fred-professor.webp" alt="" className="v2-aula__espera-fred" />
            <p className="v2-aula__espera-titulo">O Fred está escrevendo esta aula</p>
            <p className="v2-suave" style={{ margin: 0, maxWidth: 420, lineHeight: 1.5 }}>Você é a primeira pessoa a abrir <strong style={{ color: 'var(--texto)' }}>{entry.topic}</strong>. Leva cerca de um minuto; depois ela abre na hora para todo mundo.</p>
            <span className="v2-pilula" style={{ marginTop: 6 }}><Loader2 className="w-4 h-4 animate-spin" /> {waitSeconds}s</span>
            {waitSeconds > 150 && (
              <button type="button" className="v2-botao" style={{ marginTop: 8 }} onClick={retryLoad}><RefreshCw className="w-4 h-4" /> Tentar de novo</button>
            )}
          </>)}
          {(docState === 'failed' || docState === 'error') && (<>
            <img src="/fred/fred-triste.webp" alt="" className="v2-aula__espera-fred" />
            <p className="v2-aula__espera-titulo">Não deu desta vez</p>
            <p className="v2-suave" style={{ margin: 0, maxWidth: 420, lineHeight: 1.5 }}>{errorMsg}</p>
            <div style={{ display: 'flex', gap: 10, marginTop: 8 }}>
              <button type="button" className="v2-botao v2-botao--principal" onClick={retryLoad}><RefreshCw className="w-4 h-4" /> Tentar de novo</button>
              <button type="button" className="v2-botao" onClick={onBack}>Voltar</button>
            </div>
          </>)}
        </div>
      </div>
    );
  }

  // ── Botão de baixo (avançar) ──────────────────────────────────
  const proxima = paginas[pagina + 1];
  let rotulo = 'Continuar';
  let podeAvancar = true;
  let acao = () => irPara(pagina + 1);
  if (atual.tipo === 'secao') {
    const s = lesson.sections[atual.i];
    podeAvancar = s.quiz.length === 0 || sectionAnswers[atual.i] !== undefined;
    rotulo = !podeAvancar ? 'Responda para continuar' : proxima?.tipo === 'secao' ? 'Próxima seção' : proxima?.tipo === 'pegadinhas' ? 'Ver as pegadinhas' : 'Ver o resumo';
  } else if (atual.tipo === 'pegadinhas') {
    rotulo = 'Ver o resumo';
  } else if (atual.tipo === 'resumo') {
    rotulo = alreadyDone ? 'Refazer o checkpoint' : 'Fazer o checkpoint';
    acao = () => { if (alreadyDone) setFinalAnswers({}); setFinalResult(null); irPara(pagina + 1); };
  } else if (atual.tipo === 'checkpoint') {
    podeAvancar = finalAnswers[atual.i] !== undefined && !submitting;
    const ultima = atual.i === lesson.finalQuiz.length - 1;
    rotulo = submitting ? 'Corrigindo...' : !podeAvancar ? 'Escolha uma resposta' : ultima ? 'Ver resultado' : 'Próxima questão';
    if (ultima) acao = handleSubmitFinal;
  }

  const subtitulo = atual.tipo === 'secao' ? `${entry.level}, seção ${atual.i + 1} de ${total}`
    : atual.tipo === 'pegadinhas' ? `${entry.level}, pegadinhas`
    : atual.tipo === 'resumo' ? `${entry.level}, resumo`
    : atual.tipo === 'checkpoint' ? `Checkpoint, questão ${atual.i + 1} de ${lesson.finalQuiz.length}`
    : journeyOrigin ? `Aberta pela Jornada: ${journeyOrigin.stepLabel}` : `Fred explica · ${entry.level}`;

  // Fred da lateral (computador): a "cara" da seção.
  const poseLado: FredPose = atual.tipo === 'secao' ? (lesson.sections[atual.i].mood as FredPose) || 'professor'
    : atual.tipo === 'pegadinhas' ? 'ops' : atual.tipo === 'resumo' ? 'joinha' : atual.tipo === 'checkpoint' ? 'torcendo' : 'professor';

  // ── Conteúdo de cada página ───────────────────────────────────
  let corpo: React.ReactNode = null;
  if (atual.tipo === 'secao') {
    const s = lesson.sections[atual.i];
    corpo = (
      <>
        {atual.i === 0 && (
          <div className="v2-aula__gancho">
            <img src="/fred/fred-perfil-rosto.webp" alt="" />
            <FredTexto text={lesson.hook} className="v2-aula__gancho-texto" />
          </div>
        )}
        <h1 className="v2-aula__h1">{s.heading}</h1>
        <FredTexto text={s.body} />
        {(s.ptAnalogy || s.examples.length > 0) && (
          <div className="v2-aula__caixa">
            <p className="v2-aula__caixa-rotulo">{s.ptAnalogy ? 'E no português?' : 'Exemplos'}</p>
            {s.ptAnalogy && <FredTexto text={s.ptAnalogy} className="v2-aula__texto v2-aula__texto--caixa" />}
            {s.examples.length > 0 && (
              <ul className="v2-aula__exemplos">
                {s.examples.map((ex, i) => (
                  <li key={i}>
                    <Ouvir texto={ex.en} />
                    <div style={{ minWidth: 0 }}>
                      <p lang="en" className="v2-aula__ex-en">{ex.en}</p>
                      <p className="v2-aula__ex-pt">{ex.pt}{ex.note ? <> <span className="v2-aula__ex-nota">{ex.note}</span></> : null}</p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
        {s.tip && (
          <p className="v2-aula__dica"><Lightbulb className="w-5 h-5" aria-hidden="true" /><span><Negrito text={s.tip} /></span></p>
        )}
        {s.quiz.length > 0 && (
          <div>
            <p className="v2-aula__voce-pegou">Você pegou?</p>
            <Questao quiz={s.quiz[0]} escolhida={sectionAnswers[atual.i] ?? null} onEscolher={(i) => setSectionAnswers(a => ({ ...a, [atual.i]: i }))} />
          </div>
        )}
      </>
    );
  } else if (atual.tipo === 'pegadinhas') {
    corpo = (
      <>
        <h1 className="v2-aula__h1">Pegadinhas para brasileiros</h1>
        <p className="v2-suave" style={{ margin: '-4px 0 0', fontWeight: 600 }}>Os erros que o Fred mais vê neste tema.</p>
        <ul className="v2-aula__pegadinhas">
          {lesson.mistakes.map((m, i) => (
            <li key={i} className="v2-cartao">
              <p className="v2-aula__errado"><X className="w-4 h-4" aria-hidden="true" /><del lang="en">{m.wrong}</del></p>
              <p className="v2-aula__certo"><Check className="w-4 h-4" aria-hidden="true" /><span lang="en">{m.right}</span></p>
              {m.why && <p className="v2-aula__porque">{m.why}</p>}
            </li>
          ))}
        </ul>
      </>
    );
  } else if (atual.tipo === 'resumo') {
    corpo = (
      <>
        <h1 className="v2-aula__h1">Resumo do Fred</h1>
        <ul className="v2-aula__resumo v2-cartao">
          {lesson.summary.map((line, i) => (
            <li key={i}><Check className="w-4 h-4" aria-hidden="true" /><span><Negrito text={line} /></span></li>
          ))}
        </ul>
        <p className="v2-suave" style={{ margin: 0, fontWeight: 600, lineHeight: 1.5 }}>
          {alreadyDone
            ? `Você já concluiu este tema (melhor nota ${progress?.bestPct ?? 0}%). Refazer o checkpoint é só para revisar.`
            : `Agora o checkpoint: ${lesson.finalQuiz.length} questões. Acerte ${LESSON_PASS_PCT}% ou mais e ganhe +${LESSON_XP} XP.`}
        </p>
      </>
    );
  } else if (atual.tipo === 'checkpoint') {
    const q = lesson.finalQuiz[atual.i];
    corpo = (
      <>
        <p className="v2-aula__voce-pegou" style={{ marginTop: 4 }}>Checkpoint</p>
        {atual.i === 0 && !alreadyDone && <p className="v2-suave" style={{ margin: '-6px 0 0', fontSize: 14, fontWeight: 600 }}>Acerte {LESSON_PASS_PCT}% ou mais e ganhe +{LESSON_XP} XP.</p>}
        <Questao quiz={q} grande escolhida={finalAnswers[atual.i] ?? null} onEscolher={(c) => setFinalAnswers(a => ({ ...a, [atual.i]: c }))} />
      </>
    );
  } else if (atual.tipo === 'resultado' && finalResult) {
    const fred = reacaoDoCheckpoint(finalResult.pct, nome);
    const erradas = lesson.finalQuiz.map((q, i) => ({ q, marcada: finalAnswers[i] ?? -1 })).filter(x => x.marcada !== x.q.correctIndex);
    corpo = (
      <>
        <div className="v2-aula__placar">
          <FredImagem pose={fred.pose} className={`v2-aula__placar-fred v2-aula__placar-fred--n${fred.nivel}`} />
          <div style={{ minWidth: 0 }}>
            <p className="v2-aula__caixa-rotulo" style={{ margin: 0 }}>Checkpoint</p>
            <p className="v2-aula__placar-num">{finalResult.score} de {finalResult.total}</p>
            <FredFala fala={fred.fala} className="v2-aula__placar-frase" />
            {finalResult.xpGained > 0 && <span className="v2-pilula" style={{ marginTop: 8 }}><Zap className="w-4 h-4" aria-hidden="true" /> +{finalResult.xpGained} XP</span>}
            {finalResult.passed && finalResult.xpGained === 0 && (
              <p className="v2-suave" style={{ margin: '8px 0 0', fontSize: 13, fontWeight: 600 }}>{finalResult.alreadyCompleted ? 'Tema já concluído antes: refazer não vale XP.' : 'Teto diário de XP atingido; a conclusão foi registrada.'}</p>
            )}
            {!finalResult.passed && (
              <p className="v2-suave" style={{ margin: '8px 0 0', fontSize: 13, fontWeight: 600 }}>Para concluir o tema, acerte {LESSON_PASS_PCT}% ou mais. Pode tentar quantas vezes quiser.</p>
            )}
          </div>
        </div>
        {erradas.length > 0 && (
          <div className="v2-cartao v2-aula__errou">
            <p className="v2-aula__caixa-rotulo">O que você errou</p>
            {erradas.map(({ q, marcada }, i) => (
              <div key={i} className="v2-aula__errou-item">
                <FraseCorrigida quiz={q} marcada={marcada} />
                {q.explanation && <p className="v2-aula__porque"><Negrito text={q.explanation} /></p>}
              </div>
            ))}
          </div>
        )}
        <div className="v2-aula__voto">
          <p style={{ margin: 0, fontWeight: 700 }}>Esta explicação ajudou?</p>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="v2-chip" aria-pressed={vote === 'up'} onClick={() => handleVote('up')}><ThumbsUp className="w-4 h-4" /> Sim</button>
            <button type="button" className="v2-chip" aria-pressed={vote === 'down'} onClick={() => handleVote('down')}><ThumbsDown className="w-4 h-4" /> Não muito</button>
          </div>
        </div>
      </>
    );
  }

  // ── Rodapé ────────────────────────────────────────────────────
  let rodape: React.ReactNode;
  if (atual.tipo === 'resultado' && finalResult) {
    const principal = journeyOrigin
      ? <button type="button" className="v2-botao v2-botao--principal v2-botao--largo v2-aula__botao" disabled={startingJourney} onClick={goToJourneyExercise}>{startingJourney ? <><Loader2 className="w-5 h-5 animate-spin" /> Preparando o exercício...</> : `Fazer o exercício do ${journeyOrigin.stepLabel}`}</button>
      : !finalResult.passed
        ? <button type="button" className="v2-botao v2-botao--principal v2-botao--largo v2-aula__botao" onClick={refazerCheckpoint}>Refazer o checkpoint</button>
        : nextEntry
          ? <button type="button" className="v2-botao v2-botao--principal v2-botao--largo v2-aula__botao" onClick={() => onOpenLesson(nextEntry)}>Próximo tema: {nextEntry.topic}</button>
          : <button type="button" className="v2-botao v2-botao--principal v2-botao--largo v2-aula__botao" onClick={() => onPractice(entry.level, Theme.Grammar, entry.topic)}>Praticar este tema</button>;
    const secundario = journeyOrigin
      ? (!finalResult.passed ? <button type="button" className="v2-chip v2-chip--texto" onClick={refazerCheckpoint}>Refazer o checkpoint</button> : <button type="button" className="v2-chip v2-chip--texto" onClick={onBack}>Voltar à trilha</button>)
      : finalResult.passed && nextEntry
        ? <button type="button" className="v2-chip v2-chip--texto" onClick={() => onPractice(entry.level, Theme.Grammar, entry.topic)}>Praticar este tema</button>
        : !finalResult.passed
          ? <button type="button" className="v2-chip v2-chip--texto" onClick={() => onPractice(entry.level, Theme.Grammar, entry.topic)}>Praticar este tema</button>
          : <button type="button" className="v2-chip v2-chip--texto" onClick={onBack}>Todos os temas</button>;
    rodape = <>{principal}{secundario}</>;
  } else {
    rodape = (
      <>
        {/* Veio da trilha e já concluiu o tema: o exercício do Step fica a um toque. */}
        {journeyOrigin && alreadyDone && atual.tipo !== 'checkpoint' && (
          <button type="button" className="v2-chip v2-chip--texto" disabled={startingJourney} onClick={goToJourneyExercise}>{startingJourney ? 'Preparando...' : `Pular para o exercício do ${journeyOrigin.stepLabel}`}</button>
        )}
        <button type="button" className="v2-botao v2-botao--principal v2-botao--largo v2-aula__botao" disabled={!podeAvancar} onClick={acao}>
          {submitting && <Loader2 className="w-5 h-5 animate-spin" />}{rotulo}
        </button>
      </>
    );
  }

  return (
    <div className="v2 v2-aula" ref={topoRef}>
      <header className="v2-aula__topo">
        {atual.tipo === 'resultado'
          ? <button type="button" className="v2-redondo" aria-label={journeyOrigin ? 'Voltar à trilha' : 'Voltar aos temas'} onClick={onBack}><X className="w-5 h-5" /></button>
          : <button type="button" className="v2-redondo" aria-label={journeyOrigin ? 'Voltar à trilha' : 'Voltar aos temas'} onClick={onBack}><ChevronLeft className="w-5 h-5" /></button>}
        <div style={{ minWidth: 0, flex: 1 }}>
          <p className="v2-aula__titulo">{entry.topic}</p>
          <p className="v2-aula__sub">{subtitulo}</p>
        </div>
      </header>
      {atual.tipo !== 'resultado' && (
        <div className="v2-aula__segmentos" role="progressbar" aria-label="Progresso na aula" aria-valuemin={1} aria-valuemax={etapas.length} aria-valuenow={etapaAtual + 1}>
          {etapas.map((e, i) => <span key={i} className={i < etapaAtual ? 'feito' : i === etapaAtual ? 'atual' : ''} />)}
        </div>
      )}

      <div className="v2-aula__grade">
        <aside className="v2-aula__lado" aria-label="Nesta aula">
          <p className="v2-aula__lado-titulo">Nesta aula</p>
          <ol>
            {etapas.map((e, i) => {
              const liberada = e.pagina <= maxPagina;
              const estado = atual.tipo === 'resultado' || i < etapaAtual ? 'feita' : i === etapaAtual ? 'atual' : '';
              return (
                <li key={i}>
                  <button type="button" disabled={!liberada || atual.tipo === 'resultado' || e.pagina === pagina} onClick={() => irPara(e.pagina)} className={`v2-aula__etapa ${estado}`} aria-current={i === etapaAtual && atual.tipo !== 'resultado' ? 'step' : undefined}>
                    <span className="v2-aula__etapa-num" aria-hidden="true">{estado === 'feita' ? <Check className="w-4 h-4" strokeWidth={3} /> : i + 1}</span>
                    <span>{e.nome}</span>
                  </button>
                </li>
              );
            })}
          </ol>
          <FredImagem pose={poseLado} className="v2-aula__lado-fred" />
        </aside>
        <section className="v2-aula__conteudo" key={pagina} aria-live="polite">{corpo}</section>
      </div>

      <div className="v2-aula__rodape">
        <div className="v2-aula__rodape-dentro">{rodape}</div>
      </div>
    </div>
  );
};

export default FredLessonScreen;
