import React, { useState } from 'react';
import FreedomIcon from './FreedomIcon';
import { FRED_POSE_IMG, FredPose, ReacaoFred, pedacosDaFala } from './fredReage';

// ══════════════════════════════════════════════════════════════
// Cabeçalho da folha de retorno do exercício: o Fred (de corpo
// inteiro, saindo por cima da folha) + o veredito + a fala dele.
// A pose e o tamanho do "pulo" acompanham a empolgação (nivel 0-5).
// As lógicas de frase e pose ficam em fredReage.ts.
// ══════════════════════════════════════════════════════════════

// Se uma arte nova não carregar, cai numa parecida que já existia.
const RESERVA: Partial<Record<FredPose, FredPose>> = {
  joinha: 'feliz', aplaudindo: 'feliz', explodindo: 'surpreso', vibrando: 'surpreso',
  torcendo: 'motivado', idolo: 'feliz', ops: 'triste', forca: 'motivado',
};

export const FredFala: React.FC<{ fala: string; className?: string }> = ({ fala, className }) => (
  <p className={className}>
    {pedacosDaFala(fala).map((p, i) => p.ingles
      ? <span key={i} lang="en" className="v2-fred-en">{p.texto}</span>
      : <React.Fragment key={i}>{p.texto}</React.Fragment>)}
  </p>
);

export const FredImagem: React.FC<{ pose: FredPose; className?: string }> = ({ pose, className }) => {
  const [src, setSrc] = useState(FRED_POSE_IMG[pose]);
  // Troca de pose entre uma questão e outra: reinicia a imagem.
  const [poseAtual, setPoseAtual] = useState(pose);
  if (poseAtual !== pose) { setPoseAtual(pose); setSrc(FRED_POSE_IMG[pose]); }
  return (
    <img
      src={src}
      alt=""
      draggable={false}
      className={className}
      onError={() => { const r = RESERVA[pose]; if (r && src !== FRED_POSE_IMG[r]) setSrc(FRED_POSE_IMG[r]); }}
    />
  );
};

// sequencia: acertos seguidos; a partir de 2 aparece o selo de foguinho.
const FredReacao: React.FC<{ reacao: ReacaoFred; veredito: string; sequencia?: number; detalhe?: React.ReactNode }> = ({ reacao, veredito, sequencia = 0, detalhe }) => (
  <div className={`v2-fredreage v2-fredreage--n${reacao.nivel}`}>
    <FredImagem pose={reacao.pose} className="v2-fredreage__fred" />
    <div className="v2-fredreage__texto">
      <div className="v2-fredreage__topo">
        <div className="v2-ex__veredito">{veredito}</div>
        {sequencia >= 2 && <span className="v2-fredreage__fogo" aria-label={`${sequencia} acertos seguidos`}><FreedomIcon nome="chama" tamanho={16} />{sequencia}</span>}
      </div>
      <FredFala fala={reacao.fala} className="v2-fredreage__fala" />
      {detalhe}
    </div>
  </div>
);

export default FredReacao;
