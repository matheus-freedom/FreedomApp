// Preview do Christmas Challenge: a API do desafio é trocada por uma
// versão em memória (status montado com as regras de verdade do
// servidor, lib/christmas-core.js). ?view= escolhe a tela.
import React from 'react';
import ReactDOM from 'react-dom/client';
import { ToastHost } from '../components/Toast';
import ChristmasScreen from '../components/christmas/ChristmasScreen';
import ChristmasShareScreen from '../components/christmas/ChristmasShareScreen';
import ChristmasStoriesBanner from '../components/christmas/ChristmasStoriesBanner';
import SelectionScreen from '../components/SelectionScreen';
import LoginScreen from '../components/LoginScreen';
import ResultsScreen from '../components/ResultsScreen';
import ChristmasTab from '../components/admin/ChristmasTab';
import { christmasApi } from '../services/christmasApi';
import FIX from './christmas-fixtures.json';

const q = new URLSearchParams(location.search);
const view = q.get('view') || 'dash';
const DAY = 86400000;
const fx: any = (FIX as any)[view === 'intro' || view === 'pre' ? 'pre' : view === 'late' ? 'late' : 'dash'];
const now = fx.now;
const status = fx.status;
const joined = view !== 'intro';
const user: any = { userId: 'me', username: '@matheus', userName: 'Matheus', fullName: 'Matheus Freedom', guide: 'Fred', accessType: view === 'guest' ? 'challenge_only' : 'full', gamification: { xp: 2400, frBalance: 12.5, dailyXpEarned: 120, streak: 4, dailyActivitiesCount: 2, lastActivityDate: '2026-12-07', placementResults: {} } };

Object.assign(christmasApi, {
  status: async () => ({ now, joined, settings: joined ? { level: 'B1', theme: 'travel' } : null, status, isAdmin: view === 'dash', stories: [
    { id: 's1', status: 'approved', at: now - 3 * DAY, decidedAt: now - 2 * DAY, reason: '' },
    { id: 's2', status: 'pending', at: now - 3600000, decidedAt: null, reason: '' },
    { id: 's3', status: 'rejected', at: now - 5 * DAY, decidedAt: now - 4 * DAY, reason: 'O story não marca o @instafreedom_' },
  ] }),
  join: async () => ({ ok: true }),
  settings: async () => ({ ok: true }),
  adminPending: async () => ({ pending: 3 }),
  adminStories: async () => ({ stories: [
    { id: 'a', uid: 'x', name: 'Larissa Souza', username: '@lari', isGuest: true, status: 'pending', at: now - 7200000, decidedAt: null, reason: '' },
    { id: 'b', uid: 'y', name: 'Pedro Lima', username: '@pedro', isGuest: false, status: 'pending', at: now - 3600000, decidedAt: null, reason: '' },
  ] }),
  adminStoryImage: async () => ({ id: 'a', image: 'data:image/svg+xml;base64,' + btoa('<svg xmlns="http://www.w3.org/2000/svg" width="270" height="480"><rect width="270" height="480" fill="#8f1424"/><text x="20" y="240" fill="white" font-size="20">@instafreedom_</text></svg>') }),
  adminOverview: async () => ({ now, today: 7, perDayTotal: 60, bankPerDay: { 1: 60, 2: 60, 3: 60, 4: 21, 5: 18, 6: 18, 7: 15, 8: 6 }, participants: [
    { uid: 'a', name: 'Larissa Souza', username: '@lari', email: 'lari@x.com', isGuest: true, level: 'A2', theme: 'general', joinedAt: now - 6 * DAY, daysDone: 6, hearts: 2, misses: 0, eliminated: false, storiesApproved: 3, storiesPending: 1, entries: 4, todayDone: 1 },
    { uid: 'b', name: 'Pedro Lima', username: '@pedro', email: 'pedro@x.com', isGuest: false, level: 'B2', theme: 'work', joinedAt: now - 6 * DAY, daysDone: 5, hearts: 1, misses: 1, eliminated: false, storiesApproved: 0, storiesPending: 0, entries: 1, todayDone: 3 },
    { uid: 'c', name: 'Bruna Alves', username: '@bru', email: 'bru@x.com', isGuest: true, level: 'A1', theme: 'kids', joinedAt: now - 2 * DAY, daysDone: 1, hearts: 0, misses: 9, eliminated: true, storiesApproved: 0, storiesPending: 0, entries: 0, todayDone: 0 },
  ] }),
});

const noop = () => {};
const Main = () => {
  if (view === 'share') return <ChristmasShareScreen user={user} day={6} onBack={noop} onOpenStories={noop} />;
  if (view === 'login') return <main className="container mx-auto px-4"><LoginScreen onLogin={noop as any} /></main>;
  if (view === 'results') return <main className="container mx-auto px-4"><ResultsScreen score={7} totalQuestions={8} onRetry={noop} onHome={noop} xpGained={88} frGained={0.88} journeyLabel="🎄 Christmas Challenge · Dia 7 · Leitura" christmas={{ dayCompleted: true, dayDone: 3, preview: false, onShare: noop }} /></main>;
  if (view === 'admin') return <div className="p-6 max-w-7xl mx-auto"><ChristmasTab /></div>;
  if (view === 'home' || view === 'guest') return (
    <>{view === 'home' && <ChristmasStoriesBanner />}
      <main className="container mx-auto px-4"><SelectionScreen user={user} onStart={async () => true} onOpenStudyPlan={noop} onStartPlacement={noop} onOpenActivities={noop} onOpenProfile={noop} onOpenChallenges={noop} onOpenChat={noop} onOpenRankingHistory={noop} onOpenJourney={noop} onOpenFredExplains={noop} onOpenChristmas={noop} isGuest={view === 'guest'} isLoading={false} hasActivePlan={false} onUserUpdate={noop} /></main></>
  );
  return <main className="container mx-auto px-4"><ChristmasScreen user={user} onHome={noop} onStartExercise={async () => false} onOpenShare={noop} initialTab={view === 'stories' ? 'stories' : 'challenge'} /></main>;
};
// Avisos de novidade já "vistos" no preview.
['journey_notice_v1_me', 'fred_notice_v1_me', 'welcome_xmas_seen_me'].forEach(k => q.get('fresh') ? null : localStorage.setItem(k, '1'));
ReactDOM.createRoot(document.getElementById('root')!).render(<><ToastHost /><Main /></>);
