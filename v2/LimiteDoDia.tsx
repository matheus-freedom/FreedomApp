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

export const PacoteExtra: React.FC<{ feitos: number; custo: number; saldo: number; comprando: boolean; onComprar: () => void; onFechar: () => void }> = ({ feitos, custo, saldo, comprando, onComprar, onFechar }) => {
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
        <p>Você já usou os <strong>{feitos} exercícios</strong> de hoje. O pacote libera mais 8, válidos só até a meia-noite.</p>
        <div className="v2-cota__saldo">
          <span>Seu saldo</span>
          <strong><FreedomIcon nome="moeda" tamanho={22} />{fr(saldo)}</strong>
        </div>
        {falta && <p className="v2-cota__aviso">Faltam {fr(custo - saldo)}. Cada exercício concluído rende Freedom Coins.</p>}
      </div>
    </Folha>
  );
};
