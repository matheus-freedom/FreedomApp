import React, { useEffect, useRef } from 'react';
import { FredImagem } from './FredReacao';

// ══════════════════════════════════════════════════════════════
// "Sair do exercício?" — folha de baixo (tela Voltar-Exercicio do
// canvas). Abre no X ou no voltar do celular quando o aluno já
// respondeu alguma coisa. O botão principal é FICAR: sair sem querer
// no meio de um exercício é o caso mais comum. Saindo, o progresso
// fica guardado por 24 h e o Início oferece "Continuar o exercício".
// ══════════════════════════════════════════════════════════════

interface SairExercicioProps {
  detalhe: string;
  onFicar: () => void;
  onSair: () => void;
}

const SairExercicio: React.FC<SairExercicioProps> = ({ detalhe, onFicar, onSair }) => {
  const ficarRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    ficarRef.current?.focus();
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onFicar(); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onFicar]);

  return (
    <div className="v2 v2-sair" role="dialog" aria-modal="true" aria-labelledby="v2-sair-titulo">
      <button type="button" className="v2-sair__fundo" aria-label="Continuar o exercício" onClick={onFicar} tabIndex={-1} />
      <div className="v2-sair__folha">
        <span className="v2-sair__alca" aria-hidden="true" />
        <div className="v2-sair__topo">
          <FredImagem pose="torcendo" className="v2-sair__fred" />
          <div style={{ minWidth: 0 }}>
            <h2 id="v2-sair-titulo" className="v2-sair__titulo">Sair do exercício?</h2>
            <p className="v2-sair__texto">{detalhe}</p>
          </div>
        </div>
        <button ref={ficarRef} type="button" className="v2-botao v2-botao--principal v2-botao--largo" style={{ height: 56, fontSize: 17 }} onClick={onFicar}>Continuar o exercício</button>
        <button type="button" className="v2-botao v2-botao--largo" style={{ height: 56, fontSize: 17 }} onClick={onSair}>Sair</button>
      </div>
    </div>
  );
};

export default SairExercicio;
