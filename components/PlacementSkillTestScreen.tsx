import React, { useState, useEffect, useRef } from 'react';
import {
  UserSession, PlacementSkill, PlacementBankEntry, PlacementQuestion, Level,
  PLACEMENT_LEVEL_ORDER, QUESTIONS_PER_LEVEL, PLACEMENT_PASS_THRESHOLD,
} from '../types';
import { api } from '../services/api';
import { generatePlacementVariation, triggerPlacementGeneration, evaluateWritingPlacement } from '../services/geminiService';
import { Check, X, HelpCircle, Send, Headphones } from 'lucide-react';
import Topo from '../v2/Topo';
import { HABILIDADE_NIVEL } from '../v2/habilidades';

interface PlacementSkillTestScreenProps {
  user: UserSession;
  skill: PlacementSkill;
  onHome: () => void;
  onComplete: (result: { level: Level; score: number; resumeFromLevel: Level }) => void;
}

// Mínimo de palavras exigido na redação do nivelamento de escrita.
const WRITING_MIN_WORDS = 40;

// Tela de espera com o Fred, igual à de "gerando exercício".
const Espera: React.FC<{ titulo: string; texto: string; pose?: string }> = ({ titulo, texto, pose = 'professor' }) => (
  <div className="v2 v2-gerando" role="status" aria-live="polite">
    <img src={`/fred/fred-${pose}.webp`} alt="" className="v2-gerando__fred" />
    <h3 style={{ margin: 0, fontSize: 24, fontWeight: 900 }}>{titulo}</h3>
    <p className="v2-suave" style={{ margin: '8px 0 0', fontSize: 15, lineHeight: 1.5, maxWidth: 320 }}>{texto}</p>
    <span className="v2-gerando__barra" aria-hidden="true"><span /></span>
  </div>
);

type Phase =
  | 'loading' | 'testing' | 'transition' | 'done' | 'error'
  | 'writing_input' | 'writing_evaluating';

const PlacementSkillTestScreen: React.FC<PlacementSkillTestScreenProps> = ({ user, skill, onHome, onComplete }) => {
  const [phase, setPhase] = useState<Phase>('loading');
  const [loadingMsg, setLoadingMsg] = useState('Preparando seu teste...');
  const [errorMsg, setErrorMsg] = useState('');

  const [bankEntry, setBankEntry] = useState<PlacementBankEntry | null>(null);

  const [startLevelIdx, setStartLevelIdx] = useState(0);
  const [levelIdx, setLevelIdx] = useState(0);
  const [qInLevel, setQInLevel] = useState(0);
  const [correctInLevel, setCorrectInLevel] = useState(0);
  const [highestPassedIdx, setHighestPassedIdx] = useState(-1);

  const [selectedOption, setSelectedOption] = useState<number | null>(null);
  const [answered, setAnswered] = useState(false);

  // Writing: texto do aluno.
  const [essayText, setEssayText] = useState('');

  const initedRef = useRef(false);

  const resolveStartLevel = (): number => {
    const results = user.gamification.placementResults || {};
    const prev = results[skill];
    const lastAny = user.gamification.lastAnyPlacementAt;
    const SIX_MONTHS = 1000 * 60 * 60 * 24 * 30 * 6;
    const resetByTime = lastAny ? (Date.now() - lastAny > SIX_MONTHS) : false;
    if (!prev || resetByTime || !prev.resumeFromLevel) return 0;
    const idx = PLACEMENT_LEVEL_ORDER.indexOf(prev.resumeFromLevel);
    return idx >= 0 ? idx : 0;
  };

  useEffect(() => {
    if (initedRef.current) return;
    initedRef.current = true;

    const init = async () => {
      try {
        setPhase('loading');

        // ── Ordem corrigida: primeiro tenta usar uma prova PRONTA ───
        // Antes, sempre que faltava variação no trimestre o aluno era
        // obrigado a ESPERAR a geração ao vivo. Em listening isso são
        // 10 chamadas de IA (5 de questões + 5 de áudio), o que passa
        // do tempo de espera do navegador: o aluno via "demorou demais"
        // mesmo quando a geração terminava bem, minutos depois.
        // Agora só espera quem realmente não tem nenhuma prova pronta;
        // as variações que faltam são geradas em segundo plano.
        let entry = await api.getRandomPlacementVariation(skill);
        const nextVar = await api.getNextVariationToGenerate(skill);

        if (!entry && nextVar !== null) {
          // Nada pronto: aqui não tem jeito, é preciso esperar.
          setLoadingMsg(skill === PlacementSkill.Listening
            ? 'Preparando seu teste e os áudios pela primeira vez (pode levar alguns minutos)...'
            : 'Preparando seu teste pela primeira vez...');
          await generatePlacementVariation(skill, nextVar, (m) => setLoadingMsg(m));
          entry = await api.getRandomPlacementVariation(skill);
        } else if (nextVar !== null) {
          // Já existe prova pronta: o aluno começa agora e o banco vai
          // se completando sozinho, sem prender ninguém na espera.
          triggerPlacementGeneration(skill, nextVar);
        }

        // Validação POR HABILIDADE: writing usa enunciado, as demais usam questões.
        if (skill === PlacementSkill.Writing) {
          if (!entry || !entry.writingPrompt) {
            throw new Error('Não foi possível carregar o tema da redação. Tente novamente.');
          }
          setBankEntry(entry);
          setPhase('writing_input');
          return;
        }

        if (!entry || !entry.questions || entry.questions.length === 0) {
          throw new Error('Não foi possível carregar as questões. Tente novamente.');
        }
        setBankEntry(entry);

        const start = resolveStartLevel();
        setStartLevelIdx(start);
        setLevelIdx(start);
        setHighestPassedIdx(start - 1);
        setQInLevel(0);
        setCorrectInLevel(0);
        setPhase('testing');
      } catch (e) {
        setErrorMsg(e instanceof Error ? e.message : 'Erro ao carregar o teste.');
        setPhase('error');
      }
    };
    init();
  }, []);

  const getQuestionsForLevel = (idx: number): PlacementQuestion[] => {
    if (!bankEntry) return [];
    const level = PLACEMENT_LEVEL_ORDER[idx];
    return (bankEntry.questions || []).filter(q => q.level === level).slice(0, QUESTIONS_PER_LEVEL);
  };

  const currentLevelQuestions = getQuestionsForLevel(levelIdx);
  const currentQuestion = currentLevelQuestions[qInLevel];
  const currentLevel = PLACEMENT_LEVEL_ORDER[levelIdx];

  // Áudio do nível atual (listening): um áudio compartilhado pelas 10 questões.
  const currentLevelAudioUrl: string | null =
    skill === PlacementSkill.Listening
      ? (bankEntry?.levelAudios?.[currentLevel] ?? null)
      : null;

  const finishTest = (passedThisLevel: boolean) => {
    const lastPassedIdx = passedThisLevel ? levelIdx : highestPassedIdx;
    const classifiedIdx = Math.max(0, lastPassedIdx);
    const classifiedLevel = PLACEMENT_LEVEL_ORDER[classifiedIdx];

    let resumeIdx: number;
    if (passedThisLevel) {
      resumeIdx = Math.min(levelIdx + 1, PLACEMENT_LEVEL_ORDER.length - 1);
    } else {
      resumeIdx = levelIdx;
    }
    const resumeFromLevel = PLACEMENT_LEVEL_ORDER[resumeIdx];

    const totalLastLevel = getQuestionsForLevel(levelIdx).length || 1;
    const score = Math.round((correctInLevel / totalLastLevel) * 100);

    setPhase('done');
    onComplete({ level: classifiedLevel, score, resumeFromLevel });
  };

  const handleAnswer = (idx: number | 'unknown') => {
    if (answered || !currentQuestion) return;
    const isUnknown = idx === 'unknown';
    setSelectedOption(isUnknown ? -1 : (idx as number));
    setAnswered(true);

    const correct = !isUnknown && currentQuestion.correctAnswerIndex === idx;
    const newCorrect = correct ? correctInLevel + 1 : correctInLevel;
    if (correct) setCorrectInLevel(newCorrect);

    setTimeout(() => {
      const nextQ = qInLevel + 1;
      if (nextQ < currentLevelQuestions.length) {
        setQInLevel(nextQ);
        setAnswered(false);
        setSelectedOption(null);
      } else {
        const totalInLevel = currentLevelQuestions.length || 1;
        const passed = (newCorrect / totalInLevel) >= PLACEMENT_PASS_THRESHOLD;
        const isLastLevel = levelIdx >= PLACEMENT_LEVEL_ORDER.length - 1;

        if (passed && !isLastLevel) {
          setHighestPassedIdx(levelIdx);
          setPhase('transition');
          setTimeout(() => {
            setLevelIdx(levelIdx + 1);
            setQInLevel(0);
            setCorrectInLevel(0);
            setAnswered(false);
            setSelectedOption(null);
            setPhase('testing');
          }, 1400);
        } else {
          finishTest(passed);
        }
      }
    }, 700);
  };

  // ── Writing: enviar a redação para avaliação ───────────────────
  const wordCount = essayText.trim().split(/\s+/).filter(Boolean).length;

  const handleSubmitEssay = async () => {
    if (wordCount < WRITING_MIN_WORDS || !bankEntry) return;
    try {
      setPhase('writing_evaluating');
      const result = await evaluateWritingPlacement(
        bankEntry.writingPrompt || '',
        essayText.trim()
      );
      setPhase('done');
      // Writing não tem progressão de níveis: a IA classifica direto.
      // O checkpoint aponta para o próprio nível classificado.
      onComplete({ level: result.level, score: result.score, resumeFromLevel: result.level });
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'Erro ao avaliar sua redação.');
      setPhase('error');
    }
  };

  const meta = HABILIDADE_NIVEL[skill];

  // ── Renders (visual da v2; a lógica acima é a mesma de antes) ──

  if (phase === 'loading') {
    return <Espera titulo={`Preparando sua prova de ${meta.nome.toLowerCase()}`} texto={loadingMsg} />;
  }

  if (phase === 'done' || phase === 'writing_evaluating') {
    return phase === 'writing_evaluating'
      ? <Espera titulo="Avaliando sua redação" texto="O Fred está lendo seu texto com atenção. Leva alguns segundos." />
      : <Espera titulo="Salvando seu resultado" texto="Só um instante." />;
  }

  if (phase === 'error') {
    return (
      <div className="v2 v2-ex">
        <div className="v2-nivel-res">
          <img src="/fred/fred-ops.webp" alt="" className="v2-nivel-res__fred" />
          <h1 className="v2-nivel-res__titulo">Não consegui abrir a prova</h1>
          <p className="v2-nivel-res__desc">{errorMsg}</p>
          <div className="v2-nivel-res__acoes">
            <button type="button" className="v2-botao v2-botao--principal v2-botao--largo" onClick={onHome}>Voltar ao nivelamento</button>
          </div>
        </div>
      </div>
    );
  }

  if (phase === 'transition') {
    const proximo = PLACEMENT_LEVEL_ORDER[levelIdx + 1];
    return (
      <div className="v2 v2-ex" role="status" aria-live="polite">
        <div className="v2-nivel-res">
          <img src="/fred/fred-vibrando.webp" alt="" className="v2-nivel-res__fred" />
          <p className="v2-nivel-res__rotulo">{meta.nome}</p>
          <h1 className="v2-nivel-res__titulo">Nível {currentLevel} concluído!</h1>
          <p className="v2-nivel-res__desc">Você acertou pelo menos 8 de 10.{proximo ? ` Agora vem o ${proximo}.` : ''}</p>
          <ol className="v2-nivel-res__escada" aria-hidden="true">
            {PLACEMENT_LEVEL_ORDER.map((l, i) => <li key={l} className={i <= levelIdx ? 'v2-feito' : i === levelIdx + 1 ? 'v2-aqui' : ''}>{l}</li>)}
          </ol>
        </div>
      </div>
    );
  }

  // ── Escrita: redação ───────────────────────────────────────────
  if (phase === 'writing_input' && bankEntry) {
    const canSubmit = wordCount >= WRITING_MIN_WORDS;
    return (
      <div className="v2 v2-ex v2-escrita">
        <Topo titulo="Sua redação" sub="Nivelamento de escrita" onVoltar={onHome} icone="fechar" rotuloVoltar="Sair da prova" />
        <div className="v2-escrita__grade" style={{ marginTop: 0 }}>
          <section className="v2-cartao" style={{ padding: 16 }} aria-label="Tema da redação">
            {bankEntry.writingPromptPT && <p style={{ margin: 0, fontSize: 18, fontWeight: 800, lineHeight: 1.4 }}>{bankEntry.writingPromptPT}</p>}
            {bankEntry.writingPrompt && <p lang="en" style={{ margin: '8px 0 0', fontSize: 15, lineHeight: 1.5, color: 'var(--texto-suave)', fontStyle: 'italic' }}>{bankEntry.writingPrompt}</p>}
            <p style={{ margin: '14px 0 0', fontSize: 14, lineHeight: 1.5, color: 'var(--texto-medio)', fontWeight: 600 }}>
              Escreva em inglês, com pelo menos {WRITING_MIN_WORDS} palavras. Quanto mais completo o texto, mais precisa fica a avaliação.
            </p>
          </section>
          <div>
            <label htmlFor="nivel-redacao" className="v2-visualmente-oculto">Seu texto, em inglês</label>
            <textarea
              id="nivel-redacao"
              lang="en"
              value={essayText}
              onChange={(e) => setEssayText(e.target.value)}
              placeholder="Write your text here, in English..."
              className="v2-escrita__caixa"
            />
            <p aria-live="polite" style={{ margin: '8px 4px 0', textAlign: 'right', fontSize: 14, fontWeight: 800, color: canSubmit ? 'var(--verde)' : 'var(--texto-suave)' }}>
              {wordCount} {wordCount === 1 ? 'palavra' : 'palavras'}{!canSubmit && ` de ${WRITING_MIN_WORDS}`}
            </p>
          </div>
        </div>
        <div className="v2-escrita__rodape">
          <button type="button" onClick={handleSubmitEssay} disabled={!canSubmit} className="v2-botao v2-botao--principal v2-botao--largo">
            <Send size={18} /> Enviar para avaliação
          </button>
        </div>
      </div>
    );
  }

  // ── Múltipla escolha (gramática, leitura e listening) ──────────
  const total = currentLevelQuestions.length || 1;
  return (
    <div className="v2 v2-ex">
      <header className="v2-ex__topo">
        <button type="button" className="v2-redondo" aria-label="Sair da prova" onClick={onHome}><X size={20} /></button>
        <div className="v2-ex__progresso" role="progressbar" aria-label="Progresso no nível" aria-valuemin={0} aria-valuemax={total} aria-valuenow={qInLevel + (answered ? 1 : 0)}>
          <span style={{ width: `${((qInLevel + (answered ? 1 : 0)) / total) * 100}%` }} />
        </div>
        <span className="v2-ex__conta">{qInLevel + 1}/{total}</span>
      </header>

      <p className="v2-ex__rotulo">{meta.nome} · nível {currentLevel}</p>

      <div className="v2-ex__grade">
        {skill === PlacementSkill.Listening && (
          <section className="v2-cartao v2-ex__audio" aria-label="Áudio do nível">
            <span className="v2-ex__audio-titulo"><Headphones size={20} /> Ouça o áudio do nível {currentLevel} e responda</span>
            {currentLevelAudioUrl ? (
              <audio controls src={currentLevelAudioUrl} preload="auto">Seu navegador não toca este áudio.</audio>
            ) : (
              <p className="v2-aviso">O áudio deste nível não carregou. Saia e tente de novo; se continuar, avise a escola.</p>
            )}
          </section>
        )}

        {skill === PlacementSkill.Reading && currentQuestion?.readingText && (
          <section className="v2-cartao v2-ex__caixa-texto" aria-label="Texto">
            <p className="v2-ex__texto" lang="en" style={{ margin: 0, whiteSpace: 'pre-line' }}>{currentQuestion.readingText}</p>
          </section>
        )}

        {currentQuestion && (
          <div className="v2-ex__pergunta">
            <div>
              <h2 className="v2-ex__enunciado" lang="en">{currentQuestion.question}</h2>
              {currentQuestion.questionPT && skill !== PlacementSkill.Grammar && (
                <p className="v2-ex__traducao">{currentQuestion.questionPT}</p>
              )}
            </div>

            <ul className="v2-ex__opcoes">
              {currentQuestion.options.map((opt, i) => {
                const certa = i === currentQuestion.correctAnswerIndex;
                const marcada = selectedOption === i;
                const estado = !answered ? '' : marcada ? (certa ? ' v2-ex__opcao--certa' : ' v2-ex__opcao--errada') : (certa && selectedOption !== -1 ? ' v2-ex__opcao--certa' : ' v2-ex__opcao--apagada');
                return (
                  <li key={i}>
                    <button type="button" className={`v2-ex__opcao${estado}`} onClick={() => handleAnswer(i)} disabled={answered} lang="en">
                      <span className="v2-ex__radio" aria-hidden="true">
                        {answered && (marcada || (certa && selectedOption !== -1)) ? (certa ? <Check size={16} strokeWidth={3} /> : <X size={16} strokeWidth={3} />) : null}
                      </span>
                      <span>{opt}</span>
                    </button>
                  </li>
                );
              })}
            </ul>

            <button type="button" onClick={() => handleAnswer('unknown')} disabled={answered}
              className={`v2-ex__naosei${selectedOption === -1 ? ' v2-ex__naosei--marcado' : ''}`}>
              <HelpCircle size={18} /> Não sei a resposta
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

export default PlacementSkillTestScreen;
