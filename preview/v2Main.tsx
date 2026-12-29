// Prévia local das telas da v2 (sem Firebase): node_modules/.bin/vite --config vite.preview.config.ts → /v2.html
import React, { useState } from 'react';
import ReactDOM from 'react-dom/client';
import '../v2/theme.css';
import HomeScreen from '../v2/HomeScreen';
import TabBar, { V2Tab } from '../v2/TabBar';
import SideNav from '../v2/SideNav';
document.body.classList.add('v2-com-abas');

const hoje = new Date().toISOString().slice(0, 10);
const user: any = {
  userId: 'u1', username: 'ana.souza', userName: 'Ana', fullName: 'Ana Souza', guide: 'Fred',
  gamification: { xp: 2340, frBalance: 74.3, streak: 12, dailyActivitiesCount: new URLSearchParams(location.search).get('meta') ? 1 : 0, lastActivityDate: hoje, placementResults: {}, isPro: false },
};

const Preview = () => {
  const [tab, setTab] = useState<V2Tab>('inicio');
  return (
    <div style={{ minHeight: '100vh', background: '#1B1714', fontFamily: "'Figtree', system-ui, sans-serif" }}>
      <HomeScreen user={user} isGuest={false} duelBadge={2}
        onStartJourney={async () => { alert('iria para o exercício'); return false; }}
        onOpenJourney={() => setTab('jornada')} onOpenPractice={() => setTab('praticar')}
        onOpenFredExplains={() => {}} onOpenGames={() => setTab('games')} />
      <TabBar active={tab} onSelect={setTab} gamesBadge={2} />
      <SideNav active={tab} onSelect={setTab} gamesBadge={2} user={user} />
    </div>
  );
};
ReactDOM.createRoot(document.getElementById('root')!).render(<Preview />);
