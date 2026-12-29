// Prévia local das telas da v2 (sem Firebase): node_modules/.bin/vite --config vite.preview.config.ts → /v2.html
import React, { useState } from 'react';
import ReactDOM from 'react-dom/client';
import '../v2/theme.css';
import HomeScreen from '../v2/HomeScreen';
import TabBar, { V2Tab } from '../v2/TabBar';
import SideNav from '../v2/SideNav';
import PracticeScreen from '../v2/PracticeScreen';
import LoginScreen from '../components/LoginScreen';
import JourneyMap from '../v2/JourneyMap';
import ProfileHub from '../v2/ProfileHub';
document.body.classList.add('v2-com-abas');

const hoje = new Date().toISOString().slice(0, 10);
const user: any = {
  userId: 'u1', username: 'ana.souza', userName: 'Ana', fullName: 'Ana Souza', guide: 'Fred',
  gamification: { xp: 2340, monthlyXp: 2340, lastMonthKey: new Date().toISOString().slice(0, 7), frBalance: 74.3, streak: 12, dailyActivitiesCount: new URLSearchParams(location.search).get('meta') ? 1 : 0, lastActivityDate: hoje, placementResults: {}, isPro: false },
};

const Preview = () => {
  if (new URLSearchParams(location.search).get('tela') === 'login') return <LoginScreen onLogin={() => {}} />;
  const [tab, setTab] = useState<V2Tab>((new URLSearchParams(location.search).get('tab') as V2Tab) || 'inicio');
  const back = React.useRef<(() => boolean) | null>(null);
  return (
    <div style={{ minHeight: '100vh', background: '#1B1714', fontFamily: "'Figtree', system-ui, sans-serif" }}>
      {tab === 'praticar' && <PracticeScreen user={user} isAdmin={false} onStart={async () => { alert('iria gerar'); return false; }}
        onOpenFredExplains={() => {}} onStartPlacement={() => {}} onOpenAdmin={() => {}} onBuyExtra={() => alert('modal extra')} backOverride={back} />}
      {tab === 'jornada' && <JourneyMap user={user} onStartExercise={async () => { alert('iria para o exercício'); return false; }} onExplain={() => alert('Fred explica')} backOverride={back} />}
      {tab === 'perfil' && <ProfileHub user={user} isAdmin onUpdate={() => {}} onOpenActivities={() => {}} onOpenHallOfFame={() => {}} onStartPlacement={() => {}} onOpenAdmin={() => {}} onOpenMessages={() => {}} onLogout={() => alert('sair')} backOverride={back} />}
      {tab === 'inicio' && <HomeScreen user={user} isGuest={false} duelBadge={2}
        onStartJourney={async () => { alert('iria para o exercício'); return false; }}
        onOpenJourney={() => setTab('jornada')} onOpenPractice={() => setTab('praticar')}
        onOpenFredExplains={() => {}} onOpenGames={() => setTab('games')} />}
      <TabBar active={tab} onSelect={setTab} gamesBadge={2} />
      <SideNav active={tab} onSelect={setTab} gamesBadge={2} user={user} />
    </div>
  );
};
ReactDOM.createRoot(document.getElementById('root')!).render(<Preview />);
