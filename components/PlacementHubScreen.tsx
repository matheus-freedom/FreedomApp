import React, { useState } from 'react';
import { UserSession, PlacementSkill, PLACEMENT_LEVEL_ORDER } from '../types';
import { api } from '../services/api';
import { showToast } from './Toast';
import { ChevronRight, Clock } from 'lucide-react';
import Topo from '../v2/Topo';
import FreedomIcon from '../v2/FreedomIcon';
import { HABILIDADE_NIVEL } from '../v2/habilidades';
import { Folha } from './challenges/ui';

// ════════════════════════════════════════════════════════════════
// NIVELAMENTO — central das quatro habilidades (visual da v2)
// ────────────────────────────────────────────────────────────────
// Mesma regra de antes: cada habilidade tem a própria prova; a
// primeira é grátis; depois de 30 dias, refazer volta a ser grátis;
// antes disso custa FR$ 10, cobrados no servidor (o desconto é
// atômico: ou desconta e libera, ou nada acontece).
// ════════════════════════════════════════════════════════════════

interface PlacementHubScreenProps {
  user: UserSession;
  onHome: () => void;
  onStartSkill?: (skill: PlacementSkill) => void;
  // Avisa o App que o saldo mudou (após a compra do reteste).
  onUserUpdate?: (user: UserSession) => void;
}

const SKILL_ORDER: PlacementSkill[] = [
  PlacementSkill.Grammar,
  PlacementSkill.Reading,
  PlacementSkill.Listening,
  PlacementSkill.Writing,
];

const fr = (v: number) => (v || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// ── Cartão de uma habilidade ─────────────────────────────────────
const SkillCard: React.FC<{ skill: PlacementSkill; user: UserSession; onStart: (skill: PlacementSkill) => void }> = ({ skill, user, onStart }) => {
  const meta = HABILIDADE_NIVEL[skill];
  const status = api.getSkillPlacementStatus(user, skill);
  const level = status.result?.level ?? null;
  const idx = level ? PLACEMENT_LEVEL_ORDER.indexOf(level) : -1;

  const etiqueta =
    status.state === 'never' ? <span className="v2-etiqueta v2-etiqueta--verde">Grátis</span>
    : status.state === 'free_again' ? <span className="v2-etiqueta v2-etiqueta--verde">Refazer grátis</span>
    : <span className="v2-etiqueta"><FreedomIcon nome="moeda" tamanho={16} /> FR$ {status.retakeCost}</span>;

  const rotulo = level
    ? `${meta.nome}: nível ${level}. ${status.state === 'cooldown' ? `Refazer grátis em ${status.daysLeft} dias.` : 'Pode refazer de graça.'}`
    : `${meta.nome}: descobrir meu nível. Grátis.`;

  return (
    <button type="button" className="v2-nivel__cartao" onClick={() => onStart(skill)} aria-label={rotulo}>
      <span className="v2-nivel__cima">
        <FreedomIcon nome={meta.icone} tamanho={44} />
        {etiqueta}
      </span>
      <span className="v2-nivel__nome">{meta.nome}</span>
      <span className="v2-nivel__baixo">
        {level ? (
          <>
            <span className="v2-nivel__nivel">{level}</span>
            <span className="v2-nivel__escada" aria-hidden="true">
              {PLACEMENT_LEVEL_ORDER.map((l, i) => <span key={l} className={`v2-nivel__degrau${i <= idx ? ' v2-nivel__degrau--feito' : ''}`} />)}
            </span>
            {status.state === 'cooldown' && (
              <span className="v2-nivel__info" style={{ display: 'inline-flex', alignItems: 'center', gap: 4, marginTop: 4 }}>
                <Clock size={13} /> Grátis de novo em {status.daysLeft} {status.daysLeft === 1 ? 'dia' : 'dias'}
              </span>
            )}
          </>
        ) : (
          <>
            <span className="v2-nivel__nivel v2-nivel__nivel--vazio" aria-hidden="true">?</span>
            <span className="v2-nivel__escada" aria-hidden="true">
              {PLACEMENT_LEVEL_ORDER.map(l => <span key={l} className="v2-nivel__degrau" />)}
            </span>
            <span className="v2-nivel__convite" style={{ marginTop: 6 }}>{skill === PlacementSkill.Writing ? 'Fazer a redação' : 'Fazer a prova'} <ChevronRight size={18} /></span>
          </>
        )}
      </span>
    </button>
  );
};

const PlacementHubScreen: React.FC<PlacementHubScreenProps> = ({ user, onHome, onStartSkill, onUserUpdate }) => {
  const frBalance = user.gamification.frBalance ?? 0;
  const [confirmSkill, setConfirmSkill] = useState<PlacementSkill | null>(null);
  const [charging, setCharging] = useState(false);

  const handleSkillClick = (skill: PlacementSkill) => {
    const status = api.getSkillPlacementStatus(user, skill);
    if (status.state === 'cooldown') setConfirmSkill(skill);
    else onStartSkill?.(skill);
  };

  const confirmRetake = async () => {
    if (!confirmSkill || charging) return;
    setCharging(true);
    try {
      const { newBalance } = await api.chargePlacementRetake(user.userId, confirmSkill);
      onUserUpdate?.({ ...user, gamification: { ...user.gamification, frBalance: newBalance } });
      const started = confirmSkill;
      setConfirmSkill(null);
      setCharging(false);
      showToast('Reteste liberado. FR$ 10,00 descontados do seu saldo.', 'success');
      onStartSkill?.(started);
    } catch (error) {
      setCharging(false);
      showToast(error instanceof Error ? error.message : 'Não consegui processar a compra. Tente de novo.', 'error', 7000);
    }
  };

  const confirmMeta = confirmSkill ? HABILIDADE_NIVEL[confirmSkill] : null;
  const confirmStatus = confirmSkill ? api.getSkillPlacementStatus(user, confirmSkill) : null;
  const custo = confirmStatus?.retakeCost ?? 10;
  const semSaldo = frBalance < custo;
  const feitas = SKILL_ORDER.filter(s => api.getSkillPlacementStatus(user, s).result).length;

  return (
    <main className="v2 v2-tela v2-nivel">
      <Topo
        titulo="Nivelamento"
        sub={feitas === 0 ? 'Seu nível em cada habilidade' : `${feitas} de 4 habilidades avaliadas`}
        onVoltar={onHome}
        acao={<span className="v2-pilula" aria-label={`Saldo: ${fr(frBalance)} Freedom Coins`}><FreedomIcon nome="moeda" tamanho={20} /> {fr(frBalance)}</span>}
      />

      <p className="v2-texto">Cada habilidade tem a própria prova, do A1 ao C1. A primeira de cada uma é grátis.</p>

      <div className="v2-nivel__grade">
        {SKILL_ORDER.map(skill => <SkillCard key={skill} skill={skill} user={user} onStart={handleSkillClick} />)}
      </div>

      <section className="v2-cartao v2-nivel__como" aria-label="Como funciona">
        <strong>Como funciona</strong>
        <ol>
          <li>As provas de gramática, leitura e listening começam no A1. Acertou 8 de 10, sobe para o nível seguinte.</li>
          <li>Quando não chegar aos 8 acertos, a prova termina e mostra o seu nível.</li>
          <li>Na escrita, você escreve um texto curto e a avaliação diz o nível.</li>
          <li>Refazer é grátis depois de 30 dias. Antes disso, custa FR$ 10.</li>
        </ol>
      </section>

      {confirmSkill && confirmMeta && (
        <Folha
          titulo={`Refazer ${confirmMeta.nome}?`}
          onClose={() => { if (!charging) setConfirmSkill(null); }}
          rodape={
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <button type="button" className="v2-botao v2-botao--principal v2-botao--largo" onClick={confirmRetake} disabled={charging || semSaldo}>
                {charging ? <span className="v2-girando v2-girando--escuro" style={{ width: 20, height: 20 }} /> : null}
                {charging ? 'Liberando' : `Pagar FR$ ${fr(custo)} e refazer`}
              </button>
              <button type="button" className="v2-botao v2-botao--largo" onClick={() => setConfirmSkill(null)} disabled={charging}>Esperar o prazo grátis</button>
            </div>
          }
        >
          <p className="v2-texto">
            A prova de {confirmMeta.nome.toLowerCase()} fica grátis de novo em <strong style={{ color: 'var(--texto)' }}>{confirmStatus?.daysLeft} {confirmStatus?.daysLeft === 1 ? 'dia' : 'dias'}</strong>.
            Para refazer agora, saem FR$ {fr(custo)} do seu saldo.
          </p>
          <div className="v2-cartao" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 14, background: 'var(--superficie-2)' }}>
            <span style={{ fontSize: 15, fontWeight: 700, color: 'var(--texto-suave)' }}>Seu saldo</span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 17, fontWeight: 900 }}><FreedomIcon nome="moeda" tamanho={22} /> {fr(frBalance)}</span>
          </div>
          {semSaldo && <p className="v2-aviso" style={{ marginTop: 12 }}>Saldo insuficiente. Cada exercício concluído rende Freedom Coins.</p>}
        </Folha>
      )}
    </main>
  );
};

export default PlacementHubScreen;
