import React, { useState } from 'react';
import FreedomIcon from './FreedomIcon';

// ════════════════════════════════════════════════════════════════
// Aviso da nova fase das Freedom Coins (tela inicial).
//
// Decisões do Matheus (29/12/2026):
//   • no lançamento da v2 (03/01/2027) o saldo de todos volta a zero,
//     porque as moedas antigas não valiam dinheiro;
//   • a loja de cupons (5% na mensalidade por FR$ 60) abre em 01/02/2027;
//   • o pódio de janeiro ganha 15%, 10% e 5% na mensalidade de fevereiro.
//
// Aparece de 03/01 até 31/01/2027 e some de vez quando o aluno toca em
// "Entendi" (lembrado neste aparelho).
// ════════════════════════════════════════════════════════════════

export const AVISO_MOEDAS_DE = new Date(2027, 0, 3);
export const AVISO_MOEDAS_ATE = new Date(2027, 1, 1); // some quando a loja abre
const CHAVE = 'freedom_aviso_moedas_2027';

export const deveMostrarAvisoMoedas = (agora = new Date()): boolean => {
  if (agora < AVISO_MOEDAS_DE || agora >= AVISO_MOEDAS_ATE) return false;
  try { return localStorage.getItem(CHAVE) !== 'visto'; } catch { return true; }
};

const AvisoMoedas: React.FC = () => {
  const [aberto, setAberto] = useState(() => deveMostrarAvisoMoedas());
  if (!aberto) return null;
  const fechar = () => {
    try { localStorage.setItem(CHAVE, 'visto'); } catch { /* aba anônima */ }
    setAberto(false);
  };
  return (
    <section className="v2-cartao v2-aviso-moedas" aria-labelledby="aviso-moedas-titulo">
      <FreedomIcon nome="moeda" tamanho={44} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <h2 id="aviso-moedas-titulo" style={{ margin: 0, fontSize: 17, fontWeight: 800 }}>Agora suas moedas valem desconto</h2>
        <p style={{ margin: '6px 0 0', fontSize: 14, lineHeight: 1.5, color: 'var(--texto-suave)', fontWeight: 500 }}>
          As Freedom Coins recomeçaram do zero no app novo. A partir de 1º de fevereiro, FR$ 60 viram um cupom de 5% na mensalidade.
          E o pódio de janeiro ganha 15%, 10% e 5% de desconto na mensalidade de fevereiro.
        </p>
        <button type="button" className="v2-botao" style={{ marginTop: 12, height: 40, padding: '0 18px' }} onClick={fechar}>Entendi</button>
      </div>
    </section>
  );
};

export default AvisoMoedas;
