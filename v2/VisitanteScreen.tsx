import React, { useState } from 'react';
import { ChevronRight, Lock, LogOut, MessageCircle, UserRound } from 'lucide-react';
import { UserSession } from '../types';
import FreedomIcon, { IconeFreedom } from './FreedomIcon';
import { Avatar } from './Topo';
import { Folha } from '../components/challenges/ui';
import { FREEDOM_WHATSAPP_URL } from '../services/christmasApi';

// ════════════════════════════════════════════════════════════════
// INÍCIO DA CONTA "NÃO SOU ALUNO" (visitante)
// ────────────────────────────────────────────────────────────────
// Quem criou a conta só para o Christmas Challenge não tem acesso aos
// exercícios, à Jornada nem aos Games. Na v1 essa pessoa via a tela
// inicial dos alunos coberta de cadeados. Aqui ela vê um convite para
// a aula experimental grátis e uma prévia do que os alunos usam no app.
// Tocar num recurso abre uma folha com o mesmo convite.
//
// Condições comerciais usadas no texto (confirmadas pelo Matheus):
// aula experimental grátis, sem taxa de matrícula, aulas online em tempo
// real com o professor, individuais ou em grupos de até 5 alunos do mesmo
// nível (texto igual ao do card do dia, pedido do Matheus em 01/01).
// ════════════════════════════════════════════════════════════════

interface Props {
  user: UserSession;
  onOpenProfile: () => void;
  onOpenChristmas?: () => void;
  onLogout: () => void;
  /** Chamado ao tocar em "Agendar aula grátis" (o App conta o clique nas métricas). */
  onAgendar?: () => void;
}

interface Recurso { id: string; nome: string; texto: string; icone: IconeFreedom }

const RECURSOS: Recurso[] = [
  { id: 'jornada', nome: 'Jornada', texto: 'Uma trilha do A1 ao C1, na mesma ordem das aulas.', icone: 'estrela' },
  { id: 'praticar', nome: 'Praticar', texto: 'Exercícios no seu nível, sobre o assunto que você escolher.', icone: 'lapis' },
  { id: 'explica', nome: 'Fred explica', texto: 'A gramática toda explicada passo a passo, com exemplos.', icone: 'gramatica' },
  { id: 'games', nome: 'Games', texto: 'Duelos e quiz ao vivo com os colegas.', icone: 'espadas' },
  { id: 'ranking', nome: 'Ranking', texto: 'Ranking do mês com prêmios para quem mais pratica.', icone: 'trofeu' },
];

const primeiroNome = (u: UserSession) => (u.userName || u.fullName || u.username || '').trim().split(/\s+/)[0] || 'tudo bem';

const VisitanteScreen: React.FC<Props> = ({ user, onOpenProfile, onOpenChristmas, onLogout, onAgendar }) => {
  const [aberto, setAberto] = useState<Recurso | null>(null);
  const [sair, setSair] = useState(false);

  const BotaoAgendar: React.FC<{ largo?: boolean }> = ({ largo }) => (
    <a href={FREEDOM_WHATSAPP_URL} target="_blank" rel="noopener noreferrer" onClick={() => onAgendar?.()}
      className={`v2-botao v2-botao--principal${largo ? ' v2-botao--largo' : ''} v2-visitante__agendar`}>
      <MessageCircle size={20} /> Agendar aula grátis
    </a>
  );

  return (
    <main className="v2 v2-tela v2-visitante">
      <header className="v2-visitante__topo">
        <button type="button" className="v2-visitante__eu" onClick={onOpenProfile} aria-label="Editar perfil">
          <Avatar foto={user.profilePhoto} nome={user.userName || user.username} tamanho={44} />
          <h1 className="v2-titulo">Olá, {primeiroNome(user)}</h1>
        </button>
        <button type="button" className="v2-redondo" onClick={() => setSair(true)} aria-label="Sair da conta"><LogOut size={20} /></button>
      </header>

      <div className="v2-visitante__grade">
        <section className="v2-visitante__convite" aria-labelledby="visitante-titulo">
          <img src="/v2/entrar-aula.webp" alt="Aula online da Freedom" className="v2-visitante__foto" />
          <div className="v2-visitante__convite-texto">
            <h2 id="visitante-titulo">Que tal aprender inglês com a Freedom?</h2>
            <p>Aulas online em que você fala inglês em tempo real com o professor, individuais ou em pequenos grupos de no máximo 5 alunos do seu nível. A primeira aula é grátis e já inclui um nivelamento.</p>
            <BotaoAgendar largo />
            <span className="v2-visitante__nota">Sem taxa de matrícula. O agendamento é pelo WhatsApp.</span>
          </div>
        </section>

        <div className="v2-visitante__col">
          <section aria-labelledby="visitante-recursos">
            <h2 id="visitante-recursos" className="v2-visitante__secao">O que os alunos Freedom usam aqui</h2>
            <ul className="v2-visitante__lista">
              {RECURSOS.map(r => (
                <li key={r.id}>
                  <button type="button" className="v2-visitante__recurso" onClick={() => setAberto(r)}>
                    <span className="v2-visitante__icone"><FreedomIcon nome={r.icone} tamanho={34} /></span>
                    <span className="v2-visitante__recurso-texto">
                      <strong>{r.nome}</strong>
                      <span>{r.texto}</span>
                    </span>
                    <Lock size={18} className="v2-visitante__cadeado" aria-label="Exclusivo para alunos" />
                  </button>
                </li>
              ))}
            </ul>
          </section>

          <section className="v2-visitante__atalhos" aria-label="Sua conta">
            {onOpenChristmas && (
              <button type="button" className="v2-visitante__atalho" onClick={onOpenChristmas}>
                <FreedomIcon nome="presente" tamanho={30} />
                <span><strong>Meu Christmas Challenge</strong><span>Seus dias e bilhetes do desafio</span></span>
                <ChevronRight size={20} aria-hidden="true" />
              </button>
            )}
            <button type="button" className="v2-visitante__atalho" onClick={onOpenProfile}>
              <span className="v2-visitante__atalho-icone"><UserRound size={22} /></span>
              <span><strong>Editar perfil</strong><span>Foto, nome e @</span></span>
              <ChevronRight size={20} aria-hidden="true" />
            </button>
          </section>
        </div>
      </div>

      {aberto && (
        <Folha titulo="Exclusivo para alunos" onClose={() => setAberto(null)}
          rodape={<div className="v2-visitante__folha-botoes"><BotaoAgendar largo /><button type="button" className="v2-botao v2-botao--largo" onClick={() => setAberto(null)}>Agora não</button></div>}>
          <div className="v2-visitante__folha">
            <FreedomIcon nome={aberto.icone} tamanho={64} />
            <p><strong>{aberto.nome}</strong> faz parte do app dos alunos Freedom. Quem se matricula usa tudo isso junto com as aulas.</p>
            <p className="v2-visitante__nota">Comece pela aula experimental: é grátis e já mostra o seu nível.</p>
          </div>
        </Folha>
      )}

      {sair && (
        <Folha titulo="Sair da conta?" onClose={() => setSair(false)}
          rodape={<div className="v2-visitante__folha-botoes"><button type="button" className="v2-botao v2-botao--principal v2-botao--largo" onClick={onLogout}>Sair</button><button type="button" className="v2-botao v2-botao--largo" onClick={() => setSair(false)}>Cancelar</button></div>}>
          <p className="v2-visitante__nota" style={{ margin: 0 }}>Você sai da conta neste aparelho. Para voltar, é só entrar com o seu @ e a sua senha.</p>
        </Folha>
      )}
    </main>
  );
};

export default VisitanteScreen;
