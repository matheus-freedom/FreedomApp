import React from 'react';
import { Home, BookOpen, Map, Gamepad2, User } from 'lucide-react';

// ════════════════════════════════════════════════════════════════
// Barra de abas da v2 (aprovada em 17/12): Início · Praticar ·
// Jornada · Games · Perfil. Fica fixa embaixo nas telas principais.
// A aba ativa fica em laranja; o selo vermelho em Games mostra
// quantos duelos estão esperando a vez do aluno.
// ════════════════════════════════════════════════════════════════

export type V2Tab = 'inicio' | 'praticar' | 'jornada' | 'games' | 'perfil';

interface TabBarProps {
  active: V2Tab;
  onSelect: (tab: V2Tab) => void;
  gamesBadge?: number;
  hideGames?: boolean;
}

const TABS: { id: V2Tab; label: string; Icon: React.ComponentType<{ size?: number; strokeWidth?: number }> }[] = [
  { id: 'inicio', label: 'Início', Icon: Home },
  { id: 'praticar', label: 'Praticar', Icon: BookOpen },
  { id: 'jornada', label: 'Jornada', Icon: Map },
  { id: 'games', label: 'Games', Icon: Gamepad2 },
  { id: 'perfil', label: 'Perfil', Icon: User },
];

const TabBar: React.FC<TabBarProps> = ({ active, onSelect, gamesBadge = 0, hideGames = false }) => (
  <nav className="v2 v2-abas" aria-label="Navegação principal">
    <div className="v2-abas__lista">
      {TABS.filter(t => !(hideGames && t.id === 'games')).map(({ id, label, Icon }) => (
        <button
          key={id}
          type="button"
          className="v2-abas__item"
          aria-current={active === id ? 'page' : undefined}
          onClick={() => onSelect(id)}
        >
          <Icon size={24} strokeWidth={active === id ? 2.4 : 2} />
          {label}
          {id === 'games' && gamesBadge > 0 && (
            <span className="v2-abas__selo" aria-label={`${gamesBadge} duelos esperando você`}>{gamesBadge}</span>
          )}
        </button>
      ))}
    </div>
  </nav>
);

export default TabBar;
