import React, { useState } from 'react';
import { UserRound } from 'lucide-react';
import { GuideCharacter } from '../types';
import Topo from '../v2/Topo';

// ════════════════════════════════════════════════════════════════
// ESCOLHA DO GUIA (visual da v2)
// ────────────────────────────────────────────────────────────────
// Aparece só para quem entra sem guia definido. Contas novas já nascem
// com o Fred, então na prática é rara, mas não pode cair numa tela da
// v1. A Frida continua visível e apagada ("Em breve"): ainda não tem
// arte nem voz, e o aluno não pode escolhê-la.
// ════════════════════════════════════════════════════════════════

interface GuideSelectionScreenProps {
  onSelect: (guide: GuideCharacter) => void | Promise<void>;
  userName: string;
  onHome: () => void;
}

const GuideSelectionScreen: React.FC<GuideSelectionScreenProps> = ({ onSelect, userName, onHome }) => {
  const [salvando, setSalvando] = useState(false);
  const nome = (userName || '').trim().split(/\s+/)[0];

  const escolherFred = async () => {
    if (salvando) return;
    setSalvando(true);
    try { await onSelect('Fred'); } catch { setSalvando(false); }
  };

  return (
    <main className="v2 v2-tela v2-guia">
      <Topo titulo="Seu guia" onVoltar={onHome} />

      <div className="v2-guia__intro">
        <h2>{nome ? `${nome}, escolha quem vai` : 'Escolha quem vai'} acompanhar você</h2>
        <p>O guia tira suas dúvidas no chat, comenta seus exercícios e explica a gramática quando você errar.</p>
      </div>

      <div className="v2-guia__opcoes">
        <button type="button" className="v2-guia__cartao" onClick={escolherFred} disabled={salvando}>
          <span className="v2-guia__palco"><img src="/fred/fred-perfil.webp" alt="" /></span>
          <strong className="v2-guia__nome">Fred</strong>
          <span className="v2-guia__texto">Calmo e analítico. Explica a gramática com detalhe e ajuda você a montar as frases.</span>
          <span className="v2-botao v2-botao--principal v2-botao--largo">{salvando ? 'Salvando…' : 'Escolher o Fred'}</span>
        </button>

        <div className="v2-guia__cartao v2-guia__cartao--breve" aria-disabled="true">
          <span className="v2-guia__selo">Em breve</span>
          <span className="v2-guia__palco"><UserRound size={56} /></span>
          <strong className="v2-guia__nome">Frida</strong>
          <span className="v2-guia__texto">Animada e criativa. Puxa você para falar e aprender praticando.</span>
          <span className="v2-botao v2-botao--largo">Ainda não disponível</span>
        </div>
      </div>
    </main>
  );
};

export default GuideSelectionScreen;
