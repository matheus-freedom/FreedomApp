
import { FredImagem, FredFala } from '../v2/FredReacao';
import { reacaoDoResultado } from '../v2/fredReage';
import React, { useEffect, useRef, useState } from 'react';
import { sons } from '../services/sons';
import { RotateCcw, Trophy, Zap, Coins, PartyPopper, Loader2, X, ChevronRight } from 'lucide-react';
import { NextJourneyTarget } from '../journeys';

interface ResultsScreenProps {
  score: number;
  totalQuestions: number;
  onRetry: () => void;
  onHome: () => void;
  xpGained?: number;
  frGained?: number;
  wasRepeat?: boolean;
  // O teto diário geral (1.000 XP / FR$ 10) cortou o prêmio deste exercício.
  tetoDoDia?: boolean;
  // Este exercício foi o 3º concluído hoje: a meta do dia foi cumprida agora (toca o som da meta).
  metaAgora?: boolean;
  // Quando o exercício veio da Journey, o botão principal volta para o
  // MAPA da trilha (e não para o menu), para o aluno emendar o próximo.
  journeyLabel?: string;
  // A continuação natural dentro da trilha (próximo exercício, próximo
  // Step, próxima Season...), calculada pelo App após salvar o resultado.
  journeyNext?: NextJourneyTarget | null;
  // Inicia o alvo acima. Devolve false quando o início foi recusado
  // (cota diária estourada abre o modal de compra) — aí o botão destrava
  // e o aluno continua nesta tela.
  onJourneyNext?: () => Promise<boolean>;
  // "Quer revisar esse conteúdo? Fred explica" — aparece quando a nota
  // ficou abaixo de REVIEW_SUGGEST_PCT e o tópico do exercício tem aula
  // no catálogo do Fred (o App só passa a prop quando existe).
  onReviewWithFred?: () => void;
  reviewTopic?: string;
  // Exercício do Christmas Challenge: mostra o progresso do dia e,
  // quando o dia acabou de fechar, o botão do card para os stories.
  christmas?: { dayCompleted: boolean; dayDone: number | null; preview: boolean; onShare: () => void };
  // v2: exercício livre → volta para o Praticar no mesmo nível.
  onPracticeMore?: () => void;
  // Nome do aluno, para o Fred chamar pelo primeiro nome.
  userName?: string;
}

// Nota abaixo disto = o aluno provavelmente não entendeu a regra; vale
// mais revisar a teoria do que refazer o exercício no chute.
const REVIEW_SUGGEST_PCT = 70;

const formatFR = (value: number) => {
  return "FR$ " + (value || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
};

const ResultsScreen: React.FC<ResultsScreenProps> = ({ score, totalQuestions, onRetry, onHome, xpGained = 0, frGained = 0, wasRepeat = false, tetoDoDia = false, metaAgora = false, journeyLabel, journeyNext, onJourneyNext, onReviewWithFred, reviewTopic, christmas, onPracticeMore, userName }) => {
  const percentage = Math.round((score / (totalQuestions || 1)) * 100);
  // Pose e frase do Fred pela nota (sorteadas uma vez, ao abrir a tela).
  const [fred] = useState(() => reacaoDoResultado(percentage, userName));
  const [startingNext, setStartingNext] = useState(false);

  // ── Sons (marimba): um de cada vez, para não se atropelarem ──
  // 1) fim do exercício pela nota (100% tem som próprio);
  // 2) meta do dia, no primeiro exercício terminado hoje (uma vez por dia);
  // 3) step concluído, quando o App descobre (journeyNext chega depois de salvar).
  // Tudo com setTimeout + limpeza: o StrictMode monta duas vezes em
  // desenvolvimento, e a limpeza garante que cada som toque uma vez só.
  const durFim = percentage >= 100 ? 2100 : 1300;
  // O som da meta do dia toca no 3º exercício concluído (meta de 30/12), uma vez por dia.
  const vaiTocarMeta = useRef(metaAgora && !sons.metaJaTocouHoje());
  useEffect(() => {
    const t1 = setTimeout(() => sons.fim(percentage), 150);
    const t2 = vaiTocarMeta.current ? setTimeout(() => sons.metaDoDia(), 150 + durFim) : undefined;
    return () => { clearTimeout(t1); if (t2) clearTimeout(t2); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const abriuEm = useRef(Date.now());
  const tocouStep = useRef(false);
  const fechouStep = journeyNext?.type === 'step' || journeyNext?.type === 'season' || journeyNext?.type === 'journey_end';
  useEffect(() => {
    if (!fechouStep || tocouStep.current) return;
    // Espera o fim (e a meta, se tocar) terminarem, contando o que já passou.
    const fila = 150 + durFim + (vaiTocarMeta.current ? 2300 : 0);
    const espera = Math.max(200, fila - (Date.now() - abriuEm.current));
    const t = setTimeout(() => { tocouStep.current = true; sons.step(); }, espera);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fechouStep]);

  const handleNext = async () => {
    if (!onJourneyNext || startingNext) return;
    setStartingNext(true);
    const started = await onJourneyNext();
    if (!started) setStartingNext(false);
  };

  // Escrita livre chega aqui como nota de 0 a 100 (score = nota, total = 100).
  const eNota = totalQuestions === 100;
  const temProximo = !!(journeyNext && journeyNext.type !== 'journey_end' && onJourneyNext);
  const rotuloProximo = !journeyNext ? '' : journeyNext.type === 'exercise' ? `Próximo exercício: ${journeyNext.label}`
    : journeyNext.type === 'step' ? `Começar ${journeyNext.label}`
    : journeyNext.type === 'season' ? `Começar ${journeyNext.label}`
    : `Refazer ${journeyNext.label}`;

  return (
    <div className="v2 v2-ex v2-resultado">
      <header className="v2-ex__topo">
        <button type="button" className="v2-redondo" aria-label={journeyLabel ? 'Voltar à trilha' : 'Fechar'} onClick={onHome}><X className="w-5 h-5" /></button>
      </header>

      <div className="v2-resultado__topo">
        <FredImagem pose={fred.pose} className={`v2-resultado__fred v2-resultado__fred--n${fred.nivel}`} />
        <h1 className="v2-resultado__placar">{eNota ? <>{score}<span> de 100</span></> : <>{score} de {totalQuestions}</>}</h1>
        {journeyLabel && <p className="v2-suave" style={{ margin: '2px 0 0', fontSize: 15, fontWeight: 600 }}>{journeyLabel}</p>}
        <FredFala fala={fred.fala} className="v2-resultado__frase" />
        {(xpGained > 0 || frGained > 0) && (
          <div className="v2-resultado__ganhos">
            {xpGained > 0 && <span className="v2-pilula"><Zap size={16} color="#F5EFE8" fill="#F5EFE8" />+{xpGained.toLocaleString('pt-BR')} XP</span>}
            {frGained > 0 && <span className="v2-pilula"><Coins size={16} color="#F2C14E" />+{formatFR(frGained)}</span>}
          </div>
        )}
      </div>

      <div className="v2-resultado__lista">
        {tetoDoDia && !wasRepeat && (
          <div className="v2-cartao" style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
            <Zap size={20} color="#F2C14E" style={{ flexShrink: 0, marginTop: 2 }} />
            <p style={{ margin: 0, fontSize: 14, lineHeight: 1.5, color: 'var(--texto-medio)' }}>
              {xpGained > 0
                ? 'Com este exercício você chegou ao máximo de 1.000 XP de hoje. Os próximos exercícios de hoje não somam XP nem Freedom Coins.'
                : 'Você já atingiu o máximo de 1.000 XP de hoje, então este exercício não somou XP nem Freedom Coins. Ele fica no seu histórico normalmente.'}
            </p>
          </div>
        )}
        {wasRepeat && (
          <div className="v2-cartao" style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
            <RotateCcw size={20} color="#F7931E" style={{ flexShrink: 0, marginTop: 2 }} />
            <p style={{ margin: 0, fontSize: 14, lineHeight: 1.5, color: 'var(--texto-medio)' }}>
              Você já tinha feito esta atividade, então ela não vale XP desta vez. Cada atividade dá XP só na primeira vez; refazer continua ótimo para revisar.
            </p>
          </div>
        )}

        {journeyNext?.type === 'step' && (
          <div className="v2-cartao v2-resultado__marco"><PartyPopper size={22} color="#F7931E" /><div><strong>Step concluído</strong><p>Você fechou todos os exercícios deste Step. O próximo já está aberto.</p></div></div>
        )}
        {journeyNext?.type === 'season' && (
          <div className="v2-cartao v2-resultado__marco"><Trophy size={22} color="#F2C14E" /><div><strong>Season concluída</strong><p>Você fechou a Season inteira. A próxima já está liberada.</p></div></div>
        )}
        {journeyNext?.type === 'redo' && (
          <div className="v2-cartao v2-resultado__marco"><RotateCcw size={22} color="#F7931E" /><div><strong>Quase lá</strong><p>A média do Step ficou em {journeyNext.pct}%, e o próximo abre com 60%. O caminho mais curto é refazer o exercício de menor nota: {journeyNext.label}.</p></div></div>
        )}
        {journeyNext?.type === 'journey_end' && (
          <div className="v2-cartao v2-resultado__marco"><Trophy size={22} color="#F2C14E" /><div><strong>Jornada concluída</strong><p>Você terminou todas as Seasons desta jornada. Que tal começar outra?</p></div></div>
        )}

        {christmas && !christmas.preview && (
          christmas.dayCompleted ? (
            <div className="v2-cartao v2-resultado__marco"><PartyPopper size={22} color="#F2C14E" /><div><strong>Dia do desafio concluído</strong>
              <button type="button" className="v2-botao" style={{ marginTop: 10, height: 44 }} onClick={christmas.onShare}>Compartilhar</button></div></div>
          ) : christmas.dayDone !== null ? (
            <div className="v2-cartao v2-resultado__marco"><Trophy size={22} color="#F2C14E" /><div><strong>{christmas.dayDone} de 3 exercícios de hoje feitos</strong><p>Volte ao desafio para fazer {christmas.dayDone === 2 ? 'o último' : 'os próximos'}.</p></div></div>
          ) : null
        )}

        {onReviewWithFred && percentage < REVIEW_SUGGEST_PCT && (
          <button type="button" className="v2-cartao v2-resultado__fred-explica" onClick={onReviewWithFred}>
            <img src="/fred/fred-perfil-rosto.webp" alt="" style={{ width: 48, height: 48, borderRadius: '50%', background: '#2F8F7F', objectFit: 'cover', flexShrink: 0 }} />
            <span style={{ flex: 1, minWidth: 0 }}>
              <span style={{ display: 'block', fontSize: 16, fontWeight: 800 }}>Fred explica{reviewTopic ? `: ${reviewTopic}` : ''}</span>
              <span className="v2-suave" style={{ display: 'block', fontSize: 13, fontWeight: 600 }}>Aula rápida com exemplos, não gasta cota</span>
            </span>
            <ChevronRight size={20} color="#8F857A" />
          </button>
        )}
      </div>

      <div className="v2-escrita__rodape v2-resultado__rodape">
        {temProximo ? (
          <>
            <button type="button" className="v2-botao v2-botao--principal v2-botao--largo" style={{ height: 56, fontSize: 17 }} disabled={startingNext} onClick={handleNext}>
              {startingNext ? <><Loader2 className="w-5 h-5 animate-spin" /> Preparando…</> : rotuloProximo}
            </button>
            <div style={{ display: 'flex', gap: 8, width: '100%', maxWidth: 340 }}>
              <button type="button" className="v2-resultado__link" onClick={onRetry}>Refazer</button>
              <button type="button" className="v2-resultado__link" onClick={onHome}>{christmas ? 'Voltar ao desafio' : 'Voltar à trilha'}</button>
            </div>
          </>
        ) : (
          <>
            <button type="button" className="v2-botao v2-botao--principal v2-botao--largo" style={{ height: 56, fontSize: 17 }}
              onClick={!christmas && !journeyLabel && onPracticeMore ? onPracticeMore : onHome}>
              {christmas ? 'Voltar ao desafio' : journeyLabel ? 'Voltar à trilha' : 'Fazer outro exercício'}
            </button>
            <button type="button" className="v2-resultado__link" onClick={onRetry}>Refazer este exercício</button>
          </>
        )}
      </div>
    </div>
  );
};

export default ResultsScreen;
