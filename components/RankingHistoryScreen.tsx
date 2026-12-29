import React, { useState, useEffect } from 'react';
import { RankingSnapshot } from '../types';
import { api } from '../services/api';
import Topo, { Avatar } from '../v2/Topo';
import FreedomIcon from '../v2/FreedomIcon';

// ════════════════════════════════════════════════════════════════
// HALL DA FAMA (visual da v2)
// Os três primeiros de cada mês e de cada semana, com as medalhas
// da Freedom no lugar dos emojis. Mesmos dados de antes.
// ════════════════════════════════════════════════════════════════

interface RankingHistoryScreenProps {
  onHome: () => void;
}

const MEDALHA = { 1: 'medalha-ouro', 2: 'medalha-prata', 3: 'medalha-bronze' } as const;

const RankingHistoryScreen: React.FC<RankingHistoryScreenProps> = ({ onHome }) => {
  const [aba, setAba] = useState<'monthly' | 'weekly'>('monthly');
  const [meses, setMeses] = useState<RankingSnapshot[]>([]);
  const [semanas, setSemanas] = useState<RankingSnapshot[]>([]);
  const [carregando, setCarregando] = useState(true);

  useEffect(() => {
    let vivo = true;
    (async () => {
      setCarregando(true);
      try {
        const [m, w] = await Promise.all([api.getRankingHistory('monthly', 12), api.getRankingHistory('weekly', 8)]);
        if (!vivo) return;
        setMeses(m); setSemanas(w);
      } finally { if (vivo) setCarregando(false); }
    })();
    return () => { vivo = false; };
  }, []);

  const lista = aba === 'monthly' ? meses : semanas;

  return (
    <main className="v2 v2-tela v2-hall">
      <Topo titulo="Hall da Fama" sub="Quem liderou o ranking da Freedom" onVoltar={onHome} />

      <div className="v2-seg" role="radiogroup" aria-label="Período" style={{ display: 'inline-flex' }}>
        <button type="button" role="radio" aria-checked={aba === 'monthly'} className="v2-seg__item" onClick={() => setAba('monthly')} style={{ height: 36, padding: '0 16px', fontSize: 14 }}>Por mês</button>
        <button type="button" role="radio" aria-checked={aba === 'weekly'} className="v2-seg__item" onClick={() => setAba('weekly')} style={{ height: 36, padding: '0 16px', fontSize: 14 }}>Por semana</button>
      </div>

      {carregando ? (
        <div className="v2-carregando" role="status" aria-label="Carregando"><span className="v2-girando" /></div>
      ) : lista.length === 0 ? (
        <div className="v2-cartao v2-vazio" style={{ marginTop: 16 }}>
          <FreedomIcon nome="trofeu" tamanho={72} />
          <strong>Nenhum campeão ainda</strong>
          <p>Os três primeiros entram aqui quando {aba === 'monthly' ? 'o mês' : 'a semana'} fecha.</p>
        </div>
      ) : (
        <div className="v2-hall__lista">
          {lista.map(snap => (
            <section key={snap.id} className="v2-cartao v2-hall__periodo" aria-label={snap.label}>
              <div className="v2-hall__cabeca">
                <h2>{snap.label}</h2>
                <span>fechou em {new Date(snap.savedAt).toLocaleDateString('pt-BR')}</span>
              </div>
              {snap.top3.map(e => (
                <div key={e.userId} className={`v2-hall__linha v2-hall__linha--${e.position}`}>
                  <FreedomIcon nome={MEDALHA[e.position]} tamanho={30} rotulo={`${e.position}º lugar`} />
                  <Avatar foto={e.profilePhoto} nome={e.fullName || e.username} />
                  <div className="v2-hall__nome">
                    <strong>{e.fullName || e.username}</strong>
                    <span>{e.username}</span>
                  </div>
                  <div className="v2-hall__xp">
                    <strong><FreedomIcon nome="raio" tamanho={16} />{e.xp.toLocaleString('pt-BR')}</strong>
                    {e.activitiesCount > 0 && <span>{e.activitiesCount} {e.activitiesCount === 1 ? 'exercício' : 'exercícios'}</span>}
                  </div>
                </div>
              ))}
            </section>
          ))}
        </div>
      )}
    </main>
  );
};

export default RankingHistoryScreen;
