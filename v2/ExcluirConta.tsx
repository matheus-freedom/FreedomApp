import React, { useState } from 'react';
import Folha from './Folha';
import { excluirMinhaConta } from '../services/convivioApi';
export { contaExcluida } from '../services/convivioApi';

// Excluir a própria conta. As duas lojas exigem que dê para fazer isso
// aqui dentro, até o fim, sem precisar falar com a escola.
const ExcluirConta: React.FC<{ onFechar: () => void; onExcluida: () => void }> = ({ onFechar, onExcluida }) => {
  const [senha, setSenha] = useState('');
  const [palavra, setPalavra] = useState('');
  const [erro, setErro] = useState('');
  const [apagando, setApagando] = useState(false);
  const pronto = senha.length > 0 && palavra.trim().toUpperCase() === 'EXCLUIR';

  const excluir = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pronto || apagando) return;
    setErro(''); setApagando(true);
    try { await excluirMinhaConta(senha); onExcluida(); }
    catch (err) { setErro(err instanceof Error ? err.message : 'Não consegui excluir agora.'); setApagando(false); }
  };

  return (
    <Folha titulo="Excluir minha conta" onFechar={apagando ? () => {} : onFechar}>
      <div style={{ fontSize: 15, lineHeight: 1.55 }}>
        <p style={{ margin: '0 0 10px' }}><strong>Não tem volta.</strong> Somem na hora: seu perfil e sua foto, o progresso, o histórico de exercícios, os pontos, as Freedom Coins e as mensagens.</p>
        <p className="v2-suave" style={{ margin: 0 }}>Sua matrícula na Freedom continua. Contrato, mensalidades e lista de presença ficam com a escola pelo prazo que a lei pede. Para encerrar as aulas, fale com a secretaria.</p>
      </div>
      <form onSubmit={excluir} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        {erro && <p className="v2-aviso" role="alert">{erro}</p>}
        <div>
          <label className="v2-rotulo" htmlFor="excluir-senha">Sua senha</label>
          <input id="excluir-senha" type="password" autoComplete="current-password" className="v2-campo" value={senha} onChange={e => setSenha(e.target.value)} disabled={apagando} />
        </div>
        <div>
          <label className="v2-rotulo" htmlFor="excluir-palavra">Escreva EXCLUIR para confirmar</label>
          <input id="excluir-palavra" type="text" autoCapitalize="characters" autoComplete="off" spellCheck={false} className="v2-campo" value={palavra} onChange={e => setPalavra(e.target.value)} disabled={apagando} />
        </div>
        <button type="submit" className="v2-botao v2-botao--largo" disabled={!pronto || apagando} style={{ height: 56, fontSize: 17, background: 'var(--rosa-fundo)', color: '#F7A8B4' }}>{apagando ? 'Excluindo' : 'Excluir para sempre'}</button>
        <button type="button" className="v2-botao v2-botao--largo" style={{ height: 52 }} onClick={onFechar} disabled={apagando}>Manter minha conta</button>
      </form>
    </Folha>
  );
};
export default ExcluirConta;
