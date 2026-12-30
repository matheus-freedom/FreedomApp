import React from 'react';
import { Folha } from '../components/challenges/ui';
import FreedomIcon from './FreedomIcon';

// ════════════════════════════════════════════════════════════════
// COTA DO DIA (visual da v2)
// ────────────────────────────────────────────────────────────────
// Duas folhas que substituem as janelas da v1:
//  • MetaConcluida: aparece por cima do resultado quando o exercício
//    que acabou de terminar foi o último da cota. Na v1, o botão
//    "Sensacional!" mandava o aluno para o início e ele perdia a tela
//    de resultado; aqui fechar só tira a folha.
//  • PacoteExtra: compra de +8 exercícios válidos só hoje. A compra
//    continua a mesma (transação no servidor, chamada pelo App).
// ════════════════════════════════════════════════════════════════

const fr = (v: number) => `FR$ ${v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export const MetaConcluida: React.FC<{ feitos: number; custo: number; onFechar: () => void; onQueroMais: () => void }> = ({ feitos, custo, onFechar, onQueroMais }) => (
  <Folha titulo="Meta do dia concluída" onClose={onFechar}
    rodape={<div className="v2-cota__botoes">
      <button type="button" className="v2-botao v2-botao--principal v2-botao--largo" onClick={onFechar}>Ver meu resultado</button>
      <button type="button" className="v2-botao v2-botao--largo" onClick={onQueroMais}>Quero mais 8 por {fr(custo)}</button>
    </div>}>
    <div className="v2-cota">
      <img src="/fred/fred-aplaudindo.webp" alt="" className="v2-cota__fred" />
      <p>Você fez os <strong>{feitos} exercícios</strong> de hoje. Treino feito! A cota volta amanhã.</p>
    </div>
  </Folha>
);

export const PacoteExtra: React.FC<{ feitos: number; custo: number; saldo: number; comprando: boolean; onComprar: () => void; onFechar: () => void; tetoAtingido?: boolean }> = ({ feitos, custo, saldo, comprando, onComprar, onFechar, tetoAtingido }) => {
  const falta = saldo < custo;
  return (
    <Folha titulo="Mais 8 exercícios hoje" onClose={() => { if (!comprando) onFechar(); }}
      rodape={<div className="v2-cota__botoes">
        <button type="button" className="v2-botao v2-botao--principal v2-botao--largo" onClick={onComprar} disabled={comprando || falta}>
          {comprando ? 'Comprando…' : `Comprar por ${fr(custo)}`}
        </button>
        <button type="button" className="v2-botao v2-botao--largo" onClick={onFechar} disabled={comprando}>Deixar para amanhã</button>
      </div>}>
      <div className="v2-cota">
        <p>Você já usou os <strong>{feitos} exercícios</strong> de hoje. O pacote libera mais 8, válidos só hoje.</p>
        <div className="v2-cota__saldo">
          <span>Seu saldo</span>
          <strong><FreedomIcon nome="moeda" tamanho={22} />{fr(saldo)}</strong>
        </div>
        {tetoAtingido && <p className="v2-cota__alerta">Você já atingiu o máximo de 1.000 XP de hoje: os exercícios do pacote servem para praticar, mas não somam XP nem Freedom Coins.</p>}
        {falta && <p className="v2-cota__aviso">Faltam {fr(custo - saldo)}. Cada exercício concluído rende Freedom Coins.</p>}
      </div>
    </Folha>
  );
};

// ── Teto diário de XP e FR$ ───────────────────────────────────
// Aparece uma vez por dia, na primeira tela tranquila depois que o aluno
// bate 1.000 XP (por exercício, aula, Duelo ou Games). Texto pedido pelo
// Matheus: avisar que mais nada hoje soma XP nem moedas.
export const TetoAtingido: React.FC<{ onFechar: () => void }> = ({ onFechar }) => (
  <Folha titulo="Máximo de XP do dia" onClose={onFechar}
    rodape={<div className="v2-cota__botoes"><button type="button" className="v2-botao v2-botao--principal v2-botao--largo" onClick={onFechar}>Entendi</button></div>}>
    <div className="v2-cota">
      <img src="/fred/fred-idolo.webp" alt="" className="v2-cota__fred" />
      <p>Você atingiu o <strong>máximo de 1.000 XP</strong> de hoje. Qualquer outro exercício hoje não será somado ao seu XP nem às suas Freedom Coins.</p>
      <p className="v2-cota__nota">Vale também para as aulas do Fred explica, o Duelo e os Games. Amanhã o contador começa do zero.</p>
    </div>
  </Folha>
);
