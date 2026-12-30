import React, { useEffect, useState } from 'react';
import { Coins, ChevronRight, History, Trophy, UserCog, Shield, LogOut, BarChart3, MessageCircle, Volume2, VolumeX, CalendarDays, FileText, Trash2, Bell, BellOff } from 'lucide-react';
import { avisosLigados, desligarAvisos, ehApp, ligarAvisos } from '../services/nativo';
import { showToast } from '../components/Toast';
import ExcluirConta, { contaExcluida } from './ExcluirConta';
import { PRIVACIDADE_URL, TERMOS_URL } from '../services/enderecos';
import { sons } from '../services/sons';
import { gameAudio } from '../services/gameAudio';
import { UserSession } from '../types';
import { api, periodXpOf } from '../services/api';
import RankingCard from './RankingCard';
import ProfileScreen from '../components/ProfileScreen';
import FreedomIcon from './FreedomIcon';

// ════════════════════════════════════════════════════════════════
// Perfil da v2 (telas "Perfil" e "Computador: Perfil com ranking").
// Cabeçalho com foto e números do aluno, o ranking em pódio e os
// atalhos que antes ficavam espalhados pela tela antiga: Minhas
// atividades, Hall da Fama, nivelamento, editar perfil e sair.
// Selos, loja e plano da semana entram depois de 03/01.
// "Editar perfil" abre o formulário da v1 dentro da aba.
// ════════════════════════════════════════════════════════════════

interface ProfileHubProps {
  user: UserSession;
  isAdmin: boolean;
  onUpdate: (user: UserSession) => void;
  onOpenActivities: () => void;
  // Aulas da turma (Freedom Gestão + LPG). Sem a função (visitante), a linha some.
  onOpenAulas?: () => void;
  onOpenHallOfFame: () => void;
  onStartPlacement: () => void;
  onOpenAdmin: () => void;
  onOpenMessages: () => void;
  onLogout: () => void;
  backOverride: React.MutableRefObject<(() => boolean) | null>;
}

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

const Linha: React.FC<{ icon: React.ReactNode; titulo: string; sub: string; onClick: () => void; perigo?: boolean }> = ({ icon, titulo, sub, onClick, perigo }) => (
  <button type="button" className="v2-linha-lista" onClick={onClick}>
    <span aria-hidden="true" className="v2-habilidade__icone" style={{ width: 44, height: 44, borderRadius: 12, color: perigo ? 'var(--rosa)' : undefined }}>{icon}</span>
    <span style={{ flex: 1, minWidth: 0 }}>
      <span style={{ display: 'block', fontSize: 16, fontWeight: 800, color: perigo ? 'var(--rosa)' : undefined }}>{titulo}</span>
      {sub && <span className="v2-suave" style={{ display: 'block', fontSize: 13, fontWeight: 500 }}>{sub}</span>}
    </span>
    {!perigo && <ChevronRight size={20} color="#8F857A" />}
  </button>
);

// A loja de cupons abre em 01/02/2027 (decisão do Matheus em 29/12). Até lá o
// Perfil só anuncia; a loja de verdade entra no lugar deste aviso.
const LOJA_ABRE = new Date(2027, 1, 1);

// Liga/desliga todos os sons do app (exercícios e Games), neste aparelho.
const LinhaSons: React.FC = () => {
  const [ligado, setLigado] = useState(sons.ligado);
  const alternar = () => {
    const v = !ligado;
    sons.setLigado(v); gameAudio.setSfx(v); setLigado(v);
    if (v) sons.acerto(1); // amostra: o aluno ouve que voltou
  };
  return (
    <button type="button" role="switch" aria-checked={ligado} className="v2-linha-lista" onClick={alternar}>
      <span aria-hidden="true" className="v2-habilidade__icone" style={{ width: 44, height: 44, borderRadius: 12 }}>{ligado ? <Volume2 size={20} /> : <VolumeX size={20} />}</span>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: 'block', fontSize: 16, fontWeight: 800 }}>Sons do app</span>
        <span className="v2-suave" style={{ display: 'block', fontSize: 13, fontWeight: 500 }}>{ligado ? 'Acertos, erros e conquistas' : 'Desligados neste aparelho'}</span>
      </span>
      <span aria-hidden="true" className={`v2-chave${ligado ? ' v2-chave--ligada' : ''}`} />
    </button>
  );
};

// Lembrete na véspera da aula. Só existe no app do celular.
const LinhaAvisos: React.FC = () => {
  const [ligado, setLigado] = useState(avisosLigados);
  const [mudando, setMudando] = useState(false);
  const alternar = async () => {
    if (mudando) return;
    setMudando(true);
    try { if (ligado) await desligarAvisos(); else await ligarAvisos(); setLigado(!ligado); }
    catch (e) { showToast(e instanceof Error ? e.message : 'Não consegui agora. Tente de novo.', 'error', 6000); }
    finally { setMudando(false); }
  };
  return (
    <button type="button" role="switch" aria-checked={ligado} disabled={mudando} className="v2-linha-lista" onClick={alternar}>
      <span aria-hidden="true" className="v2-habilidade__icone" style={{ width: 44, height: 44, borderRadius: 12 }}>{ligado ? <Bell size={20} /> : <BellOff size={20} />}</span>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: 'block', fontSize: 16, fontWeight: 800 }}>Lembrete de aula</span>
        <span className="v2-suave" style={{ display: 'block', fontSize: 13, fontWeight: 500 }}>{ligado ? 'Na véspera, às 18h, com o que estudar' : 'Desligado neste aparelho'}</span>
      </span>
      <span aria-hidden="true" className={`v2-chave${ligado ? ' v2-chave--ligada' : ''}`} />
    </button>
  );
};

const ProfileHub: React.FC<ProfileHubProps> = ({
  user, isAdmin, onUpdate, onOpenActivities, onOpenAulas, onOpenHallOfFame, onStartPlacement, onOpenAdmin, onOpenMessages, onLogout, backOverride,
}) => {
  const [editando, setEditando] = useState(false);
  const [naoLidas, setNaoLidas] = useState(0);

  // Mensagens dos colegas e da escola: antes o aviso ficava no topo antigo.
  useEffect(() => {
    let vivo = true;
    api.getMessages(user.userId)
      .then((msgs: any[]) => { if (vivo) setNaoLidas(msgs.filter(m => m.receiverId === user.userId && !m.read).length); })
      .catch(() => { /* sem mensagens agora */ });
    return () => { vivo = false; };
  }, [user.userId]);
  const [confirmarSaida, setConfirmarSaida] = useState(false);
  const [excluindo, setExcluindo] = useState(false);

  useEffect(() => {
    if (!editando) return;
    backOverride.current = () => { setEditando(false); return true; };
    return () => { backOverride.current = null; };
  }, [editando, backOverride]);

  if (editando) {
    return <ProfileScreen user={user} onHome={() => setEditando(false)} onUpdate={(u) => { onUpdate(u); }} />;
  }

  const g = user.gamification;
  const nome = (user.fullName || user.userName || user.username || '').trim() || user.username;
  const xpMes = periodXpOf(user, 'Monthly').xp;
  const mes = MESES[new Date().getMonth()];

  return (
    <main className="v2 v2-tela v2-perfil">
      <div className="v2-perfil__grade">
        <div className="v2-perfil__topo">
          <header style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
            <span aria-hidden="true" className="v2-perfil__foto">
              {user.profilePhoto ? <img src={user.profilePhoto} alt="" /> : nome.charAt(0).toUpperCase()}
            </span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <h1 className="v2-titulo" style={{ fontSize: 24, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{nome}</h1>
              <p className="v2-suave" style={{ margin: '2px 0 0', fontSize: 15, fontWeight: 600 }}>@{user.username}</p>
            </div>
          </header>

          <section aria-label="Seus números" className="v2-perfil__numeros">
            <div className="v2-perfil__numero"><FreedomIcon nome="tocha" tamanho={28} /><strong>{g.streak || 0}</strong><span>{(g.streak || 0) === 1 ? 'dia de ofensiva' : 'dias de ofensiva'}</span></div>
            <div className="v2-perfil__numero"><FreedomIcon nome="raio" tamanho={26} /><strong>{xpMes.toLocaleString('pt-BR')}</strong><span>XP em {mes}</span></div>
            <div className="v2-perfil__numero"><FreedomIcon nome="moeda" tamanho={26} /><strong>{(g.frBalance || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong><span>Freedom Coins</span></div>
          </section>
        </div>

        <div className="v2-perfil__ranking">
          <RankingCard user={user} />
        </div>

        <section className="v2-perfil__atalhos" aria-label="Atalhos">
            <Linha icon={<MessageCircle size={20} />} titulo={naoLidas > 0 ? `Mensagens (${naoLidas} nova${naoLidas > 1 ? 's' : ''})` : 'Mensagens'} sub="Conversas com colegas e com a escola" onClick={onOpenMessages} />
            {onOpenAulas && <Linha icon={<CalendarDays size={20} />} titulo="Minhas aulas" sub="Frequência, homework e materiais das aulas" onClick={onOpenAulas} />}
            <Linha icon={<History size={20} />} titulo="Minhas atividades" sub="Histórico, notas e refazer" onClick={onOpenActivities} />
            <Linha icon={<Trophy size={20} />} titulo="Hall da Fama" sub="Campeões de cada semana e de cada mês" onClick={onOpenHallOfFame} />
            <Linha icon={<BarChart3 size={20} />} titulo="Nivelamento" sub="Seu nível em cada habilidade" onClick={onStartPlacement} />
            {new Date() < LOJA_ABRE && (
              <div className="v2-linha-lista" role="note" style={{ cursor: 'default' }}>
                <span aria-hidden="true" style={{ width: 44, height: 44, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}><FreedomIcon nome="presente" tamanho={38} /></span>
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: 'block', fontSize: 16, fontWeight: 800 }}>Loja de cupons</span>
                  <span className="v2-suave" style={{ display: 'block', fontSize: 13, fontWeight: 500 }}>Abre em 1º de fevereiro: FR$ 60 viram um cupom de 5% na mensalidade (um por mês)</span>
                </span>
              </div>
            )}
            <LinhaSons />
            {ehApp && <LinhaAvisos />}
            <Linha icon={<UserCog size={20} />} titulo="Editar perfil" sub="Foto, nome, usuário, e-mail e guia" onClick={() => setEditando(true)} />
            {isAdmin && <Linha icon={<Shield size={20} />} titulo="Painel do admin" sub="Alunos, acessos e conteúdo" onClick={onOpenAdmin} />}
            <Linha icon={<FileText size={20} />} titulo="Privacidade" sub="Que dados guardamos e por quê" onClick={() => window.open(PRIVACIDADE_URL, '_blank', 'noopener')} />
            <Linha icon={<FileText size={20} />} titulo="Termos de uso" sub="Regras do app e das mensagens" onClick={() => window.open(TERMOS_URL, '_blank', 'noopener')} />
            {!confirmarSaida ? (
              <Linha icon={<LogOut size={20} />} titulo="Sair da conta" sub="" perigo onClick={() => setConfirmarSaida(true)} />
            ) : (
              <div className="v2-cartao" role="alertdialog" aria-label="Sair da conta" style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 12 }}>
                <span style={{ fontSize: 16, fontWeight: 800 }}>Sair da conta neste aparelho?</span>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button type="button" className="v2-botao" style={{ flex: 1, height: 46 }} onClick={() => setConfirmarSaida(false)}>Ficar</button>
                  <button type="button" className="v2-botao" style={{ flex: 1, height: 46, background: 'var(--rosa-fundo)', color: '#F7A8B4' }} onClick={onLogout}>Sair</button>
                </div>
              </div>
            )}
            {!isAdmin && <Linha icon={<Trash2 size={20} />} titulo="Excluir minha conta" sub="Apaga seus dados do app para sempre" perigo onClick={() => setExcluindo(true)} />}
        </section>
      </div>
      {excluindo && <ExcluirConta onFechar={() => setExcluindo(false)} onExcluida={contaExcluida} />}
    </main>
  );
};

export default ProfileHub;
