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
import FredReacao from '../v2/FredReacao';
import FredExplainsScreen from '../components/FredExplainsScreen';
import SairExercicio from '../v2/SairExercicio';
import FredLessonScreen from '../components/FredLessonScreen';
import { FRED_CATALOG } from '../fredExplains';
import { FredPose } from '../v2/fredReage';
import { Theme, Level } from '../types';
import CoinsTab from '../components/admin/CoinsTab';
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
  if (telaQ === 'admin-moedas') return <div style={{ background: '#222222', minHeight: '100vh', padding: 16 }}><CoinsTab /></div>;
  if (telaQ === 'sair') return <div className="container mx-auto px-4"><QuizScreen content={QUIZ_MOCK} onFinish={() => {}} onHome={() => {}} level={Level.B1} theme={Theme.Grammar} topic="Work" userName="Ana" /><SairExercicio detalhe="Você está na pergunta 4 de 10. O progresso fica salvo até amanhã." onFicar={() => alert('ficar')} onSair={() => alert('sair')} /></div>;
  if (telaQ === 'retomar') return <><HomeScreen user={user} isGuest={false} duelBadge={0} onStartJourney={async () => false} onOpenJourney={() => {}} onOpenPractice={() => {}} onOpenFredExplains={() => {}} onOpenGames={() => {}} retomada={{ titulo: 'Gramática, nível B1', detalhe: 'Pergunta 4 de 10' }} onRetomar={() => alert('retomar')} /></>;
  if (telaQ === 'explica') return <div className="container mx-auto px-4"><FredExplainsScreen user={user} onHome={() => alert('voltar')} onOpenLesson={(e) => alert('abrir ' + e.topic)} initialLevel={'A1' as any} /></div>;
  if (telaQ === 'aula' || telaQ === 'aula-trilha') {
    const entry = FRED_CATALOG.find(c => c.id === 'A1_verbo-to-be-presente') || FRED_CATALOG[0];
    return <div className="container mx-auto px-4"><FredLessonScreen user={user} entry={entry} onBack={() => alert('voltar')} onOpenLesson={(e) => alert('abrir ' + e.topic)} onUserUpdate={() => {}} onPractice={() => alert('praticar')}
      journeyOrigin={telaQ === 'aula-trilha' ? { journeyId: 'freedom', season: 0, nodeIndex: 0, nextKind: 'grammar', nextLabel: 'Gramática', stepLabel: 'Step 1' } as any : null} onStartJourneyExercise={async () => { alert('exercício da trilha'); return false; }} /></div>;
  }
  // Vitrine das reações do Fred (todas as poses, nas folhas de retorno).
  if (telaQ === 'fred') {
    const casos: [FredPose, number, string, string, boolean][] = [
      ['joinha', 1, 'Isso!', '*Nice!* Começou com o pé direito.', true],
      ['feliz', 2, '3 seguidas!', '3 seguidas? *You are amazing!* 🔥', true],
      ['surpreso', 3, '5 seguidas!', '*Oh my God!* 5 seguidas!! 🤯', true],
      ['explodindo', 4, '7 seguidas!', '7 seguidas! *You\'re on fire!* 🔥🔥', true],
      ['vibrando', 4, '9 seguidas!', '*9 in a row!* Alguém para essa pessoa! 🚀', true],
      ['torcendo', 4, '9 seguidas!', '9 de 9... uma pra gabaritar! *No pressure!* 😬', true],
      ['idolo', 5, '10 de 10!', '100%?? Meu Deus, *you are unstoppable!* 👑', true],
      ['aplaudindo', 2, 'Isso!', 'Voltou com tudo! *That\'s the spirit!* 👏', true],
      ['ops', 0, 'Quase', '*Oops!* Quase, Ana. Lê a explicação e bora.', false],
      ['triste', 0, 'Quase', '*Noooo!* 6 seguidas... 😢 Tudo bem, a gente recomeça. *You got this!*', false],
      ['motivado', 0, 'Quase', 'Calma, Ana. *Step by step*, uma de cada vez.', false],
      ['forca', 0, 'Quase', 'Bora, Ana! *I believe in you!* 💪', false],
    ];
    return (
      <div className="v2" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(360px, 1fr))', gap: '90px 20px', padding: '90px 20px 40px' }}>
        {casos.map(([pose, nivel, veredito, fala, certo]) => (
          <div key={pose} className={`v2-ex__retorno--${certo ? 'certo' : 'errado'}`}>
            <div className="v2-ex__retorno-caixa" style={{ borderRadius: 24, animation: 'none' }}>
              <FredReacao reacao={{ pose, nivel, fala }} veredito={certo && nivel < 5 ? 'Isso!' : veredito} sequencia={certo ? Number(veredito.match(/^\d+/)?.[0] || 0) : 0} detalhe={!certo && <p className="v2-fredreage__certa">A certa era “has worked”</p>} />
              <div className="v2-ex__explicacao">Explicação da questão aparece aqui.</div>
              <button type="button" className="v2-botao v2-botao--principal v2-botao--largo" style={{ height: 54, fontSize: 17 }}>Continuar</button>
            </div>
          </div>
        ))}
      </div>
    );
  }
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
