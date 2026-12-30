import { PRIVACIDADE_URL, TERMOS_URL } from '../services/enderecos';
import React, { useState, useEffect } from 'react';
import { Mail, Lock, ArrowRight, Loader2, User, Calendar, Users, AtSign, AlertCircle, CheckCircle2, UserPlus, HelpCircle, BookOpen, Key, ArrowLeft, Send, Sparkles, Camera } from 'lucide-react';
import { api } from '../services/api';
import { UserSession, AccessType } from '../types';
import { christmasApi, CHRISTMAS_ACTIVE } from '../services/christmasApi';

interface LoginScreenProps {
  onLogin: (user: UserSession) => void;
}

// 'guest' = cadastro pelo botão "Não sou aluno" (Christmas Challenge):
// mesmo formulário do cadastro, mas a conta entra na hora, sem esperar
// aprovação, com acesso só ao perfil e ao desafio.
type AuthMode = 'login' | 'signup' | 'guest' | 'forgot' | 'reset';

const LoginScreen: React.FC<LoginScreenProps> = ({ onLogin }) => {
  const [mode, setMode] = useState<AuthMode>('login');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [usernameStatus, setUsernameStatus] = useState<'idle' | 'checking' | 'available' | 'taken'>('idle');
  
  // States comuns
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  // Login/Forgot specific
  const [loginIdentifier, setLoginIdentifier] = useState(''); 

  // Signup specific
  const [username, setUsername] = useState('');
  const [fullName, setFullName] = useState('');
  const [age, setAge] = useState('');
  const [gender, setGender] = useState('Masculino');
  
  // 💡 MUDANÇA: Agora guardamos o arquivo real da foto
  const [profilePhotoPreview, setProfilePhotoPreview] = useState<string | null>(null);
  const [selectedPhotoFile, setSelectedPhotoFile] = useState<File | null>(null);
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  // Reset specific
  const [resetToken, setResetToken] = useState('');

  useEffect(() => {
    if ((mode !== 'signup' && mode !== 'guest') || !username || username.length < 4) {
      setUsernameStatus('idle');
      return;
    }

    const timer = setTimeout(async () => {
      setUsernameStatus('checking');
      const cleanUsername = username.startsWith('@') ? username : `@${username}`;
      const r = await api.checkUsername(cleanUsername);
      setUsernameStatus(r.available ? 'available' : 'taken');
      if (r.invalid) {
        setError("Use só letras sem acento, números, ponto, hífen ou sublinhado no nome de usuário.");
      } else if (!r.available) {
        setError("Este nome de usuário já está em utilização.");
      } else {
        setError(null);
      }
    }, 500);

    return () => clearTimeout(timer);
  }, [username, mode]);

  const handleUsernameChange = (val: string) => {
    let formatted = val.toLowerCase().replace(/\s/g, '');
    if (formatted && !formatted.startsWith('@')) {
      formatted = '@' + formatted;
    }
    setUsername(formatted);
  };

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    
    // 💡 REMOVIDO: O limite de tamanho, pois o Storage aguenta arquivos grandes!
    setSelectedPhotoFile(file);
    setProfilePhotoPreview(URL.createObjectURL(file)); // Apenas para mostrar na tela
  };

  const handleAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    setIsLoading(true);
    
    try {
      if (mode === 'login') {
        const user = await api.login(loginIdentifier, password);
        if (user) {
          onLogin(user);
        } else {
          setError("Usuário não encontrado ou senha incorreta.");
        }
      } else if (mode === 'signup' || mode === 'guest') {
        if (usernameStatus === 'taken') {
          setError("Este nome de usuário já está em utilização.");
        } else if (!username.startsWith('@') || username.length < 3) {
          setError("O nome de usuário deve começar com @ e ter pelo menos 2 caracteres.");
        } else if (password.length < 8) {
          setError("A senha precisa ter pelo menos 8 caracteres.");
        } else {
          // 💡 MUDANÇA: Passando o Arquivo Real para a API
          const newUser = await api.register({ 
            username, 
            fullName, 
            age, 
            gender, 
            email, 
            password,
            profilePhoto: selectedPhotoFile || undefined 
          });
          if (mode === 'guest') {
            // Libera na hora (no servidor). Se a internet falhar aqui, a
            // conta cai na tela de acesso, que tem o mesmo botão.
            try {
              await christmasApi.activateGuest();
              onLogin({ ...newUser, accessStatus: 'approved', accessType: AccessType.CHALLENGE_ONLY, guestSignup: true });
            } catch { onLogin(newUser); }
          } else {
            onLogin(newUser);
          }
        }
      } else if (mode === 'forgot') {
        const result = await api.requestPasswordReset(email);
        if (result.success) {
          // A nova senha é criada pelo link do e-mail (página do Firebase).
          // Antes a tela abria um formulário "Nova senha" que não trocava
          // nada e ainda dizia que tinha trocado.
          // A tela mostra a confirmação ("Link enviado") até o aluno voltar.
          setSuccessMsg(`Enviamos um link para ${email}. Abra o e-mail, crie a nova senha por lá e depois entre aqui.`);
          setResetToken(result.resetToken || '');
        } else {
          setError("Não encontramos uma conta vinculada a este e-mail.");
        }
      } else if (mode === 'reset') {
        const success = await api.resetPassword(email, password);
        if (success) {
          setSuccessMsg("Sua senha foi redefinida com sucesso! Você já pode entrar.");
          setTimeout(() => setMode('login'), 2000);
        } else {
          setError("Erro ao redefinir a senha. Tente novamente.");
        }
      }
    } catch (err: any) {
      setError(err.message || "Ocorreu um erro inesperado.");
    } finally {
      setIsLoading(false);
    }
  };

  // ══════════════════════════════════════════════════════════════
  // Visual da v2 (telas Entrar, Criar conta e Esqueci minha senha).
  // No celular a foto da aula vira uma faixa no topo; no computador,
  // o painel da esquerda. A lógica de entrar/cadastrar acima é a mesma.
  // ══════════════════════════════════════════════════════════════
  const [verSenha, setVerSenha] = useState(false);
  const [passo, setPasso] = useState<1 | 2>(1);
  const raizRef = React.useRef<HTMLDivElement>(null);
  // Trocar de tela ou de passo volta para o topo (a tela rola por dentro).
  useEffect(() => { raizRef.current?.scrollTo({ top: 0 }); }, [mode, passo]);
  const irPara = (m: AuthMode) => { setMode(m); setPasso(1); setError(null); setSuccessMsg(null); setVerSenha(false); };

  // Cadastro, passo 1 → 2: confere o que dá para conferir antes de seguir.
  const continuarCadastro = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) { setError('Confira o e-mail: ele precisa ter @ e um domínio, como nome@gmail.com.'); return; }
    if (!username.startsWith('@') || username.length < 3) { setError('O nome de usuário precisa ter pelo menos 2 letras depois do @.'); return; }
    if (usernameStatus === 'taken') { setError('Este nome de usuário já está em uso. Tente outro.'); return; }
    if (usernameStatus === 'checking') { setError('Espere um instante: estamos conferindo o nome de usuário.'); return; }
    if (password.length < 8) { setError('A senha precisa ter pelo menos 8 caracteres.'); return; }
    setPasso(2);
  };

  const cadastro = mode === 'signup' || mode === 'guest';
  const linkEnviado = mode === 'forgot' && !!successMsg;
  const titulo = mode === 'login' ? 'Entrar'
    : cadastro ? (mode === 'guest' ? 'Criar conta de visitante' : 'Criar conta')
    : 'Esqueci minha senha';

  const campoSenha = (id: string, novo: boolean) => (
    <div className="v2-entrar__senha">
      <input id={id} className="v2-campo" type={verSenha ? 'text' : 'password'} value={password}
        onChange={(e) => setPassword(e.target.value)} required minLength={novo ? 8 : undefined}
        autoComplete={novo ? 'new-password' : 'current-password'} aria-describedby={novo ? `${id}-regra` : undefined} />
      <button type="button" className="v2-entrar__mostrar" onClick={() => setVerSenha(v => !v)} aria-pressed={verSenha}>
        {verSenha ? 'Esconder' : 'Mostrar'}
      </button>
    </div>
  );

  return (
    <div className="v2 v2-entrar" ref={raizRef}>
      <div className="v2-entrar__foto" aria-hidden="true">
        <img src="/v2/entrar-aula.webp" alt="" />
        <img src="/v2/logo-freedom.webp" alt="" className="v2-entrar__logo" />
      </div>

      <div className="v2-entrar__painel">
        <div className="v2-entrar__caixa">
          {(mode !== 'login') && (
            <button type="button" className="v2-redondo" style={{ marginBottom: 16 }}
              aria-label={cadastro && passo === 2 ? 'Voltar para o passo 1' : 'Voltar para Entrar'}
              onClick={() => (cadastro && passo === 2 ? setPasso(1) : irPara('login'))}>
              <ArrowLeft size={20} />
            </button>
          )}
          <h1 className="v2-entrar__titulo">{titulo}</h1>
          {cadastro && <p className="v2-suave v2-entrar__sub">Passo {passo} de 2</p>}
          {mode === 'guest' && passo === 1 && (
            <p className="v2-suave v2-entrar__sub">Para quem ainda não é aluno da Freedom. O acesso é liberado na hora, com perfil e desafios.</p>
          )}
          {cadastro && passo === 1 && mode === 'signup' && (
            <p className="v2-suave v2-entrar__sub">Seu e-mail e sua senha servem para entrar. O nome de usuário é como os colegas te encontram no ranking e nos jogos.</p>
          )}
          {mode === 'forgot' && !linkEnviado && (
            <p className="v2-suave v2-entrar__sub">Digite o e-mail da sua conta. Vamos mandar um link para você criar uma senha nova.</p>
          )}

          {error && (
            <div role="alert" className="v2-entrar__aviso v2-entrar__aviso--erro"><AlertCircle size={18} style={{ flexShrink: 0 }} /><span>{error}</span></div>
          )}

          {/* ── Entrar ── */}
          {mode === 'login' && (
            <form onSubmit={handleAuth} className="v2-entrar__form">
              <div>
                <label htmlFor="v2-login-id" className="v2-rotulo">E-mail ou usuário</label>
                <input id="v2-login-id" className="v2-campo" type="text" value={loginIdentifier} autoComplete="username"
                  onChange={(e) => setLoginIdentifier(e.target.value)} required placeholder="@voce ou nome@email.com" />
              </div>
              <div>
                <label htmlFor="v2-login-senha" className="v2-rotulo">Senha</label>
                {campoSenha('v2-login-senha', false)}
                <button type="button" className="v2-entrar__link" onClick={() => irPara('forgot')}>Esqueci minha senha</button>
              </div>
              <button type="submit" disabled={isLoading} className="v2-botao v2-botao--principal v2-botao--largo" style={{ height: 56, fontSize: 17 }}>
                {isLoading ? <Loader2 size={20} style={{ animation: 'spin 1s linear infinite' }} /> : 'Entrar'}
              </button>
              <div className="v2-entrar__ou"><span>ou</span></div>
              <button type="button" className="v2-botao v2-botao--largo" style={{ height: 52 }} onClick={() => irPara('signup')}>Criar conta de aluno</button>
              {CHRISTMAS_ACTIVE && (
                <p className="v2-suave" style={{ margin: '4px 0 0', textAlign: 'center', fontSize: 14 }}>
                  Ainda não é aluno da Freedom?{' '}
                  <button type="button" className="v2-entrar__link" style={{ display: 'inline', margin: 0 }} onClick={() => irPara('guest')}>Experimente o app</button>
                </p>
              )}
            </form>
          )}

          {/* ── Criar conta, passo 1 ── */}
          {cadastro && passo === 1 && (
            <form onSubmit={continuarCadastro} className="v2-entrar__form" noValidate>
              <div>
                <label htmlFor="v2-cad-email" className="v2-rotulo">E-mail</label>
                <input id="v2-cad-email" className="v2-campo" type="email" value={email} autoComplete="email"
                  onChange={(e) => setEmail(e.target.value)} required placeholder="nome@email.com" />
              </div>
              <div>
                <label htmlFor="v2-cad-user" className="v2-rotulo">Nome de usuário</label>
                <div className="v2-entrar__senha">
                  <input id="v2-cad-user" className="v2-campo" type="text" value={username} autoComplete="off"
                    onChange={(e) => handleUsernameChange(e.target.value)} required placeholder="@seunome"
                    aria-invalid={usernameStatus === 'taken'} aria-describedby="v2-cad-user-status"
                    style={usernameStatus === 'taken' ? { borderColor: 'var(--rosa)' } : undefined} />
                  <span id="v2-cad-user-status" className="v2-entrar__status" aria-live="polite">
                    {usernameStatus === 'checking' && <Loader2 size={16} style={{ animation: 'spin 1s linear infinite' }} />}
                    {usernameStatus === 'available' && <span style={{ color: 'var(--verde)' }}>Livre</span>}
                    {usernameStatus === 'taken' && <span style={{ color: 'var(--rosa)' }}>Em uso</span>}
                  </span>
                </div>
              </div>
              <div>
                <label htmlFor="v2-cad-senha" className="v2-rotulo">Senha</label>
                {campoSenha('v2-cad-senha', true)}
                <p id="v2-cad-senha-regra" className="v2-suave" style={{ margin: '6px 2px 0', fontSize: 13 }}>Pelo menos 8 caracteres.</p>
              </div>
              <button type="submit" className="v2-botao v2-botao--principal v2-botao--largo" style={{ height: 56, fontSize: 17 }}>Continuar</button>
              <p className="v2-suave" style={{ margin: 0, textAlign: 'center', fontSize: 14 }}>
                Já tem conta? <button type="button" className="v2-entrar__link" style={{ display: 'inline', margin: 0 }} onClick={() => irPara('login')}>Entrar</button>
              </p>
            </form>
          )}

          {/* ── Criar conta, passo 2 ── */}
          {cadastro && passo === 2 && (
            <form onSubmit={handleAuth} className="v2-entrar__form">
              <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                <button type="button" onClick={() => fileInputRef.current?.click()} className="v2-entrar__foto-perfil"
                  aria-label={profilePhotoPreview ? 'Trocar a foto de perfil' : 'Escolher uma foto de perfil (opcional)'}>
                  {profilePhotoPreview ? <img src={profilePhotoPreview} alt="" /> : <Camera size={22} />}
                </button>
                <span className="v2-suave" style={{ fontSize: 14, lineHeight: 1.45 }}>Foto de perfil (opcional). Os colegas veem no ranking e nos jogos.</span>
                <input type="file" ref={fileInputRef} onChange={handlePhotoUpload} className="hidden" style={{ display: 'none' }} accept="image/*" />
              </div>
              <div>
                <label htmlFor="v2-cad-nome" className="v2-rotulo">Nome completo</label>
                <input id="v2-cad-nome" className="v2-campo" type="text" value={fullName} autoComplete="name"
                  onChange={(e) => setFullName(e.target.value)} required placeholder="Seu nome e sobrenome" />
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div>
                  <label htmlFor="v2-cad-nasc" className="v2-rotulo">Nascimento</label>
                  <input id="v2-cad-nasc" className="v2-campo" type="date" value={age} onChange={(e) => setAge(e.target.value)} required style={{ colorScheme: 'dark' }} />
                </div>
                <div>
                  <label htmlFor="v2-cad-genero" className="v2-rotulo">Gênero</label>
                  <select id="v2-cad-genero" className="v2-campo" value={gender} onChange={(e) => setGender(e.target.value)} style={{ colorScheme: 'dark' }}>
                    <option value="Masculino">Masculino</option>
                    <option value="Feminino">Feminino</option>
                    <option value="Outro">Outro</option>
                  </select>
                </div>
              </div>
              <p className="v2-suave" style={{ margin: 0, fontSize: 13, lineHeight: 1.55 }}>
                Ao criar a conta, você aceita os <a className="v2-link" style={{ fontSize: 13 }} href={TERMOS_URL} target="_blank" rel="noopener noreferrer">Termos de uso</a> e a <a className="v2-link" style={{ fontSize: 13 }} href={PRIVACIDADE_URL} target="_blank" rel="noopener noreferrer">Política de privacidade</a>. Menor de 18 anos: quem aceita é o responsável.
              </p>
              <button type="submit" disabled={isLoading} className="v2-botao v2-botao--principal v2-botao--largo" style={{ height: 56, fontSize: 17 }}>
                {isLoading ? <Loader2 size={20} style={{ animation: 'spin 1s linear infinite' }} /> : mode === 'guest' ? 'Criar conta e entrar' : 'Criar conta'}
              </button>
              {mode === 'signup' && (
                <p className="v2-suave" style={{ margin: 0, textAlign: 'center', fontSize: 13, lineHeight: 1.5 }}>
                  A escola confere o cadastro e libera o acesso. Você recebe o aviso aqui no app.
                </p>
              )}
            </form>
          )}

          {/* ── Esqueci minha senha ── */}
          {mode === 'forgot' && !linkEnviado && (
            <form onSubmit={handleAuth} className="v2-entrar__form">
              <div>
                <label htmlFor="v2-esqueci-email" className="v2-rotulo">E-mail</label>
                <input id="v2-esqueci-email" className="v2-campo" type="email" value={email} autoComplete="email"
                  onChange={(e) => setEmail(e.target.value)} required placeholder="nome@email.com" />
              </div>
              <button type="submit" disabled={isLoading} className="v2-botao v2-botao--principal v2-botao--largo" style={{ height: 56, fontSize: 17 }}>
                {isLoading ? <Loader2 size={20} style={{ animation: 'spin 1s linear infinite' }} /> : 'Enviar link'}
              </button>
            </form>
          )}
          {linkEnviado && (
            <div className="v2-entrar__form" role="status">
              <div className="v2-cartao" style={{ display: 'flex', gap: 12, alignItems: 'flex-start', padding: 16 }}>
                <CheckCircle2 size={22} color="#3DB39B" style={{ flexShrink: 0, marginTop: 2 }} />
                <div>
                  <div style={{ fontSize: 17, fontWeight: 800 }}>Link enviado</div>
                  <p className="v2-suave" style={{ margin: '4px 0 0', fontSize: 14, lineHeight: 1.5 }}>
                    Mandamos para {email}. Abra o e-mail e toque no link. Se não aparecer em 2 minutos, olhe a caixa de spam.
                  </p>
                </div>
              </div>
              <button type="button" className="v2-botao v2-botao--largo" style={{ height: 52 }} disabled={isLoading}
                onClick={(e) => { setSuccessMsg(null); handleAuth(e as unknown as React.FormEvent); }}>Não chegou? Enviar de novo</button>
              <button type="button" className="v2-botao v2-botao--principal v2-botao--largo" style={{ height: 56, fontSize: 17 }} onClick={() => irPara('login')}>Voltar para Entrar</button>
            </div>
          )}

          {successMsg && mode !== 'forgot' && (
            <div role="status" className="v2-entrar__aviso v2-entrar__aviso--ok"><CheckCircle2 size={18} style={{ flexShrink: 0 }} /><span>{successMsg}</span></div>
          )}
        </div>
      </div>
    </div>
  );
};

export default LoginScreen;
