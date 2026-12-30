import React, { useEffect, useRef } from 'react';

// Folha de confirmação da v2 (mesmo desenho de "Sair do exercício?"),
// para ações como denunciar e excluir a conta. Esc e o fundo fecham.
const Folha: React.FC<{ titulo: string; onFechar: () => void; children: React.ReactNode }> = ({ titulo, onFechar, children }) => {
  const caixa = useRef<HTMLDivElement>(null);
  useEffect(() => {
    caixa.current?.focus();
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onFechar(); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onFechar]);
  return (
    <div className="v2 v2-sair" role="dialog" aria-modal="true" aria-labelledby="v2-folha-titulo">
      <button type="button" className="v2-sair__fundo" aria-label="Fechar" onClick={onFechar} tabIndex={-1} />
      <div className="v2-sair__folha" ref={caixa} tabIndex={-1} style={{ outline: 'none', maxHeight: '88vh', overflowY: 'auto' }}>
        <span className="v2-sair__alca" aria-hidden="true" />
        <h2 id="v2-folha-titulo" className="v2-sair__titulo" style={{ margin: 0 }}>{titulo}</h2>
        {children}
      </div>
    </div>
  );
};
export default Folha;
