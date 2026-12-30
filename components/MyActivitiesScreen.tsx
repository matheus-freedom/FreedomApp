import React, { useState, useMemo } from 'react';
import { ActivityRecord, Level, Theme, UserSession } from '../types';
import { Search, RotateCcw } from 'lucide-react';
import Topo from '../v2/Topo';
import FreedomIcon from '../v2/FreedomIcon';
import { temaInfo } from '../v2/habilidades';

// ════════════════════════════════════════════════════════════════
// MINHAS ATIVIDADES (visual da v2)
// Resumo (precisão média, XP e moedas), desempenho por habilidade e
// o histórico com busca e "Refazer". Mesmos dados de antes.
// ════════════════════════════════════════════════════════════════

interface MyActivitiesScreenProps {
  user: UserSession;
  history: ActivityRecord[];
  onHome: () => void;
  onRedoActivity: (level: Level, theme: Theme, topic: string) => void;
}

const POR_PAGINA = 30;
const fr = (v: number) => (v || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
// Fração de acertos entre 0 e 1. O corte protege a média de registros
// antigos com nota maior que o total (ex.: o teste de fraude de agosto).
const fracaoDe = (r: ActivityRecord) => Math.max(0, Math.min(1, (Number(r.score) || 0) / (r.total || 1)));
const pctDe = (r: ActivityRecord) => Math.round(fracaoDe(r) * 100);
const corDa = (pct: number) => (pct >= 70 ? 'var(--verde)' : pct >= 50 ? 'var(--dourado)' : 'var(--rosa)');
const quando = (ts: number) => {
  const d = new Date(ts);
  const hoje = new Date();
  const ontem = new Date(); ontem.setDate(hoje.getDate() - 1);
  const hora = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  if (d.toDateString() === hoje.toDateString()) return `hoje, ${hora}`;
  if (d.toDateString() === ontem.toDateString()) return `ontem, ${hora}`;
  return d.toLocaleDateString('pt-BR', { day: 'numeric', month: 'short', year: d.getFullYear() === hoje.getFullYear() ? undefined : 'numeric' }).replace('.', '');
};

const MyActivitiesScreen: React.FC<MyActivitiesScreenProps> = ({ history, onHome, onRedoActivity }) => {
  const [busca, setBusca] = useState('');
  const [mostrar, setMostrar] = useState(POR_PAGINA);

  const resumo = useMemo(() => {
    if (history.length === 0) return null;
    const totalXp = history.reduce((acc, r) => acc + (r.xpGained || 0), 0);
    const totalFr = history.reduce((acc, r) => acc + (r.frGained || 0), 0);
    const media = Math.round((history.reduce((acc, r) => acc + fracaoDe(r), 0) / history.length) * 100);
    const porTema: Record<string, { acertos: number; total: number; vezes: number }> = {};
    history.forEach(r => {
      const t = (porTema[r.theme] ||= { acertos: 0, total: 0, vezes: 0 });
      t.vezes++; t.acertos += fracaoDe(r) * (r.total || 1); t.total += r.total || 1;
    });
    const temas = Object.entries(porTema)
      .map(([tema, d]) => ({ tema, pct: Math.round((d.acertos / d.total) * 100), vezes: d.vezes }))
      .sort((a, b) => b.pct - a.pct);
    return { totalXp, totalFr, media, temas };
  }, [history]);

  const filtrado = useMemo(() => {
    const q = busca.trim().toLowerCase();
    if (!q) return history;
    return history.filter(r => r.topic.toLowerCase().includes(q) || temaInfo(r.theme).nome.toLowerCase().includes(q) || r.level.toLowerCase() === q);
  }, [history, busca]);

  return (
    <main className="v2 v2-tela">
      <Topo titulo="Minhas atividades" sub={history.length ? `${history.length} ${history.length === 1 ? 'exercício feito' : 'exercícios feitos'}` : 'Seu histórico de exercícios'} onVoltar={onHome} />

      {!resumo ? (
        <div className="v2-cartao v2-vazio">
          <img src="/fred/fred-motivado.webp" alt="" />
          <strong>Nenhuma atividade ainda</strong>
          <p>Cada exercício que você fizer aparece aqui, com a nota e um botão para refazer.</p>
        </div>
      ) : (
        <div className="v2-hist__grade">
          <div className="v2-hist__resumo">
            <section aria-label="Resumo" className="v2-perfil__numeros">
              <div className="v2-perfil__numero"><FreedomIcon nome="estrela" tamanho={26} /><strong>{resumo.media}%</strong><span>de acertos, em média</span></div>
              <div className="v2-perfil__numero"><FreedomIcon nome="raio" tamanho={26} /><strong>{resumo.totalXp.toLocaleString('pt-BR')}</strong><span>XP ganho</span></div>
              <div className="v2-perfil__numero"><FreedomIcon nome="moeda" tamanho={26} /><strong>{fr(resumo.totalFr)}</strong><span>Freedom Coins</span></div>
            </section>

            <h2 className="v2-subtitulo">Por habilidade</h2>
            <section className="v2-cartao v2-hist__temas" aria-label="Acertos por habilidade">
              {resumo.temas.map(t => {
                const info = temaInfo(t.tema);
                return (
                  <div key={t.tema} className="v2-hist__tema">
                    <div className="v2-hist__tema-topo">
                      <FreedomIcon nome={info.icone} tamanho={30} />
                      <span className="v2-hist__tema-nome">{info.nome}<span>{t.vezes} {t.vezes === 1 ? 'exercício' : 'exercícios'}</span></span>
                      <span className="v2-hist__tema-pct" style={{ color: corDa(t.pct) }}>{t.pct}%</span>
                    </div>
                    <div className="v2-barra" role="img" aria-label={`${info.nome}: ${t.pct}% de acertos`}>
                      <span style={{ width: `${Math.max(3, t.pct)}%`, background: corDa(t.pct) }} />
                    </div>
                  </div>
                );
              })}
            </section>
          </div>

          <div className="v2-hist__historico">
            <h2 className="v2-subtitulo">Histórico</h2>
            <div className="v2-busca v2-hist__busca">
              <Search size={18} aria-hidden="true" />
              <input type="search" className="v2-campo" placeholder="Buscar por assunto ou habilidade" value={busca}
                onChange={(e) => { setBusca(e.target.value); setMostrar(POR_PAGINA); }} aria-label="Buscar no histórico" />
            </div>

            {filtrado.length === 0 ? (
              <div className="v2-cartao v2-vazio"><strong>Nada encontrado</strong><p>Nenhum exercício com “{busca}”. Tente outra palavra.</p></div>
            ) : (
              <>
                <ul className="v2-hist__lista">
                  {filtrado.slice(0, mostrar).map(r => {
                    const info = temaInfo(r.theme);
                    const pct = pctDe(r);
                    return (
                      <li key={r.id} className="v2-hist__item">
                        <FreedomIcon nome={info.icone} tamanho={36} />
                        <div className="v2-hist__texto">
                          <p className="v2-hist__titulo">{r.topic}</p>
                          <p className="v2-hist__meta">{r.level} · {info.nome} · {quando(r.date)}{r.xpGained ? ` · +${r.xpGained} XP` : ''}</p>
                        </div>
                        <div className="v2-hist__lado">
                          <span className="v2-hist__pct" style={{ color: corDa(pct) }} aria-label={`${pct}% de acertos`}>{pct}%</span>
                          <button type="button" className="v2-hist__refazer" onClick={() => onRedoActivity(r.level, r.theme, r.topic)} aria-label={`Refazer ${r.topic}`}>
                            <RotateCcw size={14} /> Refazer
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
                {filtrado.length > mostrar && (
                  <button type="button" className="v2-botao v2-hist__mais" onClick={() => setMostrar(m => m + POR_PAGINA)}>
                    Ver mais {Math.min(POR_PAGINA, filtrado.length - mostrar)}
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </main>
  );
};

export default MyActivitiesScreen;
