import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Download, Loader2, RefreshCw, Shuffle, Sparkles, Users, UserPlus, HeartCrack, CheckCircle2, Instagram, Wand2 } from 'lucide-react';
import { christmasApi, XmasParticipantRow, XMAS_THEMES } from '../../services/christmasApi';
import { StoriesReview } from '../christmas/ChristmasStoriesBanner';
import { showToast } from '../Toast';

// ════════════════════════════════════════════════════════════════
// ABA "CHRISTMAS" — acompanhamento do Christmas Challenge (dez/2026):
// participantes, corações, dias feitos, stories, entradas no sorteio,
// conteúdo já gerado por dia e o próprio sorteio no fim.
// ════════════════════════════════════════════════════════════════

type SortKey = 'name' | 'daysDone' | 'hearts' | 'entries' | 'joinedAt';

const themeLabel = (t: string) => XMAS_THEMES.find(x => x.id === t)?.label || t;

// Sorteio ponderado: cada entrada é um bilhete; o 2º lugar sai entre
// as OUTRAS pessoas (a mesma pessoa não ganha duas vezes).
const draw = (pool: XmasParticipantRow[]) => {
  const rand = (n: number) => { const a = new Uint32Array(1); crypto.getRandomValues(a); return a[0] % n; };
  const pickOne = (list: XmasParticipantRow[]) => {
    const tickets = list.flatMap(p => Array(p.entries).fill(p) as XmasParticipantRow[]);
    return tickets.length ? tickets[rand(tickets.length)] : null;
  };
  const first = pickOne(pool);
  const second = first ? pickOne(pool.filter(p => p.uid !== first.uid)) : null;
  return { first, second, at: Date.now() };
};

const ChristmasTab: React.FC = () => {
  const [data, setData] = useState<Awaited<ReturnType<typeof christmasApi.adminOverview>> | null>(null);
  const [loading, setLoading] = useState(true);
  const [sort, setSort] = useState<SortKey>('daysDone');
  const [filter, setFilter] = useState<'all' | 'guests' | 'students' | 'eligible' | 'eliminated'>('all');
  const [pregenBusy, setPregenBusy] = useState(false);
  const [result, setResult] = useState<ReturnType<typeof draw> | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try { setData(await christmasApi.adminOverview()); }
    catch (e) { showToast(e instanceof Error ? e.message : 'Erro ao carregar o desafio.', 'error'); }
    setLoading(false);
  }, []);
  useEffect(() => { load(); }, [load]);

  const rows = useMemo(() => {
    const list = (data?.participants || []).filter(p =>
      filter === 'all' ? true : filter === 'guests' ? p.isGuest : filter === 'students' ? !p.isGuest : filter === 'eligible' ? !p.eliminated : p.eliminated);
    const dir = sort === 'name' ? 1 : -1;
    return [...list].sort((a, b) => {
      const va = a[sort] as any, vb = b[sort] as any;
      return (typeof va === 'string' ? va.localeCompare(vb) : va - vb) * dir;
    });
  }, [data, sort, filter]);

  const kpis = useMemo(() => {
    const ps = data?.participants || [];
    return [
      { i: <Users className="w-5 h-5" />, v: ps.length, l: 'Participantes' },
      { i: <UserPlus className="w-5 h-5" />, v: ps.filter(p => p.isGuest).length, l: 'Não alunos' },
      { i: <CheckCircle2 className="w-5 h-5" />, v: ps.filter(p => p.todayDone >= 3).length, l: 'Fecharam hoje' },
      { i: <HeartCrack className="w-5 h-5" />, v: ps.filter(p => p.eliminated).length, l: 'Fora do sorteio' },
      { i: <Instagram className="w-5 h-5" />, v: ps.reduce((a, p) => a + p.storiesApproved, 0), l: 'Stories aprovados' },
      { i: <Sparkles className="w-5 h-5" />, v: ps.filter(p => !p.eliminated).reduce((a, p) => a + p.entries, 0), l: 'Bilhetes no sorteio' },
    ];
  }, [data]);

  const exportCsv = () => {
    const head = ['Nome', 'Usuário', 'E-mail', 'Tipo', 'Nível', 'Vertente', 'Dias feitos', 'Corações', 'Perdas de prazo', 'Eliminado', 'Stories aprovados', 'Entradas no sorteio', 'Inscrição'];
    const lines = rows.map(p => [p.name, p.username, p.email, p.isGuest ? 'Não aluno' : 'Aluno', p.level, themeLabel(p.theme), p.daysDone, p.hearts, p.misses, p.eliminated ? 'sim' : 'não', p.storiesApproved, p.entries, new Date(p.joinedAt).toLocaleString('pt-BR')]);
    const csv = [head, ...lines].map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(';')).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }));
    a.download = `christmas-challenge-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
  };

  const pregen = async (days: number[]) => {
    setPregenBusy(true);
    try { const r = await christmasApi.adminPregen(days, true); showToast(r.ok ? `Geração dos dias ${r.days.join(', ')} disparada. Leva alguns minutos — atualize esta aba depois.` : 'Não consegui disparar.', r.ok ? 'success' : 'error', 8000); }
    catch (e) { showToast(e instanceof Error ? e.message : 'Erro.', 'error'); }
    setPregenBusy(false);
  };

  if (loading && !data) return <div className="py-24 text-center"><Loader2 className="w-10 h-10 animate-spin mx-auto text-[#f7931e]" /></div>;
  if (!data) return null;
  const today = data.today;
  const finished = today > 25;
  const pool = data.participants.filter(p => !p.eliminated);

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h2 className="text-2xl font-black text-white uppercase tracking-tighter">🎄 Christmas Challenge</h2>
          <p className="text-xs text-gray-400">{today < 1 ? 'Começa 01/12 à meia-noite.' : today <= 24 ? `Hoje é o dia ${today} de 24.` : today === 25 ? 'Último prazo: dia 24 atrasado até 23:59 de hoje.' : 'Desafio encerrado — hora do sorteio!'}</p>
        </div>
        <button onClick={load} className="flex items-center gap-2 px-4 py-2 rounded-xl bg-[#333333] text-gray-300 hover:text-white text-[10px] font-black uppercase tracking-widest">{loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />} Atualizar</button>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-6 gap-3">
        {kpis.map(k => (
          <div key={k.l} className="bg-[#2a2a2a] p-4 rounded-[1.5rem] border border-white/5">
            <div className="w-9 h-9 rounded-xl bg-[#f7931e]/10 flex items-center justify-center text-[#f7931e] mb-2">{k.i}</div>
            <p className="text-2xl font-black text-white tabular-nums leading-none">{k.v}</p>
            <p className="text-[9px] font-black text-gray-500 uppercase tracking-widest mt-1.5">{k.l}</p>
          </div>
        ))}
      </div>

      {/* Stories pendentes */}
      <div className="bg-[#2a2a2a] rounded-[2rem] p-5 md:p-6 border border-white/5">
        <h3 className="text-white font-black uppercase tracking-tighter mb-4 flex items-center gap-2"><Instagram className="w-5 h-5 text-[#f7931e]" /> Prints de stories aguardando</h3>
        <StoriesReview onChange={() => { /* a lista se atualiza sozinha */ }} />
      </div>

      {/* Participantes */}
      <div className="bg-[#2a2a2a] rounded-[2rem] p-5 md:p-6 border border-white/5">
        <div className="flex items-center justify-between gap-3 flex-wrap mb-4">
          <h3 className="text-white font-black uppercase tracking-tighter">Participantes ({rows.length})</h3>
          <div className="flex gap-2 flex-wrap">
            <select value={filter} onChange={e => setFilter(e.target.value as any)} className="bg-[#222222] border border-white/10 rounded-xl px-3 py-2 text-xs text-white">
              <option value="all">Todos</option><option value="students">Alunos</option><option value="guests">Não alunos</option><option value="eligible">No sorteio</option><option value="eliminated">Fora do sorteio</option>
            </select>
            <select value={sort} onChange={e => setSort(e.target.value as SortKey)} className="bg-[#222222] border border-white/10 rounded-xl px-3 py-2 text-xs text-white">
              <option value="daysDone">Mais dias feitos</option><option value="entries">Mais entradas</option><option value="hearts">Mais corações</option><option value="joinedAt">Inscrição mais recente</option><option value="name">Nome</option>
            </select>
            <button onClick={exportCsv} className="flex items-center gap-2 px-4 py-2 rounded-xl bg-[#333333] text-gray-300 hover:text-white text-[10px] font-black uppercase tracking-widest"><Download className="w-4 h-4" /> CSV</button>
          </div>
        </div>
        {rows.length === 0 ? <p className="text-gray-500 text-sm">Ninguém aqui ainda.</p> : (
          <div className="overflow-x-auto custom-scrollbar">
            <table className="w-full text-xs">
              <thead><tr className="text-left text-[9px] font-black uppercase tracking-widest text-gray-500">
                <th className="py-2 pr-3">Participante</th><th className="pr-3">Tipo</th><th className="pr-3">Nível · vertente</th><th className="pr-3">Hoje</th><th className="pr-3">Dias</th><th className="pr-3">Vidas</th><th className="pr-3">Stories</th><th>Entradas</th>
              </tr></thead>
              <tbody>
                {rows.map(p => (
                  <tr key={p.uid} className="border-t border-white/5">
                    <td className="py-2.5 pr-3"><p className="text-white font-black">{p.name || p.username}</p><p className="text-[10px] text-gray-500">{p.username} · {p.email}</p></td>
                    <td className="pr-3"><span className={`px-2 py-0.5 rounded-md text-[9px] font-black uppercase ${p.isGuest ? 'bg-sky-500/15 text-sky-300' : 'bg-[#f7931e]/15 text-[#f7931e]'}`}>{p.isGuest ? 'Não aluno' : 'Aluno'}</span></td>
                    <td className="pr-3 text-gray-300">{p.level} · {themeLabel(p.theme)}</td>
                    <td className="pr-3 text-gray-300">{p.todayDone}/3</td>
                    <td className="pr-3 text-white font-black">{p.daysDone}/24</td>
                    <td className="pr-3">{p.eliminated ? '💔' : '❤️'.repeat(p.hearts) + '🤍'.repeat(2 - p.hearts)}</td>
                    <td className="pr-3 text-gray-300">{p.storiesApproved}{p.storiesPending ? <span className="text-[#f5c542]"> (+{p.storiesPending})</span> : ''}</td>
                    <td className="text-white font-black">{p.eliminated ? '—' : `${p.entries}x`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Conteúdo gerado */}
      <div className="bg-[#2a2a2a] rounded-[2rem] p-5 md:p-6 border border-white/5">
        <h3 className="text-white font-black uppercase tracking-tighter mb-1 flex items-center gap-2"><Wand2 className="w-5 h-5 text-[#f7931e]" /> Exercícios já gerados por dia</h3>
        <p className="text-[11px] text-gray-400 mb-4">Cada dia tem {data.perDayTotal} exercícios possíveis (5 níveis × 4 vertentes × 3). A plataforma gera sozinha, de hora em hora, os dias 1–3 inteiros e depois hoje/amanhã das combinações com inscritos; o resto é gerado pelo primeiro participante que abrir.</p>
        <div className="grid grid-cols-6 md:grid-cols-12 gap-2">
          {Array.from({ length: 24 }, (_, i) => {
            const n = data.bankPerDay[i + 1] || 0;
            const pct = Math.round((n / data.perDayTotal) * 100);
            return (
              <div key={i} title={`Dia ${i + 1}: ${n}/${data.perDayTotal}`} className="bg-[#222222] rounded-xl p-2 text-center border border-white/5">
                <p className="text-[10px] font-black text-gray-400">D{i + 1}</p>
                <div className="h-1.5 bg-white/10 rounded-full mt-1 overflow-hidden"><div className="h-full bg-[#2fa36a]" style={{ width: `${pct}%` }} /></div>
                <p className="text-[9px] text-gray-500 mt-1">{n}</p>
              </div>
            );
          })}
        </div>
        <div className="flex gap-2 flex-wrap mt-4">
          <button disabled={pregenBusy} onClick={() => pregen([1, 2, 3])} className="px-4 py-2 rounded-xl bg-[#333333] text-gray-200 hover:text-white text-[10px] font-black uppercase tracking-widest">Gerar dias 1–3 (todas as combinações)</button>
          {today >= 1 && today < 24 && <button disabled={pregenBusy} onClick={() => pregen([today, today + 1])} className="px-4 py-2 rounded-xl bg-[#333333] text-gray-200 hover:text-white text-[10px] font-black uppercase tracking-widest">Gerar hoje e amanhã (todas)</button>}
        </div>
      </div>

      {/* Sorteio */}
      <div className="rounded-[2rem] p-5 md:p-6 border-2 border-[#f5c542]/40" style={{ background: 'linear-gradient(150deg, #3a0a12, #0f3d2a)' }}>
        <h3 className="text-white font-black uppercase tracking-tighter mb-1 flex items-center gap-2"><Shuffle className="w-5 h-5 text-[#f5c542]" /> Sorteio</h3>
        <p className="text-[11px] text-white/70 mb-4">Entra quem terminou sem perder 3 prazos. Cada pessoa tem 1 bilhete + 1 por story aprovado (máx. 6). O 2º lugar sai entre as outras pessoas. {finished ? '' : 'Atenção: o desafio ainda não terminou — um sorteio agora seria só um teste.'}</p>
        <button onClick={() => setResult(draw(pool))} disabled={!pool.length} className="px-6 py-3 rounded-xl bg-[#f5c542] text-[#3a0a12] font-black uppercase tracking-widest text-xs disabled:opacity-40">{finished ? 'Sortear agora' : 'Sorteio de teste'}</button>
        {result && (
          <div className="mt-4 grid sm:grid-cols-2 gap-3">
            {[{ l: '🥇 1º lugar — R$ 300 + 2 meses (Grupo)', p: result.first }, { l: '🥈 2º lugar — 1 mês (Grupo)', p: result.second }].map(x => (
              <div key={x.l} className="bg-black/30 rounded-2xl p-4 border border-white/10">
                <p className="text-[10px] font-black uppercase tracking-widest text-[#f5c542]">{x.l}</p>
                <p className="text-white font-black text-lg mt-1">{x.p ? (x.p.name || x.p.username) : '—'}</p>
                {x.p && <p className="text-[11px] text-white/70">{x.p.username} · {x.p.email} · {x.p.entries} bilhete(s)</p>}
              </div>
            ))}
            <p className="text-[10px] text-white/50 sm:col-span-2">Sorteado em {new Date(result.at).toLocaleString('pt-BR')}. Tire um print desta tela para registro (sortear de novo gera outro resultado).</p>
          </div>
        )}
      </div>
    </div>
  );
};

export default ChristmasTab;
