import React from 'react';
import { Home, BookOpen, Map, Gamepad2, User } from 'lucide-react';
import { UserSession } from '../types';
import { V2Tab } from './TabBar';

// ════════════════════════════════════════════════════════════════
// Menu lateral da v2 no computador (telas para PC de 28/12).
// As mesmas 5 abas da barra de baixo do celular, o selo de duelos em
// Games e o cartão do aluno embaixo (abre o Perfil).
// Só aparece a partir de 1024 px de largura; abaixo disso a barra de
// abas assume (as duas ficam no HTML e o CSS escolhe qual mostrar).
// ════════════════════════════════════════════════════════════════

interface SideNavProps {
  active: V2Tab;
  onSelect: (tab: V2Tab) => void;
  gamesBadge?: number;
  user: UserSession;
}

const TABS: { id: V2Tab; label: string; Icon: React.ComponentType<{ size?: number; strokeWidth?: number }> }[] = [
  { id: 'inicio', label: 'Início', Icon: Home },
  { id: 'praticar', label: 'Praticar', Icon: BookOpen },
  { id: 'jornada', label: 'Jornada', Icon: Map },
  { id: 'games', label: 'Games', Icon: Gamepad2 },
  { id: 'perfil', label: 'Perfil', Icon: User },
];

const SideNav: React.FC<SideNavProps> = ({ active, onSelect, gamesBadge = 0, user }) => {
  const nome = (user.fullName || user.userName || user.username || '').trim() || user.username;
  return (
    <nav className="v2 v2-lateral" aria-label="Navegação principal">
      <img src="/v2/logo-freedom.webp" alt="Freedom, Take your time" className="v2-lateral__logo" />
      {TABS.map(({ id, label, Icon }) => (
        <button key={id} type="button" className="v2-lateral__item" aria-current={active === id ? 'page' : undefined} onClick={() => onSelect(id)}>
          <Icon size={24} strokeWidth={active === id ? 2.4 : 2} />
          {label}
          {id === 'games' && gamesBadge > 0 && (
            <span className="v2-lateral__selo" aria-label={`${gamesBadge} duelos esperando você`}>{gamesBadge}</span>
          )}
        </button>
      ))}
      <button type="button" className="v2-lateral__aluno" onClick={() => onSelect('perfil')} aria-label={`Seu perfil: ${nome}`}>
        <span aria-hidden="true" className="v2-lateral__foto">
          {user.profilePhoto ? <img src={user.profilePhoto} alt="" /> : nome.charAt(0).toUpperCase()}
        </span>
        <span style={{ flex: 1, minWidth: 0 }}>
          <span style={{ display: 'block', fontSize: 15, fontWeight: 800, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{nome}</span>
          <span className="v2-suave" style={{ display: 'block', fontSize: 13, fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            @{(user.username || '').replace(/^@+/, '')}
          </span>
        </span>
      </button>
    </nav>
  );
};

export default SideNav;
