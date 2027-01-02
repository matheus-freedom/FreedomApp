import React from 'react';
import { ArrowLeft, X } from 'lucide-react';

// ════════════════════════════════════════════════════════════════
// Topo das telas internas da v2 (Nivelamento, Minhas atividades,
// Hall da Fama, Editar perfil, Mensagens…)
// ────────────────────────────────────────────────────────────────
// Botão redondo de voltar (ou fechar), título, uma linha de apoio e,
// se a tela quiser, uma ação à direita. Antes cada tela da v1 tinha
// o próprio cabeçalho, com tamanhos e botões diferentes.
// ════════════════════════════════════════════════════════════════

interface Props {
  titulo: string;
  sub?: React.ReactNode;
  onVoltar: () => void;
  /** 'fechar' mostra um X (telas em modo foco, como uma prova). */
  icone?: 'voltar' | 'fechar';
  rotuloVoltar?: string;
  acao?: React.ReactNode;
  className?: string;
}

const Topo: React.FC<Props> = ({ titulo, sub, onVoltar, icone = 'voltar', rotuloVoltar, acao, className }) => (
  <header className={className ? `v2-topo ${className}` : 'v2-topo'}>
    <button type="button" className="v2-redondo" onClick={onVoltar} aria-label={rotuloVoltar || (icone === 'fechar' ? 'Fechar' : 'Voltar')}>
      {icone === 'fechar' ? <X size={20} /> : <ArrowLeft size={20} />}
    </button>
    <div className="v2-topo__titulo">
      <h1>{titulo}</h1>
      {sub && <p>{sub}</p>}
    </div>
    {acao}
  </header>
);

export default Topo;

/** Foto da pessoa ou a inicial do nome, no círculo padrão da v2. */
export const Avatar: React.FC<{ foto?: string | null; nome: string; tamanho?: number; className?: string; children?: React.ReactNode }> = ({ foto, nome, tamanho, className, children }) => (
  <span aria-hidden="true" className={className ? `v2-avatar ${className}` : 'v2-avatar'} style={tamanho ? { width: tamanho, height: tamanho, fontSize: Math.round(tamanho * 0.4) } : undefined}>
    {(nome || '?').replace('@', '').charAt(0).toUpperCase()}
    {foto && <img src={foto} alt="" onError={(e) => { e.currentTarget.style.display = 'none'; }} />}
    {children}
  </span>
);
