import React, { useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { UserSession } from '../types';
import { api, periodXpOf, LeaderboardFilter } from '../services/api';

// ════════════════════════════════════════════════════════════════
// Ranking do Início da v2 (pódio aprovado em 29/12).
// • Pódio com 2º, 1º e 3º lado a lado; abre no mês, com Semana, Ano e
//   Sempre (XP acumulado).
// • Embaixo, a linha do aluno: posição, XP e quanto falta para o pódio.
//   Se ele já está no pódio, a linha diz isso; se ainda não pontuou no
//   período, convida a fazer um exercício.
// • "Expandir ranking" abre a lista ali mesmo, até a tela de Ranking da
//   v2 (Perfil) ficar pronta.
// Os dados são os mesmos do ranking do Praticar (getLeaderboardData).
// Para não ler a coleção inteira de alunos a cada volta ao Início, a
// lista fica guardada por 3 minutos; o XP do próprio aluno vem sempre
// do perfil dele, que já está atualizado na tela.
// ════════════════════════════════════════════════════════════════

type Entrada = { user: UserSession; periodXp: number; periodActivities: number };

// Ranking com desconto (decisões do Matheus em 28 e 29/12):
// 1º 15%, 2º 10%, 3º 5%, só no ranking do mês. O pódio de um mês ganha
// o desconto na mensalidade do MÊS SEGUINTE (pódio de janeiro → fevereiro).
// Vale a partir de janeiro de 2027, o primeiro mês da v2.
const PREMIO_DESDE = new Date(2027, 0, 1);
const PREMIO_DO_MES = (agora: Date) => agora >= PREMIO_DESDE;

const PERIODOS: { id: LeaderboardFilter; label: string }[] = [
  { id: 'Weekly', label: 'Semana' },
  { id: 'Monthly', label: 'Mês' },
  { id: 'Annual', label: 'Ano' },
  { id: 'AllTime', label: 'Sempre' },
];

const MEDALHA = ['#F2C14E', '#C9D1DA', '#D0905C'];
const DEGRAU = [50, 34, 24];
const CORES_AVATAR = ['#2F8F7F', '#B4573C', '#8E6CB8', '#3D5A80', '#A8742A', '#5B7F3A'];
const LISTA_EXPANDIDA = 20;
const VALIDADE_MS = 3 * 60 * 1000;

const cache = new Map<LeaderboardFilter, { em: number; dados: Entrada[] }>();

const corDe = (id: string) => {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return CORES_AVATAR[h % CORES_AVATAR.length];
};

const nomeDe = (u: UserSession) => ((u.userName || u.fullName || u.username || '').trim()) || u.username;
const primeiroNome = (u: UserSession) => nomeDe(u).split(/\s+/)[0];
const xpFmt = (n: number) => `${Math.round(n).toLocaleString('pt-BR')} XP`;
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

const diasAte = (fim: Date, agora: Date) => {
  const a = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate());
  return Math.round((fim.getTime() - a.getTime()) / 86400000) + 1;
};
const faltam = (dias: number) => (dias <= 1 ? 'Termina hoje.' : `Faltam ${dias} dias.`);

// O próprio aluno fica com o mesmo azul do menu e da saudação.
const Avatar: React.FC<{ u: UserSession; tam: number; anel?: string; eu?: boolean }> = ({ u, tam, anel, eu }) => (
  <span aria-hidden="true" style={{
    width: tam, height: tam, borderRadius: '50%', background: eu ? '#3D5A80' : corDe(u.userId), flexShrink: 0, overflow: 'hidden',
    display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: Math.round(tam * 0.42), fontWeight: 800, color: '#F5EFE8',
    boxShadow: anel ? `0 0 0 2px var(--superficie), 0 0 0 4px ${anel}` : undefined,
  }}>
    {u.profilePhoto ? <img src={u.profilePhoto} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : primeiroNome(u).charAt(0).toUpperCase()}
  </span>
);

interface RankingCardProps { user: UserSession }

const RankingCard: React.FC<RankingCardProps> = ({ user }) => {
  const [periodo, setPeriodo] = useState<LeaderboardFilter>('Monthly');
  const [dados, setDados] = useState<Entrada[] | null>(() => cache.get('Monthly')?.dados || null);
  const [erro, setErro] = useState(false);
  const [aberto, setAberto] = useState(false);

  useEffect(() => {
    let vivo = true;
    const c = cache.get(periodo);
    if (c) setDados(c.dados);
    if (c && Date.now() - c.em < VALIDADE_MS) return;
    if (!c) setDados(null);
    setErro(false);
    api.getLeaderboardData(periodo)
      .then(d => { cache.set(periodo, { em: Date.now(), dados: d }); if (vivo) setDados(d); })
      .catch(() => { if (vivo) setErro(true); });
    return () => { vivo = false; };
  }, [periodo]);

  // Lista final: troca a entrada do próprio aluno pelo XP do perfil (mais
  // novo que a lista guardada) e reordena só quem pontuou.
  const lista = useMemo(() => {
    if (!dados) return null;
    const meu = periodXpOf(user, periodo);
    return dados
      .map(e => (e.user.userId === user.userId ? { ...e, user, periodXp: meu.xp, periodActivities: meu.activities } : e))
      .filter(e => e.periodXp > 0)
      .sort((a, b) => b.periodXp - a.periodXp || b.periodActivities - a.periodActivities);
  }, [dados, user, periodo]);

  const agora = new Date();
  const aviso = (() => {
    if (periodo === 'Monthly') {
      const fim = new Date(agora.getFullYear(), agora.getMonth() + 1, 0);
      const dias = faltam(diasAte(fim, agora));
      return PREMIO_DO_MES(agora)
        ? { texto: `Pódio de ${MESES[agora.getMonth()]}: 15%, 10% e 5% de desconto na mensalidade de ${MESES[(agora.getMonth() + 1) % 12]}. ${dias}`, dourado: true }
        : { texto: `Ranking de ${MESES[agora.getMonth()]}. ${dias}`, dourado: false };
    }
    if (periodo === 'Weekly') {
      const dia = agora.getDay() || 7; // segunda = 1 … domingo = 7
      const fim = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate() + (7 - dia));
      return { texto: `A semana fecha no domingo. ${faltam(diasAte(fim, agora))}`, dourado: false };
    }
    if (periodo === 'AllTime') return { texto: 'Todo o XP acumulado desde o primeiro exercício.', dourado: false };
    return { texto: `Ranking de ${agora.getFullYear()}.`, dourado: false };
  })();

  const podio = lista ? lista.slice(0, 3) : [];
  const minhaPos = lista ? lista.findIndex(e => e.user.userId === user.userId) : -1;
  const meuXp = minhaPos >= 0 && lista ? lista[minhaPos].periodXp : 0;
  const participa = !!dados?.some(e => e.user.userId === user.userId); // admin e visitantes ficam fora
  const nomePeriodo = periodo === 'Weekly' ? 'da semana' : periodo === 'Monthly' ? 'do mês' : periodo === 'Annual' ? 'do ano' : 'de todos os tempos';

  // Dois iguais no pódio (dois "Ana") ganham a inicial do sobrenome.
  const rotulo = (u: UserSession) => {
    const p = primeiroNome(u);
    const repetido = podio.filter(e => primeiroNome(e.user) === p).length > 1;
    const partes = nomeDe(u).split(/\s+/);
    return repetido && partes.length > 1 ? `${p} ${partes[partes.length - 1].charAt(0)}.` : p;
  };

  const linhaVoce = () => {
    if (!participa || !lista) return null;
    let sub: string;
    if (minhaPos < 0) sub = periodo === 'AllTime' ? 'Faça um exercício para entrar no ranking.' : `Faça um exercício para entrar no ranking ${nomePeriodo}.`;
    else if (minhaPos < 3) sub = periodo === 'Monthly' && PREMIO_DO_MES(new Date()) ? 'Você está no pódio. Segure a posição!' : 'Você está no pódio.';
    else {
      const terceiro = lista[2]?.periodXp || 0;
      sub = `Faltam ${(terceiro - meuXp + 1).toLocaleString('pt-BR')} XP para o pódio`;
    }
    return (
      <div className="v2-ranking__voce">
        <span style={{ width: 26, fontSize: 15, fontWeight: 800, color: 'var(--texto-medio)', textAlign: 'center', flexShrink: 0 }}>{minhaPos >= 0 ? `${minhaPos + 1}º` : '–'}</span>
        <Avatar u={user} tam={32} eu />
        <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
          <span style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
            <span style={{ fontSize: 15, fontWeight: 700 }}>Você</span>
            {minhaPos >= 0 && <span style={{ fontSize: 14, fontWeight: 700, color: 'var(--texto-medio)' }}>{xpFmt(meuXp)}</span>}
          </span>
          <span className="v2-suave" style={{ fontSize: 13, fontWeight: 600 }}>{sub}</span>
        </span>
      </div>
    );
  };

  // Ordem visual do pódio: 2º, 1º, 3º.
  const ordem = [1, 0, 2];

  return (
    <section className="v2-ranking" aria-labelledby="v2-ranking-titulo">
      <div className="v2-ranking__topo">
        <h2 id="v2-ranking-titulo" className="v2-secao v2-ranking__titulo">Ranking</h2>
        <div role="radiogroup" aria-label="Período do ranking" className="v2-seg">
          {PERIODOS.map(p => (
            <button key={p.id} type="button" role="radio" aria-checked={periodo === p.id}
              className="v2-seg__item" onClick={() => { setPeriodo(p.id); setAberto(false); }}>
              {p.label}
            </button>
          ))}
        </div>
      </div>

      <div className="v2-ranking__cartao">
        <p style={{ margin: '0 2px', fontSize: 13, fontWeight: 600, color: aviso.dourado ? 'var(--dourado)' : 'var(--texto-suave)' }}>{aviso.texto}</p>

        {erro && !lista ? (
          <p className="v2-suave" style={{ margin: '16px 2px 8px', fontSize: 14 }}>Não deu para carregar o ranking agora. Tente de novo daqui a pouco.</p>
        ) : !lista ? (
          <div aria-hidden="true" style={{ height: 150, marginTop: 12, borderRadius: 12, background: 'var(--superficie-2)', opacity: 0.5 }} />
        ) : (
          <>
            <ol className="v2-podio" aria-label={`Pódio ${nomePeriodo}`}>
              {ordem.map(i => {
                const e = podio[i];
                const eu = e && e.user.userId === user.userId;
                return (
                  <li key={i} className="v2-podio__coluna"
                    aria-label={e ? `${i + 1}º lugar: ${eu ? 'você' : nomeDe(e.user)}, ${xpFmt(e.periodXp)}` : `${i + 1}º lugar: vago`}>
                    {e ? (
                      <>
                        <Avatar u={e.user} tam={i === 0 ? 46 : 38} anel={eu ? 'var(--laranja)' : MEDALHA[i]} eu={eu} />
                        <span style={{ marginTop: 6, maxWidth: '100%', fontSize: 14, fontWeight: 800, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', color: eu ? 'var(--laranja)' : undefined }}>{eu ? 'Você' : rotulo(e.user)}</span>
                        <span className="v2-suave" style={{ fontSize: 12, fontWeight: 600 }}>{xpFmt(e.periodXp)}</span>
                      </>
                    ) : (
                      <>
                        <span aria-hidden="true" style={{ width: i === 0 ? 46 : 38, height: i === 0 ? 46 : 38, borderRadius: '50%', border: '2px dashed var(--linha-forte)' }} />
                        <span className="v2-suave" style={{ marginTop: 6, fontSize: 13, fontWeight: 700 }}>Vago</span>
                        <span style={{ fontSize: 12 }}>&nbsp;</span>
                      </>
                    )}
                    <span aria-hidden="true" className="v2-podio__degrau" style={{ height: DEGRAU[i], boxShadow: `inset 0 3px 0 ${MEDALHA[i]}`, color: MEDALHA[i] }}>{i + 1}º</span>
                  </li>
                );
              })}
            </ol>

            {linhaVoce()}

            {aberto && lista.length > 3 && (
              <ol start={4} className="v2-ranking__lista" aria-label={`Ranking ${nomePeriodo}, do 4º em diante`}>
                {lista.slice(3, LISTA_EXPANDIDA).map((e, k) => {
                  const eu = e.user.userId === user.userId;
                  return (
                    <li key={e.user.userId} className="v2-ranking__linha" style={eu ? { color: 'var(--laranja)' } : undefined}>
                      <span style={{ width: 26, fontSize: 14, fontWeight: 800, color: 'var(--texto-suave)', textAlign: 'center', flexShrink: 0 }}>{k + 4}</span>
                      <Avatar u={e.user} tam={30} eu={eu} />
                      <span style={{ flex: 1, minWidth: 0, fontSize: 15, fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{eu ? 'Você' : nomeDe(e.user)}</span>
                      <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--texto-medio)' }}>{xpFmt(e.periodXp)}</span>
                    </li>
                  );
                })}
              </ol>
            )}
            {aberto && lista.length <= 3 && (
              <p className="v2-suave" style={{ margin: '10px 2px 0', fontSize: 14 }}>{periodo === 'AllTime' ? 'Por enquanto, só o pódio tem XP.' : `Por enquanto, só o pódio pontuou ${periodo === 'Weekly' ? 'nesta semana' : periodo === 'Monthly' ? 'neste mês' : 'neste ano'}.`}</p>
            )}

            <button type="button" className="v2-ranking__expandir" aria-expanded={aberto} onClick={() => setAberto(a => !a)}>
              {aberto ? 'Recolher ranking' : 'Expandir ranking'}
              {aberto ? <ChevronUp size={16} color="#8F857A" /> : <ChevronDown size={16} color="#8F857A" />}
            </button>
          </>
        )}
      </div>
    </section>
  );
};

export default RankingCard;
