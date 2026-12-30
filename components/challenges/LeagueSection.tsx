import React, { useCallback, useEffect, useState } from 'react';
import { ChevronLeft, Search, X, Users } from 'lucide-react';
import { showToast } from '../Toast';
import { UserSession, UserChallenge } from '../../types';
import { api } from '../../services/api';
import { duelApi, DuelSearchPlayer } from '../../services/duelApi';
import FreedomIcon from '../../v2/FreedomIcon';
import { Folha, PlayerAvatar } from './ui';

// ════════════════════════════════════════════════════════════════
// LIGA EM GRUPO — corrida de XP entre amigos (visual da v2, 29/12)
// ────────────────────────────────────────────────────────────────
// Quem cria escolhe nome, duração, foco e convida colegas. Durante o
// período, todo exercício do app soma XP para a liga (quem grava é o
// servidor, em award-activity). Ao fim, vence quem fez mais XP.
//
// Consertos junto com o visual novo:
//   • convidar usava a lista de todos os usuários, que o navegador não
//     pode mais ler (segurança de 28/12); agora usa a busca do servidor
//     (a mesma do Duelo);
//   • o convite mostrava o código da conta no lugar do nome; o servidor
//     agora guarda @, primeiro nome e foto de cada participante (`info`);
//   • "Ver ranking" não fazia nada; o ranking aparece no próprio cartão;
//   • os convites recebidos também aparecem aqui, com Entrar e Agora não.
// ════════════════════════════════════════════════════════════════

type InfoLiga = { username: string; name?: string; photo?: string | null };
type Liga = UserChallenge & { info?: Record<string, InfoLiga> };

interface LeagueSectionProps {
  user: UserSession;
  onHome: () => void;
}

const DURACOES = [3, 7, 14, 30];
const FOCOS = ['Geral', 'Gramática', 'Vocabulário', 'Business', 'Leitura', 'Listening', 'Escrita'];
const MAX_ATIVAS = 5;

const nomeDe = (c: Liga, uid: string, meuId: string) =>
  uid === meuId ? 'Você' : (c.info?.[uid]?.username || 'Colega');

const ranking = (c: Liga) => (c.participantIds || [])
  .map(id => ({ id, xp: c.participantStats?.[id]?.xpGained || 0, n: c.participantStats?.[id]?.activitiesDone || 0 }))
  .sort((a, b) => b.xp - a.xp || b.n - a.n);

// Nunca passa da duração escolhida: se o relógio do aparelho estiver um
// pouco atrasado em relação ao servidor, uma liga de 3 dias mostrava "faltam 4".
const diasRestantes = (c: Liga) => {
  const dias = Math.max(0, Math.ceil((c.endDate - Date.now()) / 86400000));
  return c.durationDays ? Math.min(c.durationDays, dias) : dias;
};

// Resposta a um convite. Aceitar = a pessoa aparece em participantIds;
// recusar = manda sem ela. O servidor só mexe na própria pessoa.
export const responderConviteLiga = async (c: UserChallenge, meuId: string, aceitar: boolean) => {
  const ids = c.participantIds || [];
  await api.saveChallenge({ ...c, participantIds: aceitar ? [...ids, meuId] : ids.filter(x => x !== meuId) });
};

const LeagueSection: React.FC<LeagueSectionProps> = ({ user, onHome }) => {
  const [ligas, setLigas] = useState<Liga[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [criando, setCriando] = useState(false);
  const [respondendo, setRespondendo] = useState<string | null>(null);
  const eu = user.userId;

  const carregar = useCallback(async () => {
    try {
      const data = await api.getChallenges() as Liga[];
      setLigas(data.filter(c => (c.participantIds || []).includes(eu) || c.creatorId === eu || (c.pendingInvites || []).includes(eu)));
    } catch {
      showToast('Não conseguimos carregar as ligas agora.', 'error');
    } finally { setCarregando(false); }
  }, [eu]);
  useEffect(() => { carregar(); }, [carregar]);

  const responder = async (c: Liga, aceitar: boolean) => {
    if (respondendo) return;
    setRespondendo(c.id);
    try {
      await responderConviteLiga(c, eu, aceitar);
      showToast(aceitar ? `Você entrou na liga "${c.name}". Cada exercício agora conta XP para ela.` : 'Convite recusado.', aceitar ? 'success' : 'info');
      await carregar();
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Não deu para responder o convite.', 'error');
    } finally { setRespondendo(null); }
  };

  const convites = ligas.filter(c => c.status === 'active' && (c.pendingInvites || []).includes(eu) && !(c.participantIds || []).includes(eu));
  const ativas = ligas.filter(c => c.status === 'active' && (c.participantIds || []).includes(eu));
  const encerradas = ligas.filter(c => c.status === 'closed' && (c.participantIds || []).includes(eu))
    .sort((a, b) => b.endDate - a.endDate);
  const posicoes = encerradas.map(c => ranking(c).findIndex(p => p.id === eu));
  const medalhas = { ouro: posicoes.filter(p => p === 0).length, prata: posicoes.filter(p => p === 1).length, bronze: posicoes.filter(p => p === 2).length };

  const abrirCriar = () => {
    if (ativas.length >= MAX_ATIVAS) { showToast(`Você já está em ${MAX_ATIVAS} ligas ativas. Espere alguma terminar para criar outra.`, 'info'); return; }
    setCriando(true);
  };

  return (
    <main className="v2 v2-tela v2-duelo v2-duelo--largo">
      <header className="v2-duelo__topo">
        <button type="button" className="v2-duelo__voltar" onClick={onHome} aria-label="Voltar aos Games"><ChevronLeft size={26} /></button>
        <div className="v2-duelo__titulo">
          <h1>Liga em Grupo</h1>
          <p>Corrida de XP com os amigos: cada exercício do app conta pontos.</p>
        </div>
      </header>

      {carregando ? (
        <div style={{ display: 'flex', justifyContent: 'center', padding: '80px 0' }}><span className="v2-girando" /></div>
      ) : (
        <div className="v2-duelo__grade">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16, minWidth: 0 }}>
            <button type="button" className="v2-botao v2-botao--principal v2-botao--largo" style={{ height: 54, fontSize: 17 }} onClick={abrirCriar}>
              <FreedomIcon nome="trofeu" tamanho={26} /> Criar uma liga
            </button>

            {convites.length > 0 && (
              <section style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div className="v2-duelo__secao"><h2>Convites para você</h2><span>{convites.length}</span></div>
                {convites.map(c => (
                  <CartaoConvite key={c.id} liga={c} eu={eu} ocupado={respondendo === c.id} onResponder={(a) => responder(c, a)} />
                ))}
              </section>
            )}

            <section style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div className="v2-duelo__secao"><h2>Ligas em andamento</h2>{ativas.length > 0 && <span>{ativas.length} de {MAX_ATIVAS}</span>}</div>
              {ativas.length === 0 ? (
                <div className="v2-duelo__vazio">
                  <FreedomIcon nome="trofeu" tamanho={56} />
                  <h2>Nenhuma liga rolando</h2>
                  <p>Crie uma liga, chame os colegas e vejam quem estuda mais nos próximos dias.</p>
                </div>
              ) : ativas.map(c => <CartaoLiga key={c.id} liga={c} eu={eu} />)}
            </section>

            {encerradas.length > 0 && (
              <section style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div className="v2-duelo__secao"><h2>Ligas encerradas</h2></div>
                <ul className="v2-duelo__lista">
                  {encerradas.slice(0, 8).map((c, i) => {
                    const pos = posicoes[i];
                    const medalha = pos === 0 ? 'medalha-ouro' : pos === 1 ? 'medalha-prata' : pos === 2 ? 'medalha-bronze' : null;
                    return (
                      <li key={c.id} className="v2-duelo__linha" style={{ cursor: 'default' }}>
                        {medalha ? <FreedomIcon nome={medalha} tamanho={36} /> : <span className="v2-duelo__escolha-icone" style={{ width: 36, height: 36, fontWeight: 900 }}>{pos + 1}º</span>}
                        <span style={{ flex: 1, minWidth: 0 }}>
                          <span className="v2-duelo__linha-nome"><b>{c.name}</b></span>
                          <span className="v2-duelo__linha-sub">{pos === 0 ? 'Você venceu' : `Você ficou em ${pos + 1}º`}, terminou em {new Date(c.endDate).toLocaleDateString('pt-BR')}</span>
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </section>
            )}
          </div>

          <aside className="v2-cartao" style={{ display: 'flex', flexDirection: 'column', gap: 12 }} aria-label="Seus resultados na Liga">
            <h2 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>Seus resultados</h2>
            <div className="v2-duelo__numeros">
              <div className="v2-duelo__numero" style={{ alignItems: 'center' }}><FreedomIcon nome="medalha-ouro" tamanho={30} /><strong>{medalhas.ouro}</strong><span>1º lugar</span></div>
              <div className="v2-duelo__numero" style={{ alignItems: 'center' }}><FreedomIcon nome="medalha-prata" tamanho={30} /><strong>{medalhas.prata}</strong><span>2º lugar</span></div>
              <div className="v2-duelo__numero" style={{ alignItems: 'center' }}><FreedomIcon nome="medalha-bronze" tamanho={30} /><strong>{medalhas.bronze}</strong><span>3º lugar</span></div>
            </div>
            <p className="v2-suave" style={{ margin: 0, fontSize: 13, lineHeight: 1.5, fontWeight: 500 }}>
              Vale o XP dos exercícios feitos durante a liga, em qualquer parte do app. Refazer um exercício já feito não conta XP.
            </p>
          </aside>
        </div>
      )}

      {criando && <CriarLiga eu={eu} onClose={() => setCriando(false)} onCriada={async () => { setCriando(false); await carregar(); }} />}
    </main>
  );
};

// ── Convite recebido ────────────────────────────────────────────
export const CartaoConvite: React.FC<{ liga: Liga; eu: string; ocupado: boolean; onResponder: (aceitar: boolean) => void }> = ({ liga, eu, ocupado, onResponder }) => {
  const quem = liga.info?.[liga.creatorId];
  return (
    <section className="v2-cartao" style={{ display: 'flex', flexDirection: 'column', gap: 12, border: '2px solid rgba(247,147,30,.45)' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <PlayerAvatar photo={quem?.photo} name={quem?.username || 'Colega'} size={44} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <b style={{ display: 'block', fontSize: 16 }}>{quem?.username || 'Um colega'} te chamou para a liga</b>
          <span style={{ fontSize: 16, fontWeight: 800, color: 'var(--laranja)' }}>{liga.name}</span>
        </div>
      </div>
      <div className="v2-duelo__chips">
        <span className="v2-duelo__chip" style={{ background: 'var(--superficie-2)' }}>{liga.durationDays} dias</span>
        {liga.focus && <span className="v2-duelo__chip" style={{ background: 'var(--superficie-2)' }}>{liga.focus}</span>}
        <span className="v2-duelo__chip" style={{ background: 'var(--superficie-2)' }}><Users size={14} />{(liga.participantIds || []).length} na liga</span>
      </div>
      {liga.rules && <p className="v2-suave" style={{ margin: 0, fontSize: 14, lineHeight: 1.5, fontWeight: 500 }}>“{liga.rules}”</p>}
      <div style={{ display: 'flex', gap: 8 }}>
        <button type="button" className="v2-botao v2-botao--principal" style={{ flex: 1, height: 48 }} onClick={() => onResponder(true)} disabled={ocupado}>
          {ocupado ? <span className="v2-girando v2-girando--escuro" /> : 'Entrar na liga'}
        </button>
        <button type="button" className="v2-botao" style={{ flex: 1, height: 48, background: 'var(--superficie-2)' }} onClick={() => onResponder(false)} disabled={ocupado}>Agora não</button>
      </div>
    </section>
  );
};

// ── Liga em andamento, com o ranking ────────────────────────────
const CartaoLiga: React.FC<{ liga: Liga; eu: string }> = ({ liga, eu }) => {
  const lista = ranking(liga);
  const minhaPos = lista.findIndex(p => p.id === eu);
  const mostrar = lista.slice(0, 5);
  if (minhaPos >= 5) mostrar.push(lista[minhaPos]);
  const dias = diasRestantes(liga);
  const pendentes = (liga.pendingInvites || []).length;
  return (
    <section className="v2-cartao" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <h3 style={{ margin: 0, fontSize: 18, fontWeight: 900 }}>{liga.name}</h3>
          <p className="v2-suave" style={{ margin: '2px 0 0', fontSize: 13, fontWeight: 600 }}>
            {liga.focus || 'Geral'} · {dias === 0 ? 'termina hoje' : `faltam ${dias} dia${dias === 1 ? '' : 's'}`}{pendentes > 0 ? ` · ${pendentes} convite${pendentes === 1 ? '' : 's'} sem resposta` : ''}
          </p>
        </div>
        {minhaPos >= 0 && <span className="v2-duelo__chip" style={{ background: 'var(--superficie-2)' }}>Você: {minhaPos + 1}º</span>}
      </div>
      <ol style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 6 }} aria-label={`Ranking da liga ${liga.name}`}>
        {mostrar.map(p => {
          const pos = lista.indexOf(p);
          const medalha = pos === 0 ? 'medalha-ouro' : pos === 1 ? 'medalha-prata' : pos === 2 ? 'medalha-bronze' : null;
          const sou = p.id === eu;
          return (
            <li key={p.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 10px', borderRadius: 12, background: sou ? 'rgba(247,147,30,.12)' : 'var(--superficie-2)', outline: sou ? '1.5px solid rgba(247,147,30,.5)' : undefined }}>
              <span style={{ width: 26, display: 'flex', justifyContent: 'center', fontSize: 14, fontWeight: 900, color: 'var(--texto-suave)' }}>
                {medalha ? <FreedomIcon nome={medalha} tamanho={24} /> : `${pos + 1}º`}
              </span>
              <PlayerAvatar photo={liga.info?.[p.id]?.photo} name={liga.info?.[p.id]?.username || '?'} size={30} />
              <span style={{ flex: 1, minWidth: 0, fontSize: 15, fontWeight: 800, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{nomeDe(liga, p.id, eu)}</span>
              <span style={{ fontSize: 14, fontWeight: 800, fontVariantNumeric: 'tabular-nums' }}>{p.xp.toLocaleString('pt-BR')} XP</span>
            </li>
          );
        })}
      </ol>
    </section>
  );
};

// ── Criar liga ──────────────────────────────────────────────────
const CriarLiga: React.FC<{ eu: string; onClose: () => void; onCriada: () => void }> = ({ eu, onClose, onCriada }) => {
  const [nome, setNome] = useState('');
  const [duracao, setDuracao] = useState(7);
  const [foco, setFoco] = useState('Geral');
  const [combinado, setCombinado] = useState('');
  const [q, setQ] = useState('');
  const [resultados, setResultados] = useState<DuelSearchPlayer[]>([]);
  const [buscando, setBuscando] = useState(false);
  const [convidados, setConvidados] = useState<DuelSearchPlayer[]>([]);
  const [salvando, setSalvando] = useState(false);

  // Mesma busca do Duelo (no servidor), com "respiro" de 350 ms.
  useEffect(() => {
    let vivo = true;
    setBuscando(true);
    const t = setTimeout(async () => {
      try { const r = await duelApi.search(q); if (vivo) setResultados(r.players.filter(p => p.uid !== eu)); }
      catch { if (vivo) setResultados([]); }
      finally { if (vivo) setBuscando(false); }
    }, q ? 350 : 0);
    return () => { vivo = false; clearTimeout(t); };
  }, [q, eu]);

  const alternar = (p: DuelSearchPlayer) => setConvidados(lista => lista.some(x => x.uid === p.uid) ? lista.filter(x => x.uid !== p.uid) : [...lista, p].slice(0, 30));

  const criar = async () => {
    if (salvando) return;
    if (nome.trim().length < 3) { showToast('Dê um nome para a liga (pelo menos 3 letras).', 'info'); return; }
    if (convidados.length === 0) { showToast('Convide pelo menos um colega.', 'info'); return; }
    setSalvando(true);
    try {
      // O servidor monta datas, placar e participantes; daqui vão só as escolhas.
      await api.saveChallenge({
        id: crypto.randomUUID(), name: nome.trim(), creatorId: eu, participantIds: [eu],
        pendingInvites: convidados.map(p => p.uid), startDate: Date.now(), endDate: Date.now() + duracao * 86400000,
        durationDays: duracao, focus: foco, rules: combinado.trim(), status: 'active', participantStats: {},
      } as UserChallenge);
      showToast(`Liga criada! ${convidados.length === 1 ? 'O convite foi enviado.' : `${convidados.length} convites enviados.`}`, 'success');
      onCriada();
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Não deu para criar a liga.', 'error');
    } finally { setSalvando(false); }
  };

  return (
    <Folha titulo="Nova liga" onClose={onClose} rodape={
      <button type="button" className="v2-botao v2-botao--principal v2-botao--largo" style={{ height: 54, fontSize: 17 }} onClick={criar} disabled={salvando}>
        {salvando ? <span className="v2-girando v2-girando--escuro" /> : convidados.length ? `Criar e convidar ${convidados.length}` : 'Criar liga'}
      </button>
    }>
      <div>
        <label className="v2-duelo__rotulo" htmlFor="liga-nome">Nome da liga</label>
        <input id="liga-nome" className="v2-duelo__campo" value={nome} onChange={e => setNome(e.target.value)} maxLength={60} placeholder="Ex.: Turma de terça" />
      </div>
      <div>
        <span className="v2-duelo__rotulo">Duração</span>
        <div className="v2-duelo__opcoes-linha" role="radiogroup" aria-label="Duração">
          {DURACOES.map(d => <button key={d} type="button" role="radio" aria-checked={duracao === d} className="v2-duelo__opcao-pilula" onClick={() => setDuracao(d)}>{d} dias</button>)}
        </div>
      </div>
      <div>
        <span className="v2-duelo__rotulo">Foco</span>
        <div className="v2-duelo__opcoes-linha" role="radiogroup" aria-label="Foco">
          {FOCOS.map(f => <button key={f} type="button" role="radio" aria-checked={foco === f} className="v2-duelo__opcao-pilula" style={{ flex: '0 0 auto' }} onClick={() => setFoco(f)}>{f}</button>)}
        </div>
        <p className="v2-suave" style={{ margin: '8px 0 0', fontSize: 13, lineHeight: 1.45, fontWeight: 500 }}>O foco é um combinado entre vocês: todo XP do app conta para a liga.</p>
      </div>
      <div>
        <label className="v2-duelo__rotulo" htmlFor="liga-combinado">Combinado (opcional)</label>
        <textarea id="liga-combinado" className="v2-duelo__campo" value={combinado} onChange={e => setCombinado(e.target.value)} maxLength={500} placeholder="Ex.: quem perder paga o café" />
      </div>
      <div>
        <span className="v2-duelo__rotulo">Convidar colegas</span>
        {convidados.length > 0 && (
          <div className="v2-duelo__chips" style={{ marginBottom: 10 }}>
            {convidados.map(p => (
              <button key={p.uid} type="button" className="v2-duelo__chip" style={{ background: 'rgba(247,147,30,.15)', color: 'var(--laranja)' }} onClick={() => alternar(p)} aria-label={`Tirar ${p.username} da lista`}>
                {p.username}<X size={14} />
              </button>
            ))}
          </div>
        )}
        <div style={{ position: 'relative' }}>
          <Search size={18} style={{ position: 'absolute', left: 14, top: '50%', transform: 'translateY(-50%)', color: 'var(--inativo)' }} />
          <input className="v2-duelo__campo" style={{ paddingLeft: 42 }} value={q} onChange={e => setQ(e.target.value)} placeholder="Digite o @ ou o nome" aria-label="Buscar colega para convidar" />
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 10, maxHeight: 220, overflowY: 'auto' }}>
          {buscando && <div style={{ display: 'flex', justifyContent: 'center', padding: 12 }}><span className="v2-girando" /></div>}
          {!buscando && resultados.length === 0 && <p className="v2-suave" style={{ textAlign: 'center', fontSize: 14, padding: 12, margin: 0 }}>Ninguém encontrado.</p>}
          {!buscando && resultados.map(p => {
            const marcado = convidados.some(x => x.uid === p.uid);
            return (
              <button key={p.uid} type="button" aria-pressed={marcado} className="v2-duelo__escolha" style={{ padding: 10 }} onClick={() => alternar(p)}>
                <PlayerAvatar photo={p.photo} name={p.username || p.name} size={36} />
                <span style={{ flex: 1, minWidth: 0 }}><b style={{ display: 'block', fontSize: 15 }}>{p.username}</b><span className="v2-suave" style={{ fontSize: 13 }}>{p.name}</span></span>
                <span className="v2-duelo__cta" style={marcado ? { background: 'var(--laranja)', color: 'var(--fundo)' } : undefined}>{marcado ? 'Convidado' : 'Convidar'}</span>
              </button>
            );
          })}
        </div>
      </div>
    </Folha>
  );
};

export default LeagueSection;
