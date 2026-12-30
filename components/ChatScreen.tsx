
import React, { useState, useEffect, useRef } from 'react';
import { UserSession, DirectMessage } from '../types';
import { api } from '../services/api';
import { ArrowLeft, Send, Search, Check, CheckCheck, Flag, Ban } from 'lucide-react';
import { convivioApi } from '../services/convivioApi';
import Denunciar from '../v2/Denunciar';
import { showToast } from './Toast';
import Topo, { Avatar } from '../v2/Topo';

// ════════════════════════════════════════════════════════════════
// MENSAGENS entre alunos (visual da v2)
// Celular: lista de conversas OU a conversa aberta. Computador: as
// duas lado a lado. A troca de mensagens é a mesma de antes (o banco
// só deixa ler as mensagens em que a pessoa é remetente ou destino).
// ════════════════════════════════════════════════════════════════

const hora = (ts: number) => new Date(ts).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
const rotuloDia = (ts: number) => {
  const d = new Date(ts); const hoje = new Date(); const ontem = new Date(); ontem.setDate(hoje.getDate() - 1);
  if (d.toDateString() === hoje.toDateString()) return 'Hoje';
  if (d.toDateString() === ontem.toDateString()) return 'Ontem';
  return d.toLocaleDateString('pt-BR', { day: 'numeric', month: 'short' }).replace('.', '');
};
const quandoLista = (ts: number) => (new Date(ts).toDateString() === new Date().toDateString() ? hora(ts) : rotuloDia(ts));

const Linha: React.FC<{ u: UserSession; previa?: React.ReactNode; hora?: string; nova?: boolean; atual?: boolean; onClick: () => void }> = ({ u, previa, hora: h, nova, atual, onClick }) => (
  <button type="button" className="v2-msg__linha" onClick={onClick} aria-current={atual || undefined}>
    <Avatar foto={u.profilePhoto} nome={u.fullName || u.username}>{nova && <span className="v2-msg__ponto" />}</Avatar>
    <span className="v2-msg__quem">
      <span className="v2-msg__quem-topo"><strong>{u.fullName || u.username}</strong>{h && <span className="v2-msg__hora">{h}</span>}</span>
      <span className={`v2-msg__previa${nova ? ' v2-msg__previa--nova' : ''}`}>{previa ?? u.username}</span>
    </span>
  </button>
);


interface ChatScreenProps {
  user: UserSession;
  onHome: () => void;
  activeChatUserId?: string | null;
}

const ChatScreen: React.FC<ChatScreenProps> = ({ user, onHome, activeChatUserId }) => {
  const [conversations, setConversations] = useState<{user: UserSession, lastMsg: DirectMessage}[]>([]);
  const [selectedUser, setSelectedUser] = useState<UserSession | null>(null);
  const [messages, setMessages] = useState<DirectMessage[]>([]);
  const [newMessage, setNewMessage] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<UserSession[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSearching, setIsSearching] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [bloqueados, setBloqueados] = useState<string[]>(user.bloqueados || []);
  const [denuncia, setDenuncia] = useState<{ mensagemId?: string } | null>(null);
  
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const loadConversations = async () => {
      let allMsgs: DirectMessage[] = [];
      let allUsers: UserSession[] = [];
      try {
        [allMsgs, allUsers] = await Promise.all([api.getMessages(user.userId), api.admin_getAllUsers()]);
      } catch {
        // Sem conexão: mostra a lista vazia em vez de girar para sempre.
        setIsLoading(false);
        return;
      }
      
      const userMap: Record<string, DirectMessage> = {};
      allMsgs.forEach(m => {
        const otherId = m.senderId === user.userId ? m.receiverId : m.senderId;
        if (!userMap[otherId] || m.timestamp > userMap[otherId].timestamp) {
          userMap[otherId] = m;
        }
      });

      const convos = Object.entries(userMap).map(([otherId, lastMsg]) => {
        const otherUser = allUsers.find(u => u.userId === otherId);
        return otherUser ? { user: otherUser, lastMsg } : null;
      }).filter(Boolean) as {user: UserSession, lastMsg: DirectMessage}[];

      setConversations(convos.sort((a, b) => b.lastMsg.timestamp - a.lastMsg.timestamp));
      setIsLoading(false);

      if (activeChatUserId) {
        const target = allUsers.find(u => u.userId === activeChatUserId);
        if (target) setSelectedUser(target);
      }
    };
    loadConversations();
  }, [user.userId, activeChatUserId]);

  useEffect(() => {
    if (selectedUser) {
      const loadMessages = async () => {
        const msgs = await api.getMessages(user.userId);
        const filtered = msgs.filter(m => 
          (m.senderId === user.userId && m.receiverId === selectedUser.userId) ||
          (m.senderId === selectedUser.userId && m.receiverId === user.userId)
        );
        setMessages(filtered.sort((a, b) => a.timestamp - b.timestamp));
        await api.markMessagesRead(user.userId, selectedUser.userId);
      };
      loadMessages();
      const interval = setInterval(loadMessages, 5000);
      return () => clearInterval(interval);
    }
  }, [selectedUser, user.userId]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages]);

  const handleSearch = async (query: string) => {
    setSearchQuery(query);
    if (query.length < 2) {
      setSearchResults([]);
      return;
    }
    setIsSearching(true);
    try {
      const allUsers = await api.admin_getAllUsers();
      const q = query.toLowerCase();
      setSearchResults(allUsers.filter(u =>
        u.userId !== user.userId &&
        (u.username.toLowerCase().includes(q) || (u.fullName || '').toLowerCase().includes(q))
      ));
    } catch { setSearchResults([]); }
    finally { setIsSearching(false); }
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMessage.trim() || !selectedUser) return;

    const msg = {
      senderId: user.userId,
      receiverId: selectedUser.userId,
      text: newMessage.trim(),
    };

    if (enviando) return;
    setEnviando(true);
    try { await api.sendMessage(msg); }
    catch (err) { showToast(err instanceof Error ? err.message : 'A mensagem não foi enviada.', 'error', 6000); return; }
    finally { setEnviando(false); }
    setNewMessage('');
    
    // Refresh local messages
    const msgs = await api.getMessages(user.userId);
    const filtered = msgs.filter(m => 
      (m.senderId === user.userId && m.receiverId === selectedUser.userId) ||
      (m.senderId === selectedUser.userId && m.receiverId === user.userId)
    );
    setMessages(filtered.sort((a, b) => a.timestamp - b.timestamp));
  };

  const bloqueado = !!selectedUser && bloqueados.includes(selectedUser.userId);
  const alternarBloqueio = async () => {
    if (!selectedUser) return;
    const alvo = selectedUser.userId;
    try {
      if (bloqueado) await convivioApi.desbloquear(alvo); else await convivioApi.bloquear(alvo);
      setBloqueados(b => (bloqueado ? b.filter(x => x !== alvo) : [...b, alvo]));
      showToast(bloqueado ? 'Pessoa desbloqueada.' : 'Pessoa bloqueada. Ela não consegue mais escrever para você.', 'success');
    } catch (err) { showToast(err instanceof Error ? err.message : 'Não consegui agora. Tente de novo.', 'error'); }
  };

  const naoLida = (m: DirectMessage) => !m.read && m.receiverId === user.userId;

  // Mensagens agrupadas por dia, com um separador "Hoje", "Ontem"...
  const comDias: ({ dia: string } | DirectMessage)[] = [];
  let ultimoDia = '';
  messages.forEach(m => {
    const d = rotuloDia(m.timestamp);
    if (d !== ultimoDia) { comDias.push({ dia: d }); ultimoDia = d; }
    comDias.push(m);
  });

  return (
    <main className="v2 v2-tela v2-tela--msg">
      <div className={`v2-msg${selectedUser ? ' v2-msg--aberta' : ''}`}>
        <section className="v2-msg__painel" aria-label="Conversas">
          <Topo titulo="Mensagens" sub="Conversas com os colegas" onVoltar={onHome} />
          <div className="v2-busca">
            <Search size={18} aria-hidden="true" />
            <input type="search" className="v2-campo" value={searchQuery} onChange={(e) => handleSearch(e.target.value)}
              placeholder="Buscar colega pelo nome ou @" aria-label="Buscar colega" />
          </div>

          <div className="v2-msg__rolagem">
            {searchQuery.length >= 2 ? (
              <>
                <p className="v2-msg__grupo">Resultados</p>
                {isSearching ? <div className="v2-carregando" style={{ padding: '24px 0' }}><span className="v2-girando" /></div>
                  : searchResults.length > 0 ? searchResults.map(u => <Linha key={u.userId} u={u} onClick={() => { setSelectedUser(u); setSearchQuery(''); }} />)
                  : <p className="v2-suave" style={{ padding: '16px 6px', fontSize: 14 }}>Ninguém com “{searchQuery}”.</p>}
              </>
            ) : isLoading ? (
              <div className="v2-carregando"><span className="v2-girando" /></div>
            ) : conversations.length > 0 ? (
              <>
                <p className="v2-msg__grupo">Recentes</p>
                {conversations.map(c => (
                  <Linha key={c.user.userId} u={c.user} atual={selectedUser?.userId === c.user.userId}
                    previa={`${c.lastMsg.senderId === user.userId ? 'Você: ' : ''}${c.lastMsg.text}`}
                    hora={quandoLista(c.lastMsg.timestamp)} nova={naoLida(c.lastMsg)} onClick={() => setSelectedUser(c.user)} />
                ))}
              </>
            ) : (
              <div className="v2-vazio">
                <img src="/fred/fred-perfil.webp" alt="" />
                <strong>Nenhuma conversa ainda</strong>
                <p>Busque um colega pelo nome ou pelo @ para mandar a primeira mensagem.</p>
              </div>
            )}
          </div>
        </section>

        <section className="v2-msg__conversa" aria-label={selectedUser ? `Conversa com ${selectedUser.fullName || selectedUser.username}` : 'Conversa'}>
          {selectedUser ? (
            <>
              <div className="v2-msg__cabeca">
                <button type="button" className="v2-redondo v2-msg__voltar-celular" onClick={() => setSelectedUser(null)} aria-label="Voltar para as conversas"><ArrowLeft size={20} /></button>
                <Avatar foto={selectedUser.profilePhoto} nome={selectedUser.fullName || selectedUser.username} />
                <div style={{ flex: 1 }}><strong>{selectedUser.fullName || selectedUser.username}</strong><span>{selectedUser.username}</span></div>
                <button type="button" className="v2-redondo" onClick={() => setDenuncia({})} aria-label="Denunciar esta pessoa" title="Denunciar"><Flag size={18} /></button>
                <button type="button" className="v2-redondo" onClick={alternarBloqueio} aria-label={bloqueado ? 'Desbloquear esta pessoa' : 'Bloquear esta pessoa'} title={bloqueado ? 'Desbloquear' : 'Bloquear'} aria-pressed={bloqueado} style={bloqueado ? { background: 'var(--rosa-fundo)', color: '#F7A8B4' } : undefined}><Ban size={18} /></button>
              </div>

              <div ref={scrollRef} className="v2-msg__bolhas" aria-live="polite">
                {messages.length === 0 && (
                  <p className="v2-suave" style={{ margin: 'auto', textAlign: 'center', fontSize: 15, maxWidth: 260 }}>
                    Diga oi para {(selectedUser.fullName || selectedUser.username).split(' ')[0]}. Que tal praticar em inglês?
                  </p>
                )}
                {comDias.map((item, i) => 'dia' in item
                  ? <span key={`d${i}`} className="v2-msg__dia">{item.dia}</span>
                  : (
                    <div key={item.id} className={`v2-msg__bolha ${item.senderId === user.userId ? 'v2-msg__bolha--minha' : 'v2-msg__bolha--dele'}`}>
                      {item.text}
                      <span className="v2-msg__quando">
                        {hora(item.timestamp)}
                        {item.senderId !== user.userId && <button type="button" onClick={() => setDenuncia({ mensagemId: item.id })} aria-label="Denunciar esta mensagem" style={{ border: 0, background: 'none', color: 'inherit', padding: '4px 0 4px 8px', cursor: 'pointer', verticalAlign: 'middle' }}><Flag size={12} /></button>}
                        {item.senderId === user.userId && (item.read ? <CheckCheck size={13} aria-label="lida" /> : <Check size={13} aria-label="enviada" />)}
                      </span>
                    </div>
                  ))}
              </div>

              {bloqueado ? (
                <p className="v2-suave" style={{ margin: 0, padding: '14px 0', textAlign: 'center', fontSize: 15 }}>Você bloqueou esta pessoa. <button type="button" className="v2-link" onClick={alternarBloqueio}>Desbloquear</button></p>
              ) : <form onSubmit={handleSendMessage} className="v2-msg__escrever">
                <input type="text" className="v2-campo" value={newMessage} onChange={(e) => setNewMessage(e.target.value)}
                  placeholder="Escreva uma mensagem" aria-label="Mensagem" maxLength={2000} />
                <button type="submit" className="v2-msg__enviar" disabled={!newMessage.trim() || enviando} aria-label="Enviar"><Send size={20} /></button>
              </form>}
            </>
          ) : (
            <div className="v2-msg__vazio-conversa">
              <div className="v2-vazio">
                <strong>Escolha uma conversa</strong>
                <p>Ou busque um colega para começar uma nova.</p>
              </div>
            </div>
          )}
        </section>
      </div>
      {denuncia && selectedUser && (
        <Denunciar alvo={{ userId: selectedUser.userId, nome: (selectedUser.fullName || selectedUser.username).split(' ')[0] }} mensagemId={denuncia.mensagemId}
          onFechar={() => setDenuncia(null)} onBloqueado={() => setBloqueados(b => [...new Set([...b, selectedUser.userId])])} />
      )}
    </main>
  );
};

export default ChatScreen;
