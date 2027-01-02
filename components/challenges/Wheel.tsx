import React from 'react';
import { CAT_META, WHEEL } from '../../duelConfig';

// ════════════════════════════════════════════════════════════════
// A ROLETA (visual da v2, prancha Duelo-Roleta)
// ────────────────────────────────────────────────────────────────
// Desenhada em SVG (fica nítida em qualquer tela e não precisa de
// imagem). A roleta NÃO sorteia nada: quem sorteia é o servidor. A
// tela recebe o número da fatia e só anima até ela, por isso não
// dá para "girar até cair na que eu quero".
//
// Como a animação funciona: `rotation` é um ângulo que só cresce.
// Para parar na fatia i, somamos voltas inteiras + o ângulo que
// coloca o CENTRO da fatia i embaixo do ponteiro (no topo). A
// transição CSS (ease-out de ~3,6 s) faz o resto. Só as fatias giram;
// o ponteiro e o centro ficam parados.
//
// Nomes nas fatias: na metade de baixo o texto vira 180° para nunca
// ficar de cabeça para baixo (mesma regra da prancha aprovada).
// ════════════════════════════════════════════════════════════════

const N = WHEEL.length;
const SLICE = 360 / N;

// Ângulo final para a fatia `slot`, partindo do ângulo atual.
export const targetRotation = (current: number, slot: number) => {
  const sliceCenter = slot * SLICE + SLICE / 2;          // posição da fatia no desenho
  const want = (360 - sliceCenter) % 360;                 // rotação que a leva ao topo
  const base = current - (current % 360);
  const jitter = (Math.random() - 0.5) * SLICE * 0.5;     // não parar sempre no centro exato
  return base + 360 * 5 + want + jitter;
};

const polar = (cx: number, cy: number, r: number, deg: number) => {
  const rad = ((deg - 90) * Math.PI) / 180;
  return [cx + r * Math.cos(rad), cy + r * Math.sin(rad)];
};

const Wheel: React.FC<{ rotation: number; spinning: boolean; size?: number; onSpin?: () => void; disabled?: boolean }> = ({ rotation, spinning, size = 300, onSpin, disabled }) => {
  const c = 150, r = 140;
  const nomes = WHEEL.map(s => CAT_META[s].label).join(', ');
  return (
    <div style={{ position: 'relative', width: size, height: size, userSelect: 'none' }}>
      <div
        style={{
          width: '100%', height: '100%', borderRadius: '50%',
          transform: `rotate(${rotation}deg)`,
          transition: spinning ? 'transform 3.6s cubic-bezier(0.15, 0.85, 0.2, 1)' : 'none',
          filter: 'drop-shadow(0 14px 30px rgba(0,0,0,.45))',
        }}
      >
        <svg viewBox="0 0 300 300" width="100%" height="100%" role="img" aria-label={`Roleta com ${nomes}`}>
          {WHEEL.map((slot, i) => {
            const a0 = i * SLICE, a1 = (i + 1) * SLICE;
            const [x0, y0] = polar(c, c, r, a0);
            const [x1, y1] = polar(c, c, r, a1);
            const mid = a0 + SLICE / 2;
            const [tx, ty] = polar(c, c, r * 0.64, mid);
            const meta = CAT_META[slot];
            const giro = mid > 90 && mid < 270 ? mid - 180 : mid;
            return (
              <g key={slot}>
                <path d={`M${c},${c} L${x0},${y0} A${r},${r} 0 0,1 ${x1},${y1} Z`} fill={meta.color} stroke="#1B1714" strokeWidth="3" />
                {slot === 'crown' ? (
                  <image href="/icones/coroa.webp" x={tx - 20} y={ty - 20} width="40" height="40" preserveAspectRatio="xMidYMid meet" transform={`rotate(${giro} ${tx} ${ty})`} />
                ) : (
                  <text x={tx} y={ty} fill={meta.tinta} fontFamily="Figtree, system-ui, sans-serif" fontSize="13" fontWeight={800}
                    textAnchor="middle" dominantBaseline="central" transform={`rotate(${giro} ${tx} ${ty})`}>{meta.curto}</text>
                )}
              </g>
            );
          })}
        </svg>
      </div>
      {/* Centro e ponteiro: ficam parados enquanto as fatias giram. */}
      <svg viewBox="0 0 300 300" width="100%" height="100%" style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }} aria-hidden="true">
        <circle cx={c} cy={c} r="34" fill="#1B1714" />
        <circle cx={c} cy={c} r="28" fill="#F5EFE8" />
        <path d={`M${c - 14},4 L${c + 14},4 L${c},30 Z`} fill="#F5EFE8" stroke="#1B1714" strokeWidth="3" strokeLinejoin="round" />
      </svg>
      {onSpin && (
        <button type="button" onClick={onSpin} disabled={disabled || spinning} aria-label="Girar a roleta"
          style={{ position: 'absolute', left: '50%', top: '50%', width: size * 0.2, height: size * 0.2, transform: 'translate(-50%, -50%)', borderRadius: '50%', border: 0, background: 'transparent', cursor: disabled || spinning ? 'default' : 'pointer' }} />
      )}
    </div>
  );
};

export default Wheel;
