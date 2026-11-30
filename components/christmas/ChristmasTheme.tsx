// ============================================================
// Christmas Challenge — peças visuais compartilhadas
// (neve, corações, fundo festivo). Cores: vermelho-cereja, verde
// pinheiro e dourado, com o laranja da Freedom como cor de ação —
// para o desafio ter cara de Natal sem deixar de ser Freedom.
// ============================================================
import React from 'react';

export const XC = {
  red: '#d62839',
  redDark: '#8f1424',
  green: '#1f7a4d',
  greenDark: '#0f3d2a',
  gold: '#f5c542',
  orange: '#f7931e',
  night: '#101826',
};

// Animações usadas só pelo desafio (inline para não mexer no CSS
// global do app).
export const ChristmasStyles: React.FC = () => (
  <style>{`
    @keyframes xmas-snow { 0% { transform: translateY(-10%) translateX(0); } 100% { transform: translateY(110vh) translateX(30px); } }
    @keyframes xmas-twinkle { 0%,100% { opacity: .35; } 50% { opacity: 1; } }
    @keyframes xmas-float { 0%,100% { transform: translateY(0); } 50% { transform: translateY(-6px); } }
    @keyframes xmas-beat { 0%,100% { transform: scale(1); } 50% { transform: scale(1.12); } }
    .xmas-snowflake { position: absolute; top: -20px; color: white; pointer-events: none; animation-name: xmas-snow; animation-timing-function: linear; animation-iteration-count: infinite; }
    .xmas-twinkle { animation: xmas-twinkle 2.4s ease-in-out infinite; }
    .xmas-float { animation: xmas-float 3s ease-in-out infinite; }
    .xmas-beat { animation: xmas-beat 1.6s ease-in-out infinite; }
  `}</style>
);

// Flocos de neve decorativos (posições fixas, sem aleatoriedade a
// cada render para não "pular" na tela).
const FLAKES = Array.from({ length: 22 }, (_, i) => ({
  left: (i * 37) % 100, size: 8 + ((i * 7) % 12), dur: 9 + ((i * 5) % 9), delay: -((i * 3.7) % 12), op: 0.25 + ((i * 13) % 50) / 100,
}));
export const Snow: React.FC<{ count?: number }> = ({ count = 22 }) => (
  <div className="absolute inset-0 overflow-hidden pointer-events-none" aria-hidden>
    {FLAKES.slice(0, count).map((f, i) => (
      <span key={i} className="xmas-snowflake" style={{ left: `${f.left}%`, fontSize: f.size, opacity: f.op, animationDuration: `${f.dur}s`, animationDelay: `${f.delay}s` }}>❄</span>
    ))}
  </div>
);

export const Hearts: React.FC<{ hearts: number; max: number; size?: string; eliminated?: boolean }> = ({ hearts, max, size = 'text-2xl', eliminated }) => (
  <div className={`flex items-center gap-1 ${size}`} title={`${hearts} de ${max} corações`}>
    {Array.from({ length: max }, (_, i) => (
      <span key={i} className={i < hearts ? 'xmas-beat inline-block' : 'inline-block grayscale opacity-40'}>{i < hearts ? '❤️' : '🤍'}</span>
    ))}
    {eliminated && <span className="ml-1">💔</span>}
  </div>
);

// Frase do card do dia (uma por dia do desafio).
export const DAILY_PHRASES = [
  'Day one. Let’s go!', 'Small steps, big progress.', 'Consistency is my superpower.', 'I showed up again today.',
  'Practice makes progress.', 'One more day, one more win.', 'Learning never takes a holiday.', 'A full week of English!',
  'My brain is getting fluent.', 'Ten days. No excuses.', 'Habits beat motivation.', 'Twelve days strong!',
  'Every word counts.', 'Two weeks of focus!', 'Still here. Still learning.', 'Unstoppable mode: ON.',
  'Fluency loading…', 'Discipline looks good on me.', 'Almost there — no stopping now.', 'Twenty days of English!',
  'The finish line is calling.', 'Two more to go!', 'Christmas Eve’s eve and still practicing.', 'Challenge completed. Merry Christmas! 🎄',
];
