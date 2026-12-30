import DenunciasTab from './admin/DenunciasTab';
import { convivioApi } from '../services/convivioApi';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Search, BarChart2, Users, HeartPulse, KeyRound, Trophy, GraduationCap, RefreshCw, AlertTriangle, Gift, Coins, Instagram } from 'lucide-react';
import Topo from '../v2/Topo';
import { UserSession, StudyPlan } from '../types';
import { api } from '../services/api';
import { ASession, AHistory, AUser, PeriodKey, PERIOD_LABEL, periodRange, buildOverview, buildStudentRows, buildEngagement, fmtAgo } from '../services/analytics';
import OverviewTab from './admin/OverviewTab';
import StudentsTab from './admin/StudentsTab';
import StudentDetail from './admin/StudentDetail';
import EngagementTab from './admin/EngagementTab';
import AccessTab from './admin/AccessTab';
import ChallengeTab from './admin/ChallengeTab';
import FredAdminSection from './FredAdminSection';
import ChristmasTab from './admin/ChristmasTab';
import CoinsTab from './admin/CoinsTab';
import InstagramTab from './admin/InstagramTab';
import { instaApi } from '../services/instaApi';

// ════════════════════════════════════════════════════════════════
// PAINEL ADMINISTRATIVO
// ────────────────────────────────────────────────────────────────
// Este arquivo é só a "casca": carrega os dados UMA vez, guarda o
// período escolhido e decide qual aba mostrar. As contas ficam em
// services/analytics.ts e cada aba tem o próprio arquivo em
// components/admin/ — assim nenhum arquivo vira um monstro de 700
// linhas de novo, e mexer numa aba não arrisca quebrar as outras.
//
// CUSTO: abrir o painel lê os alunos + 180 dias de acessos e de
// histórico (180 e não 90 porque o período de 90 dias compara com os
// 90 anteriores). Trocar de aba ou de período NÃO lê nada de novo:
// tudo é recalculado na memória. Só o botão Atualizar relê o banco.
// ════════════════════════════════════════════════════════════════

interface AdminPanelProps { onBack: () => void }

type Tab = 'overview' | 'students' | 'engagement' | 'access' | 'instagram' | 'coins' | 'denuncias' | 'christmas' | 'challenge' | 'fred';
const LOAD_DAYS = 180;
const isStudent = (u: UserSession) => !u.isAdmin && u.username.toLowerCase() !== 'admin';

const AdminPanel: React.FC<AdminPanelProps> = ({ onBack }) => {
  const [users, setUsers] = useState<UserSession[]>([]);
  const [plans, setPlans] = useState<Record<string, StudyPlan>>({});
  const [sessions, setSessions] = useState<ASession[]>([]);
  const [history, setHistory] = useState<AHistory[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadedAt, setLoadedAt] = useState<number | null>(null);
  const [warning, setWarning] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('overview');
  const [period, setPeriod] = useState<PeriodKey>('30d');
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [pendingCount, setPendingCount] = useState(0);
  // Prints do card do Instagram esperando aprovação (selo na aba).
  const [instaPendentes, setInstaPendentes] = useState(0);
  const [denunciasAbertas, setDenunciasAbertas] = useState(0);
  useEffect(() => { convivioApi.denuncias('aberta').then(r => setDenunciasAbertas(r.denuncias.length)).catch(() => {}); }, []);
  useEffect(() => { instaApi.adminLista('pending').then(r => setInstaPendentes(r.posts.length)).catch(() => {}); }, []);

  const load = useCallback(async (silent = false) => {
    silent ? setRefreshing(true) : setLoading(true);
    const since = Date.now() - LOAD_DAYS * 24 * 60 * 60 * 1000;
    const problems: string[] = [];
    // Cada leitura falha sozinha: se as regras do Firestore ainda não
    // liberaram `sessions`, o resto do painel continua funcionando.
    const safe = async <T,>(p: Promise<T>, fallback: T, what: string): Promise<T> => {
      try { return await p; } catch (e) { console.error(what, e); problems.push(what); return fallback; }
    };
    const [u, p, s, h] = await Promise.all([
      safe(api.admin_getAllUsers(), [] as UserSession[], 'alunos'),
      safe(api.admin_getAllPlans(), {} as Record<string, StudyPlan>, 'planos'),
      safe(api.admin_getSessionsSince(since), [] as any[], 'acessos'),
      safe(api.admin_getHistorySince(since), [] as any[], 'histórico'),
    ]);
    setUsers(u.filter(isStudent)); setPlans(p); setSessions(s as ASession[]); setHistory(h as AHistory[]);
    setWarning(problems.length ? `Não consegui ler: ${problems.join(', ')}. Se for "acessos", falta publicar as novas regras do Firestore.` : null);
    setLoadedAt(Date.now());
    setLoading(false); setRefreshing(false);
  }, []);

  useEffect(() => { load(); }, [load]);
  useEffect(() => api.subscribePendingAccess(list => setPendingCount(list.length)), []);

  // Só entram nas estatísticas os acessos/exercícios de ALUNOS (o
  // histórico de testes da conta admin ficaria distorcendo as médias).
  const studentIds = useMemo(() => new Set(users.map(u => u.userId)), [users]);
  const sSessions = useMemo(() => sessions.filter(s => studentIds.has(s.userId)), [sessions, studentIds]);
  const sHistory = useMemo(() => history.filter(h => studentIds.has(h.userId)), [history, studentIds]);

  const rows = useMemo(() => buildStudentRows(users as unknown as AUser[], sSessions, sHistory), [users, sSessions, sHistory]);
  const overview = useMemo(() => buildOverview(sSessions, sHistory, users.length, periodRange(period)), [sSessions, sHistory, users.length, period]);
  const engagement = useMemo(() => buildEngagement(users as unknown as AUser[], rows, sSessions, sHistory), [users, rows, sSessions, sHistory]);

  const selectedUser = selectedId ? users.find(u => u.userId === selectedId) || null : null;
  const openStudent = (userId: string) => { setSelectedId(userId); setTab('students'); window.scrollTo({ top: 0 }); };

  const tabs: { key: Tab; label: string; icon: React.ReactNode; badge?: number }[] = [
    { key: 'overview', label: 'Visão geral', icon: <BarChart2 className="w-4 h-4" /> },
    { key: 'students', label: 'Alunos', icon: <Users className="w-4 h-4" /> },
    { key: 'engagement', label: 'Engajamento', icon: <HeartPulse className="w-4 h-4" /> },
    { key: 'access', label: 'Acessos', icon: <KeyRound className="w-4 h-4" />, badge: pendingCount },
    { key: 'instagram', label: 'Instagram', icon: <Instagram className="w-4 h-4" />, badge: instaPendentes },
    { key: 'coins', label: 'Moedas e prêmios', icon: <Coins className="w-4 h-4" /> },
    { key: 'denuncias', label: 'Denúncias', icon: <AlertTriangle className="w-4 h-4" />, badge: denunciasAbertas },
    { key: 'christmas', label: 'Christmas', icon: <Gift className="w-4 h-4" /> },
    { key: 'challenge', label: 'Desafio (Páscoa)', icon: <Trophy className="w-4 h-4" /> },
    { key: 'fred', label: 'Fred explica', icon: <GraduationCap className="w-4 h-4" /> },
  ];

  return (
    <div className="v2 v2-admin" style={{ minHeight: '100vh', padding: '22px 20px 120px', color: 'var(--texto)' }}>
      <div className="max-w-7xl mx-auto space-y-6">

        {/* Topo: voltar, título, atualizar e busca */}
        <div className="v2-admin__topo">
          <Topo
            titulo="Painel da escola"
            sub={<>{users.length} alunos · dados de {fmtAgo(loadedAt)} · <button type="button" onClick={() => load(true)} disabled={refreshing} className="v2-link" style={{ fontSize: 14, display: 'inline-flex', alignItems: 'center', gap: 4 }}><RefreshCw size={13} className={refreshing ? 'animate-spin' : ''} /> atualizar</button></>}
            onVoltar={onBack}
            rotuloVoltar="Voltar ao app"
            className="v2-admin__titulo"
          />
          <div className="v2-busca" style={{ flex: '1 1 280px', maxWidth: 420, marginLeft: 'auto' }}>
            <Search size={18} aria-hidden="true" />
            <input type="search" className="v2-campo" placeholder="Buscar aluno por nome, e-mail ou @" value={search} aria-label="Buscar aluno"
              onChange={(e) => { setSearch(e.target.value); if (e.target.value) { setTab('students'); setSelectedId(null); } }} />
          </div>
        </div>

        {/* Abas + período */}
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          <div className="v2-admin__abas" role="tablist" aria-label="Seções do painel">
            {tabs.map(t => (
              <button key={t.key} type="button" role="tab" aria-selected={tab === t.key} className="v2-admin__aba" onClick={() => { setTab(t.key); setSelectedId(null); }}>
                {t.icon} {t.label}
                {!!t.badge && <span className="v2-admin__selo">{t.badge}</span>}
              </button>
            ))}
          </div>
          {tab === 'overview' && (
            <div className="v2-seg" role="radiogroup" aria-label="Período" style={{ alignSelf: 'flex-start' }}>
              {(Object.keys(PERIOD_LABEL) as PeriodKey[]).map(p => (
                <button key={p} type="button" role="radio" aria-checked={period === p} className="v2-seg__item" onClick={() => setPeriod(p)} style={{ height: 34, padding: '0 14px', fontSize: 14 }}>
                  {PERIOD_LABEL[p]}
                </button>
              ))}
            </div>
          )}
        </div>

        {warning && (
          <div className="flex items-start gap-3 bg-yellow-400/10 border border-yellow-400/30 rounded-2xl p-4">
            <AlertTriangle className="w-5 h-5 text-yellow-300 shrink-0 mt-0.5" />
            <p className="text-xs text-yellow-100 leading-relaxed">{warning}</p>
          </div>
        )}

        {loading ? (
          <div className="v2-carregando" role="status" style={{ flexDirection: 'column', alignItems: 'center', gap: 14, padding: '100px 0' }}><span className="v2-girando" style={{ width: 34, height: 34 }} /><p className="v2-suave" style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>Carregando os dados dos alunos</p></div>
        ) : tab === 'overview' ? (
          <OverviewTab data={overview} period={period} totalStudents={users.length} />
        ) : tab === 'students' ? (
          selectedUser
            ? <StudentDetail key={selectedUser.userId} user={selectedUser} row={rows.find(r => r.userId === selectedUser.userId)} onBack={() => setSelectedId(null)} onChanged={() => load(true)} />
            : <StudentsTab rows={rows} users={users} search={search} onSelect={openStudent} />
        ) : tab === 'engagement' ? (
          <EngagementTab data={engagement} rows={rows} onSelect={openStudent} />
        ) : tab === 'access' ? (
          <AccessTab users={users} onChanged={() => load(true)} onSelect={openStudent} />
        ) : tab === 'instagram' ? (
          <InstagramTab onPendentes={setInstaPendentes} />
        ) : tab === 'coins' ? (
          <CoinsTab />
        ) : tab === 'denuncias' ? (
          <DenunciasTab onAbrirAluno={openStudent} onAbertas={setDenunciasAbertas} />
        ) : tab === 'christmas' ? (
          <ChristmasTab />
        ) : tab === 'challenge' ? (
          <ChallengeTab users={users} plans={plans} onSelect={openStudent} />
        ) : (
          <FredAdminSection />
        )}
      </div>

      <style>{`
        .custom-scrollbar::-webkit-scrollbar { width: 4px; height: 4px; }
        .custom-scrollbar::-webkit-scrollbar-track { background: rgba(255, 255, 255, 0.05); }
        .custom-scrollbar::-webkit-scrollbar-thumb { background: #333333; border-radius: 10px; }
        .custom-scrollbar::-webkit-scrollbar-thumb:hover { background: #f7931e; }
      `}</style>
    </div>
  );
};

export default AdminPanel;
