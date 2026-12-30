import React, { useEffect, useRef } from 'react';
import FreedomIcon from './FreedomIcon';
import { PATENTES } from './patentes';
import { sons } from '../services/sons';

// ════════════════════════════════════════════════════════════════
// NOVA PATENTE (aparece entre o fim do exercício e o resultado)
// ────────────────────────────────────────────────────────────────
// Na v1 era uma tela escura com confete e "Nova Patente Freedom!" em
// caixa alta. Aqui segue o desenho das comemorações da v2: o Fred
// aplaudindo, a medalha da patente, a escada das 5 patentes e quanto
// falta para a próxima. Toca o som de conquista uma vez.
// ════════════════════════════════════════════════════════════════

interface Props {
  /** Nome completo da patente alcançada (ex.: "Freedom Genius"). */
  tier: string;
  xp: number;
  onContinuar: () => void;
}

const NovaPatente: React.FC<Props> = ({ tier, xp, onContinuar }) => {
  const i = Math.max(0, PATENTES.findIndex(p => p.tier === tier));
  const atual = PATENTES[i];
  const proxima = PATENTES[i + 1];
  const tocou = useRef(false);
  const caixa = useRef<HTMLDivElement>(null);
  // Leva o foco para dentro da janela (leitor de tela e teclado), sem o anel do botão.
  useEffect(() => { caixa.current?.focus(); }, []);

  useEffect(() => {
    if (tocou.current) return;
    tocou.current = true;
    const t = setTimeout(() => sons.selo(), 200);
    return () => clearTimeout(t);
  }, []);

  return (
    <div className="v2 v2-patente" role="dialog" aria-modal="true" aria-labelledby="patente-titulo">
      <div className="v2-patente__caixa" ref={caixa} tabIndex={-1}>
        <div className="v2-patente__palco">
          <span className="v2-patente__brilho" aria-hidden="true" />
          <FreedomIcon nome={atual.icone} tamanho={112} className="v2-patente__medalha" />
          <img src="/fred/fred-aplaudindo.webp" alt="" className="v2-patente__fred" />
        </div>

        <p className="v2-patente__rotulo">Nova patente</p>
        <h2 id="patente-titulo" className="v2-patente__nome">{atual.tier}</h2>
        <p className="v2-patente__texto">
          Você chegou a <strong>{xp.toLocaleString('pt-BR')} XP</strong>.{' '}
          {proxima
            ? <>A próxima é a {proxima.tier}, com {proxima.min.toLocaleString('pt-BR')} XP.</>
            : <>Essa é a patente mais alta do app.</>}
        </p>

        <ol className="v2-patente__escada" aria-label="Patentes Freedom">
          {PATENTES.map((p, k) => (
            <li key={p.tier} className={k < i ? 'v2-feito' : k === i ? 'v2-aqui' : undefined} aria-current={k === i ? 'step' : undefined}>
              <FreedomIcon nome={p.icone} tamanho={k === i ? 34 : 26} />
              <span>{p.curto}</span>
            </li>
          ))}
        </ol>

        <button type="button" className="v2-botao v2-botao--principal v2-botao--largo" onClick={onContinuar}>
          Ver meu resultado
        </button>
      </div>
    </div>
  );
};

export default NovaPatente;
