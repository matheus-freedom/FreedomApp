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
import QuizScreen from '../components/QuizScreen';
import GapFillScreen from '../components/GapFillScreen';
import WritingScreen from '../components/WritingScreen';
import ResultsScreen from '../components/ResultsScreen';
import { Theme, Level } from '../types';
document.body.classList.add('v2-com-abas');

const hoje = new Date().toISOString().slice(0, 10);
const user: any = {
  userId: 'u1', username: 'ana.souza', userName: 'Ana', fullName: 'Ana Souza', guide: 'Fred',
  gamification: { xp: 2340, monthlyXp: 2340, lastMonthKey: new Date().toISOString().slice(0, 7), frBalance: 74.3, streak: 12, dailyActivitiesCount: new URLSearchParams(location.search).get('meta') ? 1 : 0, lastActivityDate: hoje, placementResults: {}, isPro: false },
};


const QUIZ_MOCK: any = {
  readingText: "Working from home\n\nLast year, Marina started working from home three days a week. At first, she loved it: no traffic, no crowded buses and more time with her dog, Pipoca.\n\nAfter a few months, though, she noticed something strange. Some days, the only person she talked to was the delivery guy. Now she spends her Wednesdays at a coworking space near her apartment, where she has met two designers and a writer.",
  listeningScript: "Tom: Are you going to watch the match on Saturday?",
  voiceConfig: { gender: 'Female', accent: 'British' },
  questions: [
    { question: 'Why does Marina go to a coworking space now?', questionPT: 'Por que a Marina vai a um coworking agora?', options: ['She missed talking to people.', 'Her apartment is too noisy.', 'Her boss asked her to go.', 'The buses are faster on Wednesdays.'], correctAnswerIndex: 0, explanation: 'O texto diz que, em alguns dias, a única pessoa com quem ela falava era o entregador. Ela sentia falta de conversar com gente.' },
    { question: 'I ____ to London three times.', questionPT: 'Eu fui a Londres três vezes.', options: ['have been', 'went', 'was going', 'have gone'], correctAnswerIndex: 0, explanation: '"Three times" sem dizer quando pede present perfect.' },
  ],
};
const Preview = () => {
  const telaQ = new URLSearchParams(location.search).get('tela');
  if (telaQ === 'resultado') return <div className="container mx-auto px-4"><ResultsScreen score={6} totalQuestions={10} onRetry={() => {}} onHome={() => {}} xpGained={60} frGained={1} onReviewWithFred={() => {}} reviewTopic="Present Perfect" onPracticeMore={() => {}} /></div>;
  if (telaQ === 'resultado2') return <div className="container mx-auto px-4"><ResultsScreen score={5} totalQuestions={5} onRetry={() => {}} onHome={() => {}} xpGained={90} frGained={1} journeyLabel="Season 1 · Step 2" journeyNext={{ type: 'step', season: 0, nodeIndex: 2, kind: 'grammar', label: 'Step 3' } as any} onJourneyNext={async () => true} /></div>;
  if (telaQ === 'lacuna') return <div className="container mx-auto px-4"><GapFillScreen content={{ questions: [], gapItems: [{ id: 1, sentence: 'My brother ____ in a hospital.', answer: 'works', alternatives: [], hintPT: 'Presente simples, 3ª pessoa: o verbo ganha -s.', translationPT: 'Meu irmão trabalha num hospital.' }, { id: 2, sentence: 'She ____ a teacher.', answer: 'is', alternatives: ["'s"] }] } as any} level={Level.A1} theme={Theme.Writing} topic="Jornada A1" onFinish={() => alert('fim')} onHome={() => {}} /></div>;
  if (telaQ === 'escrita') return <div className="container mx-auto px-4"><WritingScreen content={{ questions: [], writingPrompt: 'Write an email to a friend inviting them to your birthday party. Say when and where it is, and what you are going to do.', writingPromptPT: 'Escreva um e-mail convidando um amigo.' } as any} level={Level.B1} theme={Theme.Writing} topic="Convites" onHome={() => {}} onFinish={() => {}} initialText={'Hi Julia!\n\nI am having a party for my birthday next Saturday.'} /></div>;
  if (telaQ === 'quiz' || telaQ === 'listening' || telaQ === 'gramatica') return <div className="container mx-auto px-4"><QuizScreen content={QUIZ_MOCK} onFinish={() => alert('fim')} onHome={() => alert('sair')} level={Level.B1} theme={telaQ === 'quiz' ? Theme.Reading : telaQ === 'listening' ? Theme.Listening : Theme.Grammar} topic="Work" guide={'Fred' as any} userName="Ana" /></div>;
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
