import React, { useEffect, useMemo, useRef, useState } from 'react';
import { sons } from '../services/sons';
import { GeneratedContent, GapItem, Level, Theme, GuideCharacter } from '../types';
import FredReacao from '../v2/FredReacao';
import { reacaoDoFred, ReacaoFred } from '../v2/fredReage';
import { Home, Check, X, ArrowRight, Lightbulb, Languages, Sparkles, PenLine } from 'lucide-react';

// ══════════════════════════════════════════════════════════════
// EXERCÍCIO DE ESCRITA POR LACUNAS (Seasons 1 e 2)
// ──────────────────────────────────────────────────────────────
// O aluno digita a palavra que falta e a correção acontece AQUI, no
// navegador. Duas vantagens: o feedback é instantâneo (nada de
// esperar a IA) e não gasta um único token para corrigir.
//
// A comparação é tolerante de propósito — o objetivo é testar a
// estrutura gramatical, não a digitação: ignora maiúsculas, espaços
// extras, pontuação final e aceita tanto ' quanto ’ nas contrações.
// Cada frase ainda traz uma lista de respostas alternativas geradas
// junto com o exercício (ex.: "is not" e "isn't").
// ══════════════════════════════════════════════════════════════

const normalize = (s: string): string =>
  String(s || '')
    .toLowerCase()
    .replace(/[’‘`´]/g, "'")     // apóstrofos "bonitos" viram o simples
    .replace(/[.,!?;:]+$/g, '')  // pontuação no fim não reprova ninguém
    .replace(/\s+/g, ' ')
    .trim();

const isCorrectAnswer = (typed: string, item: GapItem): boolean => {
  const t = normalize(typed);
  if (!t) return false;
  const accepted = [item.answer, ...(item.alternatives || [])].map(normalize).filter(Boolean);
  return accepted.includes(t);
};

interface GapFillScreenProps {
  content: GeneratedContent;
  level: Level;
  theme: Theme;
  topic: string;
  onFinish: (score: number, total: number) => void;
  onHome: () => void;
  guide?: GuideCharacter;
  userName?: string;
  // Retomada (ver QuizScreen): de onde recomeçar + aviso de progresso.
  initialIndex?: number;
  initialScore?: number;
  onProgress?: (index: number, score: number) => void;
}

const GapFillScreen: React.FC<GapFillScreenProps> = ({ content, level, topic, onFinish, onHome, guide, userName, initialIndex = 0, initialScore = 0, onProgress }) => {
  const items = useMemo(() => content.gapItems || [], [content.gapItems]);
  const [idx, setIdx] = useState(() => Math.max(0, Math.min(initialIndex, (content.gapItems?.length || 1) - 1)));
  const [typed, setTyped] = useState('');
  const [checked, setChecked] = useState(false);
  const [score, setScore] = useState(initialScore);
  // Só na troca de lacuna (ver o mesmo comentário no QuizScreen).
  useEffect(() => {
    onProgress?.(idx, score);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idx]);
  const [showHint, setShowHint] = useState(false);
  const [showTranslation, setShowTranslation] = useState(false);
  // Reação do Fred à última resposta (ver v2/fredReage.ts).
  const [reacao, setReacao] = useState<ReacaoFred | null>(null);
  const streaks = useRef({ correct: 0, wrong: 0, seq: 0 });
  const inputRef = useRef<HTMLInputElement>(null);

  const item = items[idx];
  const isLast = idx === items.length - 1;
  const wasCorrect = checked && item ? isCorrectAnswer(typed, item) : false;

  if (!item) {
    return (
      <div className="v2 v2-ex" style={{ textAlign: 'center', paddingTop: 80 }}>
        <p style={{ fontSize: 17, fontWeight: 600 }}>Este exercício de escrita não pôde ser carregado.</p>
        <button type="button" onClick={onHome} className="v2-botao v2-botao--principal" style={{ marginTop: 16, height: 52 }}>Voltar</button>
      </div>
    );
  }

  const handleCheck = () => {
    if (checked || !typed.trim()) return;
    const correct = isCorrectAnswer(typed, item);
    setChecked(true);
    if (correct) sons.acerto(streaks.current.correct + 1); else sons.erro();
    if (correct) setScore(s => s + 1);
    const seguidasAntes = streaks.current.correct, errosAntes = streaks.current.wrong;
    streaks.current.correct = correct ? streaks.current.correct + 1 : 0;
    streaks.current.wrong = correct ? 0 : streaks.current.wrong + 1;
    streaks.current.seq += 1;
    setReacao(reacaoDoFred({
      acertou: correct, seguidas: streaks.current.correct, errosSeguidos: streaks.current.wrong,
      seguidasAntes, errosAntes, indice: idx, total: items.length, acertos: score + (correct ? 1 : 0),
    }, userName));
  };

  const handleNext = () => {
    if (isLast) { onFinish(score, items.length); return; }
    setIdx(i => i + 1);
    setTyped(''); setChecked(false); setShowHint(false); setShowTranslation(false);
    setTimeout(() => inputRef.current?.focus(), 60);
  };

  // Divide a frase na lacuna para desenhar o campo de digitação no
  // lugar exato do "____", em vez de jogar o input embaixo do texto.
  const [before, after] = item.sentence.split(/_{2,}/);
  const total = items.length;
  const largura = Math.max(4, (item.answer || '').length + 2, typed.length + 1);

  return (
    <div className="v2 v2-ex">
      <header className="v2-ex__topo">
        <button type="button" className="v2-redondo" aria-label="Sair do exercício" onClick={onHome}><X className="w-5 h-5" /></button>
        <div className="v2-ex__progresso" role="progressbar" aria-label="Progresso do exercício" aria-valuemin={0} aria-valuemax={total} aria-valuenow={idx + (checked ? 1 : 0)}>
          <span style={{ width: `${((idx + (checked ? 1 : 0)) / total) * 100}%` }} />
        </div>
        <span className="v2-ex__conta">{idx + 1}/{total}</span>
      </header>

      <p className="v2-ex__rotulo">Escrita, {topic ? `${topic}, ` : ''}nível {level}</p>

      <section className="v2-ex__pergunta">
        <h1 className="v2-ex__enunciado v2-lacuna">
          {before}
          <label htmlFor="v2-lacuna" className="v2-visualmente-oculto">Palavra que falta</label>
          <input id="v2-lacuna" ref={inputRef} autoFocus value={typed} disabled={checked}
            onChange={(e) => setTyped(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); checked ? handleNext() : handleCheck(); } }}
            autoComplete="off" autoCapitalize="off" autoCorrect="off" spellCheck={false}
            className={`v2-lacuna__campo${checked ? (wasCorrect ? ' v2-lacuna__campo--certo' : ' v2-lacuna__campo--errado') : ''}`}
            style={{ width: `${largura}ch` }} />
          {after}
        </h1>
        <p className="v2-suave" style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>Digite a palavra que falta.</p>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {!checked && item.hintPT && (
            <button type="button" className="v2-chip" aria-expanded={showHint} onClick={() => setShowHint(v => !v)}><Lightbulb className="w-4 h-4" /> {showHint ? 'Esconder dica' : 'Ver dica'}</button>
          )}
          {item.translationPT && (
            <button type="button" className="v2-chip" aria-expanded={showTranslation} onClick={() => setShowTranslation(v => !v)}><Languages className="w-4 h-4" /> {showTranslation ? 'Esconder tradução' : 'Traduzir frase'}</button>
          )}
        </div>
        {showHint && !checked && <p className="v2-ex__traducao" style={{ marginTop: 0 }}>{item.hintPT}</p>}
        {showTranslation && <p className="v2-ex__traducao" style={{ marginTop: 0 }}>{item.translationPT}</p>}
        {!checked && (
          <button type="button" className="v2-botao v2-botao--principal v2-botao--largo v2-lacuna__conferir" style={{ height: 54, fontSize: 17 }} disabled={!typed.trim()} onClick={handleCheck}>
            Conferir
          </button>
        )}
        {checked && <div aria-hidden="true" className="v2-ex__respiro" />}
      </section>

      {checked && (
        <div className={`v2-ex__retorno ${wasCorrect ? 'v2-ex__retorno--certo' : 'v2-ex__retorno--errado'}`} role="status">
          <div className="v2-ex__retorno-caixa">
            {reacao && (
              <FredReacao
                reacao={reacao}
                veredito={!wasCorrect ? 'Quase' : reacao.nivel === 5 ? `${score} de ${items.length}!` : 'Isso!'}
                sequencia={wasCorrect ? streaks.current.correct : 0}
                detalhe={!wasCorrect
                  ? <p className="v2-fredreage__certa">A certa era “{item.answer}”</p>
                  : item.alternatives?.length ? <p className="v2-fredreage__certa">Também vale: {item.alternatives.join(', ')}</p> : null}
              />
            )}
            {!wasCorrect && item.alternatives && item.alternatives.length > 0 && (
              <div className="v2-ex__explicacao">Também vale: {item.alternatives.join(', ')}.</div>
            )}
            {!wasCorrect && item.hintPT && <div className="v2-ex__explicacao">{item.hintPT}</div>}
            <button type="button" onClick={handleNext} className="v2-botao v2-botao--principal v2-botao--largo" style={{ height: 54, fontSize: 17 }} autoFocus>
              {isLast ? 'Ver resultado' : 'Continuar'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default GapFillScreen;
