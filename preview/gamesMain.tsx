import React, { useState } from 'react';
import ReactDOM from 'react-dom/client';
import GamesScreen from '../components/GamesScreen';
import { ToastHost } from '../components/Toast';
import '../v2/theme.css';
// Preview da aba Games (ver preview/README.md). ?as=prof entra como professor.
const uid = new URLSearchParams(location.search).get('as') || 'me';
const Preview = () => {
  const [user, setUser] = useState<any>({ userId: uid, username: uid === 'prof' ? '@prof' : '@matheus', userName: 'Matheus', fullName: 'Matheus', gamification: { xp: 2400, frBalance: 12.5 } });
  return (
    <div className="min-h-screen text-white" style={{ backgroundColor: '#1B1714' }}>
      <ToastHost />
      <GamesScreen user={user} onHome={() => {}} onUserUpdate={setUser} />
    </div>
  );
};
ReactDOM.createRoot(document.getElementById('root')!).render(<Preview />);
