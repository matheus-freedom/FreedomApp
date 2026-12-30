import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';

// ════════════════════════════════════════════════════════════════
// FRED DE CORPO INTEIRO NO STEP ATUAL (mapa da Jornada)
// O Fred fica em pé em cima do Step em que o aluno está, com o balão
// saindo da boca: step, exercícios feitos, tema de vocabulário e, embaixo,
// o tema gramatical (decisão do Matheus, 30/12).
// Quando o aluno passa de Step, na próxima vez que o mapa abre o Fred
// pula do Step anterior para o novo: agacha, salta em arco e pousa
// (menos de 1 segundo). Quem pediu menos movimento no aparelho não vê o pulo.
// O Step que o Fred "já viu" fica no aparelho (localStorage), por jornada e season.
// ════════════════════════════════════════════════════════════════

const POSES = ['parado', 'preparando', 'no-ar', 'pousando'] as const;
type Pose = typeof POSES[number];
const src = (p: Pose) => `/fred/corpo/${p}.webp`;

// Tempo até o pulo começar: o mapa rola até o Step atual antes.
const ESPERA = 700;
const DURACAO = 900;

interface Props {
  // Chave do localStorage (aluno + jornada + season).
  chave: string;
  // Posição do Step atual na lista do caminho (ol > li).
  indice: number;
  onAbrir: () => void;
  // Conteúdo do balão.
  children: React.ReactNode;
}

const ler = (chave: string): number | null => {
  try { const v = localStorage.getItem(chave); return v === null ? null : Number(v); } catch { return null; }
};
const gravar = (chave: string, n: number) => { try { localStorage.setItem(chave, String(n)); } catch { /* sem armazenamento */ } };

const FredNoMapa: React.FC<Props> = ({ chave, indice, onAbrir, children }) => {
  const caixa = useRef<HTMLSpanElement>(null);
  const [pose, setPose] = useState<Pose>('parado');
  const [pulando, setPulando] = useState(false);
  const [balao, setBalao] = useState<{ lado: 'dir' | 'esq'; max: number }>({ lado: 'dir', max: 200 });

  // Deixa as poses do pulo prontas antes de precisar delas.
  useEffect(() => { POSES.forEach(p => { const img = new Image(); img.src = src(p); }); }, []);

  // O balão vai para o lado do caminho com mais espaço e nunca passa da borda.
  useLayoutEffect(() => {
    const medir = () => {
      const li = caixa.current?.parentElement;
      const ol = li?.closest('ol');
      if (!li || !ol) return;
      const r = li.getBoundingClientRect();
      const o = ol.getBoundingClientRect();
      const centro = r.left + r.width / 2;
      const dir = o.right - (centro + 46) - 10;
      const esq = (centro - 46) - o.left - 10;
      setBalao({ lado: dir >= esq ? 'dir' : 'esq', max: Math.max(120, Math.min(210, Math.max(dir, esq))) });
    };
    medir();
    window.addEventListener('resize', medir);
    return () => window.removeEventListener('resize', medir);
  }, [indice]);

  // O pulo: do Step que o Fred viu por último até o atual.
  useEffect(() => {
    const anterior = ler(chave);
    const reduz = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const li = caixa.current?.parentElement;
    const ol = li?.closest('ol');
    const noAtual = li?.querySelector('.v2-no');
    const noAntes = anterior !== null && Number.isFinite(anterior) ? ol?.children[anterior]?.querySelector('.v2-no') : null;
    const el = caixa.current;
    if (anterior === null || !Number.isFinite(anterior) || anterior >= indice || reduz || !el || !noAtual || !noAntes || typeof el.animate !== 'function') {
      gravar(chave, indice);
      return;
    }
    const a = noAtual.getBoundingClientRect();
    const b = noAntes.getBoundingClientRect();
    const dx = (b.left + b.width / 2) - (a.left + a.width / 2);
    const dy = b.top - a.top; // negativo: o Step anterior fica acima
    setPulando(true);
    const anim = el.animate([
      { transform: `translate(${dx}px, ${dy}px)`, offset: 0 },
      // agacha no Step anterior
      { transform: `translate(${dx}px, ${dy}px) scale(1.04, .92)`, offset: 0.18, easing: 'ease-out' },
      // topo do arco
      { transform: `translate(${dx * 0.5}px, ${Math.min(dy, 0) * 0.5 - 80}px)`, offset: 0.5, easing: 'ease-in' },
      // pousa amassando um pouco
      { transform: 'translate(0px, 0px) scale(1.05, .9)', offset: 0.8, easing: 'ease-out' },
      { transform: 'translate(0px, 0px)', offset: 1 },
    ], { duration: DURACAO, delay: ESPERA, fill: 'backwards' });
    const t = [
      window.setTimeout(() => setPose('preparando'), ESPERA),
      window.setTimeout(() => setPose('no-ar'), ESPERA + 170),
      window.setTimeout(() => setPose('pousando'), ESPERA + 720),
      // Só grava no fim: se o aluno sair no meio, o pulo aparece de novo na próxima vez.
      window.setTimeout(() => { setPose('parado'); setPulando(false); gravar(chave, indice); }, ESPERA + DURACAO),
    ];
    return () => { anim.cancel(); t.forEach(clearTimeout); setPose('parado'); setPulando(false); };
  }, [chave, indice]);

  return (
    <>
      <span ref={caixa} className="v2-fred-corpo" aria-hidden="true">
        <img src={src(pose)} alt="" draggable={false} />
      </span>
      <button type="button" onClick={onAbrir}
        className={`v2-caminho__balao v2-caminho__balao--fred v2-caminho__balao--${balao.lado}${pulando ? ' v2-caminho__balao--escondido' : ''}`}
        style={{ maxWidth: balao.max }}>
        {children}
      </button>
    </>
  );
};

export default FredNoMapa;
