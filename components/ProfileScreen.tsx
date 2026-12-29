import React, { useState, useRef, useEffect } from 'react';
import { showToast } from './Toast';
import { UserSession, GuideCharacter } from '../types';
import { api } from '../services/api';
import { Camera, Check, X, UserCheck, UserX } from 'lucide-react';
import { FRED_FACE } from './FredAvatar';
import Topo, { Avatar } from '../v2/Topo';

interface ProfileScreenProps {
  user: UserSession;
  onHome: () => void;
  onUpdate: (user: UserSession) => void;
}

const ProfileScreen: React.FC<ProfileScreenProps> = ({ user, onHome, onUpdate }) => {
  const [username, setUsername] = useState(user.username);
  const [fullName, setFullName] = useState(user.fullName);
  const [age, setAge] = useState(user.age);
  const [gender, setGender] = useState(user.gender);
  const [email, setEmail] = useState(user.email);
  const [selectedGuide, setSelectedGuide] = useState<GuideCharacter>(user.guide || 'Fred');

  const [profilePhotoPreview, setProfilePhotoPreview] = useState(user.profilePhoto || '');
  const [selectedPhotoFile, setSelectedPhotoFile] = useState<File | null>(null);
  
  const [isSaving, setIsSaving] = useState(false);
  const [usernameStatus, setUsernameStatus] = useState<'idle' | 'checking' | 'available' | 'taken'>('idle');
  const [error, setError] = useState<string | null>(null);
  const [followRequests, setFollowRequests] = useState<UserSession[]>([]);
  const [isLoadingRequests, setIsLoadingRequests] = useState(false);
  
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const loadRequests = async () => {
      const requests = user.gamification.followRequests || [];
      if (requests.length > 0) {
        setIsLoadingRequests(true);
        // Se a lista não carregar, a seção some em vez de girar para sempre.
        try {
          const allUsers = await api.admin_getAllUsers();
          setFollowRequests(allUsers.filter(u => requests.includes(u.userId)));
        } catch { setFollowRequests([]); }
        finally { setIsLoadingRequests(false); }
      }
    };
    loadRequests();
  }, [user.gamification.followRequests]);

  const handleUsernameChange = async (val: string) => {
    let formatted = val.toLowerCase().replace(/\s/g, '');
    if (formatted && !formatted.startsWith('@')) formatted = '@' + formatted;
    setUsername(formatted);

    if (formatted === user.username) {
      setUsernameStatus('idle');
      return;
    }

    if (formatted.length < 4) {
      setUsernameStatus('idle');
      return;
    }

    setUsernameStatus('checking');
    const taken = await api.isUsernameTaken(formatted);
    setUsernameStatus(taken ? 'taken' : 'available');
  };

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSelectedPhotoFile(file);
    setProfilePhotoPreview(URL.createObjectURL(file));
  };

  const handleSave = async () => {
    setError(null);
    if (usernameStatus === 'taken') {
      setError("Este nome de usuário já está em uso.");
      return;
    }
    if (username.length < 4) {
      setError("O nome de usuário deve ser mais longo.");
      return;
    }

    setIsSaving(true);
    try {
      let finalPhotoUrl = user.profilePhoto;
      if (selectedPhotoFile) {
        finalPhotoUrl = await api.uploadProfilePhoto(user.userId, selectedPhotoFile);
      }

      // Atualiza o guide se mudou
      if (selectedGuide !== user.guide) {
        await api.updateGuide(user.userId, selectedGuide);
      }

      const updatedUser: UserSession = {
        ...user,
        username,
        fullName,
        age,
        gender,
        email,
        profilePhoto: finalPhotoUrl,
        guide: selectedGuide,
        userName: fullName.split(' ')[0] || username.replace('@', '')
      };
      
      await api.saveUser(updatedUser);
      onUpdate(updatedUser);
      setIsSaving(false);
      showToast("Perfil atualizado com sucesso!", 'success');
    } catch (e: any) {
      setError(e.message || "Erro ao salvar perfil.");
      setIsSaving(false);
    }
  };

  const handleRespondRequest = async (requesterId: string, accept: boolean) => {
    await api.respondToFollowRequest(user.userId, requesterId, accept);
    const updatedRequests = (user.gamification.followRequests || []).filter(id => id !== requesterId);
    const updatedFollowers = accept ? [...(user.gamification.followers || []), requesterId] : (user.gamification.followers || []);
    const updatedFollowing = accept ? [...(user.gamification.following || []), requesterId] : (user.gamification.following || []);
    
    const updatedUser = { 
      ...user, 
      gamification: { 
        ...user.gamification, 
        followRequests: updatedRequests,
        followers: updatedFollowers,
        following: updatedFollowing
      } 
    };
    onUpdate(updatedUser);
    setFollowRequests(prev => prev.filter(r => r.userId !== requesterId));
  };

  const mudouGuia = selectedGuide !== (user.guide || 'Fred');

  return (
    <main className="v2 v2-tela v2-editar">
      <Topo titulo="Editar perfil" sub="Foto, nome, usuário e e-mail" onVoltar={onHome} />

      <div className="v2-editar__grade">
        <div className="v2-editar__lado">
          <div className="v2-editar__foto-bloco">
            <div className="v2-editar__foto">
              <Avatar foto={profilePhotoPreview} nome={fullName || username} />
              <button type="button" className="v2-editar__camera" onClick={() => fileInputRef.current?.click()} aria-label="Trocar foto">
                <Camera size={18} />
              </button>
              <input type="file" ref={fileInputRef} onChange={handlePhotoUpload} className="v2-visualmente-oculto" accept="image/*" tabIndex={-1} aria-hidden="true" />
            </div>
            <strong>{fullName || user.fullName}</strong>
            <span className="v2-suave" style={{ fontSize: 14, fontWeight: 600 }}>{username}</span>
            {selectedPhotoFile && <span className="v2-etiqueta v2-etiqueta--dourado" style={{ marginTop: 8 }}>Foto nova: salve para trocar</span>}
          </div>

          {/* Pedidos para seguir (o servidor confere quem pode aceitar). */}
          {(followRequests.length > 0 || isLoadingRequests) && (
            <section aria-label="Pedidos para seguir você">
              <h2 className="v2-subtitulo" style={{ marginTop: 0 }}>Querem seguir você</h2>
              <div className="v2-cartao v2-editar__pedidos">
                {isLoadingRequests ? (
                  <div className="v2-carregando" style={{ padding: '18px 0' }}><span className="v2-girando" /></div>
                ) : followRequests.map(req => (
                  <div key={req.userId} className="v2-editar__pedido">
                    <Avatar foto={req.profilePhoto} nome={req.fullName || req.username} tamanho={40} />
                    <span style={{ flex: 1, minWidth: 0, fontSize: 15, fontWeight: 800, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{req.username}</span>
                    <button type="button" className="v2-redondo" style={{ width: 40, height: 40, background: 'var(--verde-fundo)', color: '#8FE0CC' }} onClick={() => handleRespondRequest(req.userId, true)} aria-label={`Aceitar ${req.username}`}><UserCheck size={18} /></button>
                    <button type="button" className="v2-redondo" style={{ width: 40, height: 40, background: 'var(--rosa-fundo)', color: '#F7A8B4' }} onClick={() => handleRespondRequest(req.userId, false)} aria-label={`Recusar ${req.username}`}><UserX size={18} /></button>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>

        <form className="v2-editar__form" onSubmit={(e) => { e.preventDefault(); handleSave(); }} noValidate>
          {error && <p className="v2-aviso" role="alert">{error}</p>}

          <div>
            <label className="v2-rotulo" htmlFor="perfil-usuario">Nome de usuário</label>
            <div className="v2-editar__com-status">
              <input id="perfil-usuario" type="text" className="v2-campo" value={username} autoComplete="username" autoCapitalize="none" spellCheck={false}
                onChange={(e) => handleUsernameChange(e.target.value)} aria-invalid={usernameStatus === 'taken'} aria-describedby="perfil-usuario-ajuda"
                style={usernameStatus === 'taken' ? { borderColor: 'var(--rosa)' } : undefined} />
              <span className="v2-editar__status" aria-hidden="true">
                {usernameStatus === 'checking' && <span className="v2-girando" style={{ width: 18, height: 18 }} />}
                {usernameStatus === 'available' && <Check size={20} color="var(--verde)" strokeWidth={3} />}
                {usernameStatus === 'taken' && <X size={20} color="var(--rosa)" strokeWidth={3} />}
              </span>
            </div>
            <p id="perfil-usuario-ajuda" className="v2-editar__ajuda" aria-live="polite" style={usernameStatus === 'taken' ? { color: '#F7A8B4' } : usernameStatus === 'available' ? { color: '#8FE0CC' } : undefined}>
              {usernameStatus === 'taken' ? 'Esse @ já é de outra pessoa.' : usernameStatus === 'available' ? 'Esse @ está livre.' : 'É assim que os colegas encontram você nos Games.'}
            </p>
          </div>

          <div>
            <label className="v2-rotulo" htmlFor="perfil-nome">Nome completo</label>
            <input id="perfil-nome" type="text" className="v2-campo" value={fullName} autoComplete="name" onChange={(e) => setFullName(e.target.value)} />
          </div>

          <div>
            <label className="v2-rotulo" htmlFor="perfil-email">E-mail</label>
            <input id="perfil-email" type="email" className="v2-campo" value={email} autoComplete="email" onChange={(e) => setEmail(e.target.value)} />
          </div>

          <div className="v2-editar__dupla">
            <div>
              <label className="v2-rotulo" htmlFor="perfil-nascimento">Nascimento</label>
              <input id="perfil-nascimento" type="date" className="v2-campo" value={age} onChange={(e) => setAge(e.target.value)} />
            </div>
            <div>
              <label className="v2-rotulo" htmlFor="perfil-genero">Gênero</label>
              <select id="perfil-genero" className="v2-campo" value={gender} onChange={(e) => setGender(e.target.value)}>
                <option value="Masculino">Masculino</option>
                <option value="Feminino">Feminino</option>
                <option value="Outro">Outro</option>
              </select>
            </div>
          </div>

          <div>
            <label className="v2-rotulo" htmlFor="perfil-guia">Seu guia no app</label>
            <div className="v2-cartao v2-editar__guia">
              <img src={FRED_FACE} alt="" draggable={false} />
              <select id="perfil-guia" className="v2-campo" style={{ flex: 1, background: 'var(--fundo)' }} value={selectedGuide} onChange={(e) => setSelectedGuide(e.target.value as GuideCharacter)}>
                <option value="Fred">Fred</option>
                {/* Frida aparece, mas não dá para escolher até as artes dela ficarem prontas. */}
                <option value="Frida" disabled>Frida (em breve)</option>
              </select>
            </div>
            {mudouGuia && <p className="v2-editar__ajuda">O guia muda quando você salvar.</p>}
          </div>

          <div className="v2-editar__acoes">
            <button type="submit" className="v2-botao v2-botao--principal v2-botao--largo" disabled={isSaving || usernameStatus === 'checking'}>
              {isSaving && <span className="v2-girando v2-girando--escuro" style={{ width: 20, height: 20 }} />}
              {isSaving ? 'Salvando' : 'Salvar alterações'}
            </button>
            <button type="button" className="v2-botao v2-botao--largo" onClick={onHome} disabled={isSaving}>Cancelar</button>
          </div>
        </form>
      </div>
    </main>
  );
};

export default ProfileScreen;
