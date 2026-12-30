import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronRight, ChevronLeft, BarChart3, Shield, Check } from 'lucide-react';
import { Level, Theme, UserSession, VoiceAccent, VoiceGender } from '../types';
import { TOPICS } from '../constants';
import { getDailyAllowance, getDailyUsage } from '../dailyLimit';
import { PLACEMENT_SKILL_KEYS, LEVEL_INDEX } from '../journeys';
import FreedomIcon from './FreedomIcon';

// ════════════════════════════════════════════════════════════════
// Praticar da v2 (telas "Praticar" e "Praticar: assunto", 17/12, e a
// versão para computador de 28/12).
// Passo 1: nível + as 6 habilidades. Passo 2: o assunto (texto livre
// ou tópicos da lista), e voz/sotaque quando o exercício tem áudio.
// Quem gera o exercício continua sendo o App (handleStart), com as
// mesmas travas da v1: limite diário, clique repetido, conta visitante.
// ════════════════════════════════════════════════════════════════

interface PracticeScreenProps {
  user: UserSession;
  isAdmin: boolean;
  onStart: (level: Level, theme: Theme, subTopic: string, voiceGender?: VoiceGender, voiceAccent?: VoiceAccent) => Promise<boolean> | void;
  onOpenFredExplains: () => void;
  onStartPlacement: () => void;
  onOpenAdmin: () => void;
  onBuyExtra: () => void;
  // O botão voltar do celular, no passo 2, volta para as habilidades.
  backOverride: React.MutableRefObject<(() => boolean) | null>;
  initialLevel?: Level | null;
  initialTheme?: Theme | null;
}

const NIVEIS: Level[] = [Level.A1, Level.A2, Level.B1, Level.B2, Level.C1];

const HABILIDADES: { theme: Theme; nome: string; sub: string; icon: React.ReactNode; pergunta: string; ajuda: string }[] = [
  { theme: Theme.Grammar, nome: 'Gramática', sub: 'Regras com exemplos', icon: <FreedomIcon nome="gramatica" tamanho={30} />,
    pergunta: 'Qual ponto de gramática você quer treinar?', ajuda: 'O Fred monta as questões e explica cada resposta.' },
  { theme: Theme.Vocabulary, nome: 'Vocabulário', sub: 'Palavras por tema', icon: <FreedomIcon nome="flashcards" tamanho={30} />,
    pergunta: 'Que vocabulário você quer aprender?', ajuda: 'O Fred escolhe as palavras do tema no seu nível.' },
  { theme: Theme.Reading, nome: 'Leitura', sub: 'Textos curtos', icon: <FreedomIcon nome="livro" tamanho={30} />,
    pergunta: 'Sobre o que você quer ler?', ajuda: 'O Fred escreve o texto e as perguntas sobre o que você escolher, usando a gramática do seu nível.' },
  { theme: Theme.Listening, nome: 'Listening', sub: 'Áudios com 4 sotaques', icon: <FreedomIcon nome="fone" tamanho={30} />,
    pergunta: 'Sobre o que você quer ouvir?', ajuda: 'O Fred cria o áudio e as perguntas sobre o que você escrever, usando a gramática do seu nível.' },
  { theme: Theme.Writing, nome: 'Escrita', sub: 'Correção comentada', icon: <FreedomIcon nome="lapis" tamanho={30} />,
    pergunta: 'Sobre o que você quer escrever?', ajuda: 'Você escreve e o Fred corrige, explicando cada ajuste.' },
  { theme: Theme.Business, nome: 'Business', sub: 'Inglês para o trabalho', icon: <FreedomIcon nome="maleta" tamanho={30} />,
    pergunta: 'Qual situação de trabalho você quer praticar?', ajuda: 'Situações reais de escritório: e-mails, reuniões, telefone e clientes.' },
];

const VOZES: { id: VoiceGender; label: string }[] = [{ id: 'Female', label: 'Feminina' }, { id: 'Male', label: 'Masculina' }];
const SOTAQUES: { id: VoiceAccent; label: string }[] = [
  { id: 'American', label: 'Americano' }, { id: 'British', label: 'Britânico' },
  { id: 'Australian', label: 'Australiano' }, { id: 'Indian', label: 'Indiano' },
];
const MULTI = new Set<Theme>([Theme.Reading, Theme.Listening, Theme.Writing]);
const COM_VOZ = new Set<Theme>([Theme.Listening, Theme.Reading, Theme.Business]);
const CHIPS_INICIAIS = 8;

// Nível que a tela abre: o último que o aluno usou aqui; senão o do
// nivelamento; senão A1.
export const nivelInicial = (user: UserSession, initial?: Level | null): Level => {
  if (initial) return initial;
  try {
    const salvo = localStorage.getItem(`v2_nivel_${user.userId}`) as Level | null;
    if (salvo && NIVEIS.includes(salvo)) return salvo;
  } catch { /* navegador sem armazenamento */ }
  // Do nivelamento: o menor nível entre as habilidades já testadas.
  const pr = (user.gamification?.placementResults || {}) as Record<string, { level?: Level } | undefined>;
  const testados = PLACEMENT_SKILL_KEYS.map(k => pr[k]?.level).filter((l): l is Level => !!l && NIVEIS.includes(l));
  if (testados.length) return testados.reduce((a, b) => (LEVEL_INDEX[b] < LEVEL_INDEX[a] ? b : a));
  const legado = (user.gamification as any)?.lastPlacementLevel as Level | undefined;
  if (legado && NIVEIS.includes(legado)) return legado;
  return Level.A1;
};

const PracticeScreen: React.FC<PracticeScreenProps> = ({
  user, isAdmin, onStart, onOpenFredExplains, onStartPlacement, onOpenAdmin, onBuyExtra, backOverride, initialLevel, initialTheme,
}) => {
  const [nivel, setNivel] = useState<Level>(() => nivelInicial(user, initialLevel));
  const [tema, setTema] = useState<Theme | null>(initialTheme || null);
  const [livre, setLivre] = useState('');
  const [escolhidos, setEscolhidos] = useState<string[]>([]);
  const [verTodos, setVerTodos] = useState(false);
  const [voz, setVoz] = useState<VoiceGender>('Female');
  const [sotaque, setSotaque] = useState<VoiceAccent>('American');
  const [comecando, setComecando] = useState(false);
  const travaRef = useRef(false);

  const g = user.gamification;
  const permitidos = getDailyAllowance(g);
  const feitos = getDailyUsage(g);
  const restam = Math.max(0, permitidos - feitos);
  const semLimite = !!g.isPro;
  const limiteAtingido = !semLimite && restam <= 0;

  useEffect(() => {
    try { localStorage.setItem(`v2_nivel_${user.userId}`, nivel); } catch { /* sem armazenamento */ }
  }, [nivel, user.userId]);

  // Passo 2 aberto: o voltar do celular fecha o passo em vez de ir ao Início.
  useEffect(() => {
    if (!tema) return;
    backOverride.current = () => { setTema(null); return true; };
    return () => { backOverride.current = null; };
  }, [tema, backOverride]);

  // Trocar de habilidade ou nível limpa o assunto.
  useEffect(() => { setLivre(''); setEscolhidos([]); setVerTodos(false); }, [tema, nivel]);

  const hab = HABILIDADES.find(h => h.theme === tema) || null;
  const topicos = useMemo(() => (tema ? TOPICS[nivel]?.[tema] || [] : []), [nivel, tema]);
  const multi = !!tema && MULTI.has(tema);
  const assunto = livre.trim() || escolhidos.join(', ');
  const podeComecar = livre.trim().length > 2 || escolhidos.length > 0;

  const alternar = (t: string) => {
    setLivre('');
    setEscolhidos(atual => {
      if (atual.includes(t)) return atual.filter(x => x !== t);
      if (!multi) return [t];
      return atual.length >= 2 ? atual : [...atual, t];
    });
  };

  const comecar = async () => {
    if (!tema || !podeComecar || travaRef.current) return;
    if (limiteAtingido) { onBuyExtra(); return; }
    travaRef.current = true;
    setComecando(true);
    const ok = await onStart(nivel, tema, assunto, voz, sotaque);
    if (ok === false) { travaRef.current = false; setComecando(false); }
  };

  const avisoLimite = semLimite
    ? 'Sua conta não tem limite diário de exercícios.'
    : limiteAtingido
      ? `Você já fez os ${permitidos} exercícios de hoje (Praticar e Jornada).`
      : `Você ainda pode fazer ${restam} ${restam === 1 ? 'exercício' : 'exercícios'} hoje (Praticar e Jornada).`;

  // ── Passo 2: assunto ─────────────────────────────────────────
  if (tema && hab) {
    const lista = verTodos ? topicos : topicos.slice(0, CHIPS_INICIAIS);
    return (
      <main className="v2 v2-tela v2-pratica">
        <header style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <button type="button" className="v2-redondo" aria-label="Voltar para as habilidades" onClick={() => setTema(null)}><ChevronLeft size={22} /></button>
          <div style={{ minWidth: 0 }}>
            <h1 className="v2-titulo" style={{ fontSize: 26 }}>{hab.nome}</h1>
            <p className="v2-suave" style={{ margin: '2px 0 0', fontSize: 15, fontWeight: 500 }}>Nível {nivel}</p>
          </div>
        </header>

        <div className="v2-pratica__assunto">
          <section className="v2-cartao" style={{ padding: 16 }}>
            <label htmlFor="v2-assunto-livre" style={{ display: 'block', fontSize: 17, fontWeight: 800 }}>{hab.pergunta}</label>
            <input id="v2-assunto-livre" className="v2-campo" style={{ marginTop: 12 }} value={livre} maxLength={120}
              placeholder="Escreva aqui, em português ou inglês"
              onChange={e => { setLivre(e.target.value); if (e.target.value) setEscolhidos([]); }}
              onKeyDown={e => { if (e.key === 'Enter') comecar(); }} />
            <p className="v2-suave" style={{ margin: '10px 0 0', fontSize: 14, lineHeight: 1.5 }}>{hab.ajuda}</p>
          </section>

          {topicos.length > 0 && (
            <section style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <h2 className="v2-secao" style={{ fontSize: 17 }}>Ou escolha {multi ? 'até 2 tópicos' : 'um tópico'}</h2>
              <div role="group" aria-label="Tópicos" style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {lista.map(t => {
                  const on = escolhidos.includes(t);
                  return (
                    <button key={t} type="button" className="v2-chip" aria-pressed={on} onClick={() => alternar(t)}>
                      {on && <Check size={15} strokeWidth={3} />}{t}
                    </button>
                  );
                })}
                {topicos.length > CHIPS_INICIAIS && (
                  <button type="button" className="v2-chip v2-chip--texto" onClick={() => setVerTodos(v => !v)}>
                    {verTodos ? 'Ver menos' : `Ver todos (${topicos.length})`}
                  </button>
                )}
              </div>
            </section>
          )}

          {COM_VOZ.has(tema) && (
            <>
              <section style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <h2 className="v2-secao" style={{ fontSize: 17 }}>Voz</h2>
                <div role="radiogroup" aria-label="Voz" className="v2-opcoes v2-opcoes--2">
                  {VOZES.map(v => <button key={v.id} type="button" role="radio" aria-checked={voz === v.id} className="v2-opcao" onClick={() => setVoz(v.id)}>{v.label}</button>)}
                </div>
              </section>
              <section style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <h2 className="v2-secao" style={{ fontSize: 17 }}>Sotaque</h2>
                <div role="radiogroup" aria-label="Sotaque" className="v2-opcoes v2-opcoes--2">
                  {SOTAQUES.map(s => <button key={s.id} type="button" role="radio" aria-checked={sotaque === s.id} className="v2-opcao" onClick={() => setSotaque(s.id)}>{s.label}</button>)}
                </div>
              </section>
            </>
          )}

          <div className="v2-pratica__rodape">
            {limiteAtingido && <p className="v2-suave" style={{ margin: '0 0 10px', fontSize: 14, textAlign: 'center' }}>{avisoLimite} Dá para liberar mais 8 hoje.</p>}
            <button type="button" className="v2-botao v2-botao--principal v2-botao--largo" style={{ height: 56, fontSize: 17 }}
              disabled={!podeComecar || comecando} onClick={comecar}>
              {comecando ? 'Preparando o exercício…' : limiteAtingido ? 'Liberar mais exercícios' : 'Começar'}
            </button>
          </div>
        </div>
      </main>
    );
  }

  // ── Passo 1: nível e habilidades ─────────────────────────────
  return (
    <main className="v2 v2-tela v2-pratica">
      <header className="v2-pratica__topo">
        <div>
          <h1 className="v2-titulo" style={{ fontSize: 28 }}>Praticar</h1>
          <p className="v2-suave" style={{ margin: '4px 0 0', fontSize: 15, fontWeight: 500 }}>Escolha a habilidade. O assunto quem decide é você.</p>
        </div>
        <div role="radiogroup" aria-label="Nível" className="v2-niveis">
          {NIVEIS.map(n => (
            <button key={n} type="button" role="radio" aria-checked={nivel === n} className="v2-niveis__item" onClick={() => setNivel(n)}>{n}</button>
          ))}
        </div>
      </header>

      <div className="v2-pratica__grade">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div className="v2-habilidades">
            {HABILIDADES.map(h => (
              <button key={h.theme} type="button" className="v2-habilidade" onClick={() => setTema(h.theme)}>
                <span aria-hidden="true" className="v2-habilidade__voxel">{h.icon}</span>
                <span>
                  <span style={{ display: 'block', fontSize: 17, fontWeight: 800 }}>{h.nome}</span>
                  <span className="v2-suave" style={{ display: 'block', fontSize: 14, fontWeight: 500, marginTop: 2 }}>{h.sub}</span>
                </span>
              </button>
            ))}
          </div>
          <p className="v2-suave" style={{ margin: 0, fontSize: 14, fontWeight: 500 }}>
            {avisoLimite}{' '}
            {limiteAtingido && <button type="button" onClick={onBuyExtra} style={{ border: 0, background: 'none', padding: 0, color: 'var(--texto)', font: 'inherit', fontWeight: 700, textDecoration: 'underline', cursor: 'pointer' }}>Liberar mais 8</button>}
          </p>
        </div>

        <div className="v2-pratica__lado">
          <button type="button" className="v2-linha-lista" onClick={onOpenFredExplains}>
            <img src="/fred/fred-perfil-rosto.webp" alt="" style={{ width: 44, height: 44, borderRadius: '50%', background: '#2F8F7F', objectFit: 'cover', flexShrink: 0 }} />
            <span style={{ flex: 1 }}>
              <span style={{ display: 'block', fontSize: 16, fontWeight: 800 }}>Fred explica</span>
              <span className="v2-suave" style={{ display: 'block', fontSize: 13, fontWeight: 500 }}>Gramática sem complicação, do A1 ao C1</span>
            </span>
            <ChevronRight size={20} color="#8F857A" />
          </button>
          <button type="button" className="v2-linha-lista" onClick={onStartPlacement}>
            <span aria-hidden="true" className="v2-habilidade__icone" style={{ borderRadius: '50%', width: 44, height: 44 }}><BarChart3 size={20} /></span>
            <span style={{ flex: 1 }}>
              <span style={{ display: 'block', fontSize: 16, fontWeight: 800 }}>Nivelamento</span>
              <span className="v2-suave" style={{ display: 'block', fontSize: 13, fontWeight: 500 }}>Teste suas habilidades para a Jornada abrir no seu nível</span>
            </span>
            <ChevronRight size={20} color="#8F857A" />
          </button>
          {isAdmin && (
            <button type="button" className="v2-linha-lista" onClick={onOpenAdmin}>
              <span aria-hidden="true" className="v2-habilidade__icone" style={{ borderRadius: '50%', width: 44, height: 44 }}><Shield size={20} /></span>
              <span style={{ flex: 1 }}>
                <span style={{ display: 'block', fontSize: 16, fontWeight: 800 }}>Painel do admin</span>
                <span className="v2-suave" style={{ display: 'block', fontSize: 13, fontWeight: 500 }}>Alunos, acessos e conteúdo</span>
              </span>
              <ChevronRight size={20} color="#8F857A" />
            </button>
          )}
        </div>
      </div>
    </main>
  );
};

export default PracticeScreen;
