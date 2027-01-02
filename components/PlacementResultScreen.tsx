import React, { useEffect } from 'react';
import { PlacementSkill, Level, PLACEMENT_LEVEL_ORDER } from '../types';
import { HABILIDADE_NIVEL } from '../v2/habilidades';
import { sons } from '../services/sons';

// ════════════════════════════════════════════════════════════════
// NIVELAMENTO — resultado de uma habilidade (visual da v2)
// O Fred comemora, o nível aparece grande e a escada A1→C1 mostra
// onde a pessoa está. A gravação do resultado acontece antes, no App.
// ════════════════════════════════════════════════════════════════

interface PlacementResultScreenProps {
  skill: PlacementSkill;
  level: Level;
  score: number;
  onBackToHub: () => void;
}

// O que cada nível CEFR significa, em português simples.
const LEVEL_DESCRIPTION: Record<Level, string> = {
  [Level.A1]: 'Iniciante. Você entende e usa expressões do dia a dia e frases simples.',
  [Level.A2]: 'Básico. Você se comunica em tarefas simples e rotineiras sobre assuntos conhecidos.',
  [Level.B1]: 'Intermediário. Você se vira na maioria das situações de viagem e dá opinião sobre assuntos conhecidos.',
  [Level.B2]: 'Intermediário avançado. Você conversa com fluência e discute assuntos complexos com clareza.',
  [Level.C1]: 'Avançado. Você se expressa de forma espontânea e flexível, com estruturas complexas.',
};

const PlacementResultScreen: React.FC<PlacementResultScreenProps> = ({ skill, level, score, onBackToHub }) => {
  const meta = HABILIDADE_NIVEL[skill];
  const idx = PLACEMENT_LEVEL_ORDER.indexOf(level);
  const alto = idx >= 2;

  useEffect(() => { sons.fim(alto ? 100 : 80); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="v2 v2-ex">
      <div className="v2-nivel-res">
        <img src={alto ? '/fred/fred-aplaudindo.webp' : '/fred/fred-joinha.webp'} alt="" className="v2-nivel-res__fred" />
        <p className="v2-nivel-res__rotulo">Seu nível em {meta.nome.toLowerCase()}</p>
        <h1 className="v2-nivel-res__nivel">{level}</h1>
        <p className="v2-nivel-res__desc">{LEVEL_DESCRIPTION[level]}</p>

        <ol className="v2-nivel-res__escada" aria-label={`Nível ${level} na escala de A1 a C1`}>
          {PLACEMENT_LEVEL_ORDER.map((l, i) => <li key={l} className={i < idx ? 'v2-feito' : i === idx ? 'v2-aqui' : ''}>{l}</li>)}
        </ol>

        {skill !== PlacementSkill.Writing && (
          <p className="v2-suave" style={{ margin: '18px 0 0', fontSize: 14, fontWeight: 600 }}>
            Você acertou {score}% no último nível da prova.
          </p>
        )}
        {skill === PlacementSkill.Writing && (
          <p className="v2-suave" style={{ margin: '18px 0 0', fontSize: 14, fontWeight: 600 }}>Nota da redação: {score} de 100.</p>
        )}

        <div className="v2-nivel-res__acoes">
          <button type="button" className="v2-botao v2-botao--principal v2-botao--largo" onClick={onBackToHub}>Ver as outras habilidades</button>
        </div>
      </div>
    </div>
  );
};

export default PlacementResultScreen;
