import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { X, Volume2, ChevronLeft, ChevronRight, Check, Eye, RotateCcw } from 'lucide-react';
import { UserSession } from '../../types';
import { fredVocabApi, VocabResultado } from '../../services/fredVocabApi';
import { VocabEntry, VocabLesson, VocabPalavra, VocabQuiz, completarFiguras, indiceDeFiguras, VOCAB_XP } from '../../vocab';
import { Figura, Destaque } from './VocabLesson';
import { audioDoTexto } from '../../services/geminiService';
import { sons } from '../../services/sons';
import { showToast } from '../../components/Toast';
import { tracker } from '../../services/tracker';

// ════════════════════════════════════════════════════════════════
// FRED EXPLICA · VOCABULÁRIO — a aula de verdade (v2, 30/12)
// ────────────────────────────────────────────────────────────────
// 1. Abertura: o gancho do Fred e quantas palavras vêm.
// 2. Uma palavra por vez: figura (quando faz sentido), áudio, tradução
//    escondida até tocar, frase de exemplo e a dica do Fred.
// 3. Combinações e falsos amigos, quando a aula tem.
// 4. Prática com as mesmas palavras (não vale nota): qual é a palavra,
//    ouça e toque, complete a frase.
// 5. Quiz final de 5 perguntas, corrigido NO SERVIDOR: 60% passa e dá
//    +40 XP na primeira vez, dentro do teto do dia.
// A aula é gerada uma vez por tema; o primeiro aluno espera ~1 min.
// ════════════════════════════════════════════════════════════════

type Pagina =
  | { t: 'abertura' } | { t: 'palavra'; i: number } | { t: 'extras' }
  | { t: 'pratica'; i: number } | { t: 'quiz'; i: number } | { t: 'resultado' };
// Em celular baixo, o retorno da prática nascia atrás do botão fixo do
// rodapé: ao aparecer, ele rola até ficar visível (scroll-margin no CSS).
const rolarParaVer = (el: HTMLElement | null) => {
  if (!el) return;
  const calmo = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  el.scrollIntoView({ block: 'nearest', behavior: calmo ? 'auto' : 'smooth' });
};

type Rodada = { tipo: 'figura' | 'ouvir-fig' | 'ouvir' | 'frase'; alvo: VocabPalavra; opcoes: VocabPalavra[] };

const embaralha = <T,>(a: T[]) => a.map(v => [Math.random(), v] as const).sort((x, y) => x[0] - y[0]).map(v => v[1]);

// Voz da Freedom (Gemini, a mesma dos exercícios), guardada no banco de
// áudios: gerada uma vez para a escola toda e depois toca na hora, igual
// em qualquer aparelho (decisão do Matheus, 02/01/2027; antes usava a voz
// do aparelho, que em alguns celulares soa robótica). A voz do aparelho
// fica de reserva, para quando o áudio não vier (sem internet ou sem IA).
let vozIngles: SpeechSynthesisVoice | null | undefined;
const temVozIngles = () => {
  try {
    if (vozIngles === undefined || vozIngles === null) vozIngles = speechSynthesis.getVoices().find(v => /^en(-|_|$)/i.test(v.lang)) || null;
    return !!vozIngles;
  } catch { return false; }
};
const vozDoAparelho = (texto: string) => {
  if (!temVozIngles()) return false;
  try {
    const u = new SpeechSynthesisUtterance(texto);
    u.lang = 'en-US'; u.rate = 0.9; if (vozIngles) u.voice = vozIngles;
    speechSynthesis.cancel(); speechSynthesis.speak(u);
    return true;
  } catch { return false; }
};
const vozFreedom = (texto: string) => audioDoTexto(texto, 'Female', 'American');
const ouvir = async (texto: string) => {
  try {
    const url = await vozFreedom(texto);
    if (url) { await new Audio(url).play(); return; }
  } catch { /* cai para a voz do aparelho */ }
  if (!vozDoAparelho(texto)) showToast('Não consegui tocar o áudio agora.', 'error');
};

// Frase com a palavra trocada por "_____" (para o "Complete a frase").
const lacuna = (p: VocabPalavra) => {
  const en = p.en.toLowerCase();
  const base = en.split(' ')[0].slice(0, Math.max(3, en.length - 2));
  const i = p.ex.toLowerCase().indexOf(base);
  if (i < 0) return null;
  let f = i + base.length;
  while (f < p.ex.length && /[a-zA-Z'-]/.test(p.ex[f])) f++;
  if (p.en.includes(' ')) { const ult = p.en.split(' ').slice(-1)[0].toLowerCase(); const k = p.ex.toLowerCase().indexOf(ult, i); if (k >= 0) f = Math.max(f, k + ult.length); }
  return p.ex.slice(0, i) + '_____' + p.ex.slice(f);
};

const montarPratica = (palavras: VocabPalavra[]): Rodada[] => {
  if (palavras.length < 4) return [];
  const comFig = palavras.filter(p => p.img || p.cor || p.rotulo);
  const comFrase = palavras.filter(p => lacuna(p));
  const opcoesDe = (alvo: VocabPalavra, base: VocabPalavra[]) => embaralha([alvo, ...embaralha(base.filter(p => p !== alvo)).slice(0, 3)]);
  const rodadas: Rodada[] = [];
  const usadas = new Set<VocabPalavra>();
  const pegar = (lista: VocabPalavra[]) => embaralha(lista.filter(p => !usadas.has(p)))[0];
  const add = (tipo: Rodada['tipo'], lista: VocabPalavra[], base: VocabPalavra[]) => {
    const alvo = pegar(lista);
    if (!alvo) return;
    usadas.add(alvo);
    rodadas.push({ tipo, alvo, opcoes: opcoesDe(alvo, base) });
  };
  if (comFig.length >= 4) { add('figura', comFig, palavras); add('figura', comFig, palavras); add('ouvir-fig', comFig, comFig); }
  add('ouvir', palavras, palavras);
  add('frase', comFrase, palavras); add('frase', comFrase, palavras);
  if (rodadas.length < 6) add('ouvir', palavras, palavras);
  if (rodadas.length < 6) add('frase', comFrase, palavras);
  return rodadas.slice(0, 6);
};

interface Props {
  user: UserSession;
  entry: VocabEntry;
  onBack: () => void;
  /** Aberta pelo Step da Jornada: o fim oferece o exercício do Step. */
  onStartJourneyExercise?: () => Promise<boolean>;
  backOverride?: React.MutableRefObject<(() => boolean) | null>;
}

const VocabLessonScreen: React.FC<Props> = ({ user, entry, onBack, onStartJourneyExercise, backOverride }) => {
  const [estado, setEstado] = useState<'carregando' | 'gerando' | 'pronta' | 'falhou'>('carregando');
  const [erro, setErro] = useState('');
  const [aula, setAula] = useState<VocabLesson | null>(null);
  const [jaConcluida, setJaConcluida] = useState(false);
  const [pag, setPag] = useState<Pagina>({ t: 'abertura' });
  const [verPt, setVerPt] = useState(false);
  const [escolhaPratica, setEscolhaPratica] = useState<VocabPalavra | null>(null);
  const [respostas, setRespostas] = useState<(number | null)[]>([]);
  const [resultado, setResultado] = useState<VocabResultado | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [indo, setIndo] = useState(false);
  const seguidas = useRef(0);
  const topo = useRef<HTMLDivElement>(null);

  // Carrega; enquanto o servidor gera, pergunta de novo a cada 4 s.
  useEffect(() => {
    let vivo = true, timer: number | undefined;
    const pedir = async (vez: number) => {
      try {
        const r = await fredVocabApi.get(entry.id);
        if (!vivo) return;
        if (r.status === 'ready') {
          const mapa = await indiceDeFiguras();
          if (!vivo) return;
          setAula(completarFiguras(r.lesson, mapa));
          setJaConcluida(!!r.progress?.completedAt);
          setEstado('pronta');
          tracker.event('vocab_aula_aberta');
        } else if (r.status === 'generating') {
          setEstado('gerando');
          if (vez < 60) timer = window.setTimeout(() => pedir(vez + 1), 4000);
          else { setEstado('falhou'); setErro('O Fred está demorando mais que o normal. Tente de novo daqui a pouco.'); }
        } else { setEstado('falhou'); setErro(r.error); }
      } catch (e) {
        if (!vivo) return;
        setEstado('falhou'); setErro(e instanceof Error ? e.message : 'Não consegui abrir a aula.');
      }
    };
    pedir(0);
    return () => { vivo = false; if (timer) clearTimeout(timer); };
  }, [entry.id]);

  const pratica = useMemo(() => (aula ? montarPratica(aula.palavras) : []), [aula]);
  const temExtras = !!aula && (aula.combinacoes.length > 0 || aula.falsosAmigos.length > 0);
  const total = aula ? aula.palavras.length : 0;

  // Ordem das páginas, para o "voltar" e a barra de progresso.
  const ordem = useMemo<Pagina[]>(() => {
    if (!aula) return [];
    return [
      { t: 'abertura' },
      ...aula.palavras.map((_, i) => ({ t: 'palavra', i }) as Pagina),
      ...(temExtras ? [{ t: 'extras' } as Pagina] : []),
      ...pratica.map((_, i) => ({ t: 'pratica', i }) as Pagina),
      ...aula.finalQuiz.map((_, i) => ({ t: 'quiz', i }) as Pagina),
      { t: 'resultado' },
    ];
  }, [aula, temExtras, pratica]);
  const posicao = ordem.findIndex(p => JSON.stringify(p) === JSON.stringify(pag));

  const ir = useCallback((p: Pagina) => {
    setPag(p); setVerPt(false); setEscolhaPratica(null);
    topo.current?.scrollIntoView({ block: 'start' });
    window.scrollTo({ top: 0 });
  }, []);
  const avancar = () => { const prox = ordem[posicao + 1]; if (prox) ir(prox); };

  // Voltar do celular: uma página para trás (no quiz e no resultado, sai).
  useEffect(() => {
    if (!backOverride) return;
    backOverride.current = () => {
      if (pag.t === 'abertura' || pag.t === 'quiz' || pag.t === 'resultado' || posicao <= 0) return false;
      ir(ordem[posicao - 1]);
      return true;
    };
    return () => { backOverride.current = null; };
  }, [backOverride, pag, posicao, ordem, ir]);

  // Deixa pronto o áudio da palavra desta página e da próxima: quando o
  // aluno toca (ou chega a rodada de ouvir), o som sai na hora. Só a
  // palavra, que toca de novo na prática; a frase de exemplo gera no clique.
  useEffect(() => {
    if (!aula || pag.t !== 'palavra') return;
    [aula.palavras[pag.i], aula.palavras[pag.i + 1]].forEach(p => { if (p?.en) vozFreedom(p.en).catch(() => {}); });
  }, [aula, pag]);

  // Toca a palavra quando a rodada é de ouvir.
  useEffect(() => {
    if (pag.t !== 'pratica') return;
    const r = pratica[pag.i];
    if (r && (r.tipo === 'ouvir' || r.tipo === 'ouvir-fig')) { const t = setTimeout(() => ouvir(r.alvo.en), 350); return () => clearTimeout(t); }
  }, [pag, pratica]);

  const enviarQuiz = async (lista: (number | null)[]) => {
    if (!aula) return;
    setEnviando(true);
    try {
      const r = await fredVocabApi.complete(entry.id, lista.map(v => (v === null ? -1 : v)));
      setResultado(r);
      if (r.passed) setJaConcluida(true);
      sons.fim(r.pct);
      tracker.event(r.passed ? 'vocab_quiz_passou' : 'vocab_quiz_nao_passou');
      ir({ t: 'resultado' });
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Não consegui corrigir agora. Tente de novo.', 'error', 6000);
    } finally { setEnviando(false); }
  };

  const refazerQuiz = () => { setRespostas([]); setResultado(null); seguidas.current = 0; ir({ t: 'quiz', i: 0 }); };

  const progresso = ordem.length > 1 ? Math.max(0, posicao) / (ordem.length - 1) : 0;
  const cabecalho = (
    <header className="v2-ex__topo" ref={topo}>
      <button type="button" className="v2-redondo" aria-label="Sair da aula" onClick={onBack}><X size={20} /></button>
      <div className="v2-ex__progresso" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progresso * 100)}><span style={{ width: `${progresso * 100}%` }} /></div>
      {pag.t === 'palavra' && <span className="v2-ex__conta">{pag.i + 1}/{total}</span>}
    </header>
  );

  // ── Estados de carregamento ──
  if (estado !== 'pronta' || !aula) {
    return (
      <div className="v2 v2-ex v2-vocab">
        {cabecalho}
        <div className="v2-cartao v2-vazio" style={{ marginTop: 24 }}>
          <img src={estado === 'falhou' ? '/fred/fred-ops.webp' : '/fred/fred-professor.webp'} alt="" />
          <strong>{estado === 'falhou' ? 'Não deu para abrir a aula' : estado === 'gerando' ? 'O Fred está preparando esta aula' : 'Abrindo a aula'}</strong>
          <p>{estado === 'falhou' ? erro : estado === 'gerando' ? `É a primeira vez que alguém abre "${entry.theme}". Leva cerca de um minuto, e depois fica pronta para todo mundo.` : entry.theme}</p>
          {estado !== 'falhou' ? <span className="v2-girando" style={{ width: 28, height: 28, marginTop: 8 }} /> : <button type="button" className="v2-botao" style={{ marginTop: 8 }} onClick={onBack}>Voltar</button>}
        </div>
      </div>
    );
  }

  // ── Abertura ──
  if (pag.t === 'abertura') {
    const comFig = aula.palavras.filter(p => p.img).slice(0, 4);
    return (
      <div className="v2 v2-ex v2-vocab">
        {cabecalho}
        <p className="v2-ex__rotulo">Fred explica: vocabulário, nível {entry.level}</p>
        <div className="v2-vocab-abre">
          {comFig.length > 0 && (
            <div className="v2-vocab-abre__figs" aria-hidden="true">{comFig.map((p, k) => <Figura key={k} p={p} tamanho={88} />)}</div>
          )}
          <h1 className="v2-vocab-abre__titulo" lang="en">{aula.theme}</h1>
          {aula.pt && <p className="v2-vocab-abre__pt">{aula.pt}</p>}
          <div className="v2-vocab__dica" style={{ marginTop: 6 }}>
            <img src="/fred/fred-perfil-rosto.webp" alt="" />
            <p>{aula.hook}</p>
          </div>
          <ul className="v2-vocab-abre__lista">
            <li><strong>{total}</strong> palavras, uma por vez, com áudio</li>
            {pratica.length > 0 && <li><strong>{pratica.length}</strong> exercícios rápidos com elas</li>}
            <li>Quiz de <strong>{aula.finalQuiz.length}</strong> perguntas: {jaConcluida ? 'você já concluiu esta aula' : `+${VOCAB_XP} XP se acertar 60%`}</li>
          </ul>
        </div>
        <div className="v2-vocab__rodape">
          <button type="button" className="v2-botao v2-botao--principal" style={{ flex: 1 }} onClick={avancar}>Começar</button>
        </div>
      </div>
    );
  }

  // ── Palavra ──
  if (pag.t === 'palavra') {
    const p = aula.palavras[pag.i];
    return (
      <div className="v2 v2-ex v2-vocab">
        {cabecalho}
        <p className="v2-ex__rotulo">{aula.theme}{aula.pt ? `, ${aula.pt}` : ''}</p>
        <article className="v2-vocab__cartao" aria-live="polite">
          {(p.img || p.cor || p.rotulo) && <div className="v2-vocab__palco"><Figura p={p as any} /></div>}
          <div className="v2-vocab__palavra">
            <h1 lang="en">{p.en}</h1>
            <button type="button" className="v2-vocab__ouvir" onClick={() => ouvir(p.en)} aria-label={`Ouvir ${p.en}`}><Volume2 size={22} /></button>
          </div>
          <button type="button" className={`v2-vocab__traducao${verPt ? ' v2-vocab__traducao--aberta' : ''}`} onClick={() => setVerPt(true)} aria-expanded={verPt}>
            {verPt ? p.pt : <><Eye size={16} /> Toque para ver a tradução</>}
          </button>
          <p className="v2-vocab__exemplo" lang="en">
            <button type="button" className="v2-vocab__ouvir v2-vocab__ouvir--mini" onClick={() => ouvir(p.ex)} aria-label="Ouvir a frase"><Volume2 size={16} /></button>
            <span><Destaque frase={p.ex} palavra={p.en} /></span>
          </p>
          {p.dica && (
            <div className="v2-vocab__dica">
              <img src="/fred/fred-perfil-rosto.webp" alt="" />
              <p><strong>Dica do Fred</strong>{p.dica}</p>
            </div>
          )}
        </article>
        <div className="v2-vocab__rodape">
          <button type="button" className="v2-botao" onClick={() => ir(ordem[posicao - 1])} aria-label="Voltar"><ChevronLeft size={20} /></button>
          <button type="button" className="v2-botao v2-botao--principal" style={{ flex: 1 }} onClick={avancar}>
            {pag.i < total - 1 ? <>Próxima palavra <ChevronRight size={20} /></> : 'Continuar'}
          </button>
        </div>
      </div>
    );
  }

  // ── Combinações e falsos amigos ──
  if (pag.t === 'extras') {
    return (
      <div className="v2 v2-ex v2-vocab">
        {cabecalho}
        {aula.combinacoes.length > 0 && (
          <>
            <p className="v2-ex__rotulo">Combinações que caem na conversa</p>
            <ul className="v2-vocab-extra">
              {aula.combinacoes.map((c, k) => (
                <li key={k} className="v2-vocab-extra__item">
                  <button type="button" className="v2-vocab__ouvir v2-vocab__ouvir--mini" onClick={() => ouvir(c.en)} aria-label={`Ouvir ${c.en}`}><Volume2 size={16} /></button>
                  <span><strong lang="en">{c.en}</strong><span>{c.pt}</span></span>
                </li>
              ))}
            </ul>
          </>
        )}
        {aula.falsosAmigos.length > 0 && (
          <>
            <p className="v2-ex__rotulo">Falsos amigos</p>
            <ul className="v2-vocab-extra">
              {aula.falsosAmigos.map((f, k) => (
                <li key={k} className="v2-vocab-extra__item v2-vocab-extra__item--falso">
                  <span><strong lang="en">{f.en}</strong><span>Parece "{f.pareceMas}", mas é {f.significa}.</span></span>
                </li>
              ))}
            </ul>
          </>
        )}
        <div className="v2-vocab__rodape">
          <button type="button" className="v2-botao" onClick={() => ir(ordem[posicao - 1])} aria-label="Voltar"><ChevronLeft size={20} /></button>
          <button type="button" className="v2-botao v2-botao--principal" style={{ flex: 1 }} onClick={avancar}>Praticar as palavras</button>
        </div>
      </div>
    );
  }

  // ── Prática (não vale nota) ──
  if (pag.t === 'pratica') {
    const r = pratica[pag.i];
    const respondeu = escolhaPratica !== null;
    const acertou = escolhaPratica === r.alvo;
    const escolher = (p: VocabPalavra) => {
      if (respondeu) return;
      setEscolhaPratica(p);
      if (p === r.alvo) { seguidas.current += 1; sons.acerto(seguidas.current); } else { seguidas.current = 0; sons.erro(); }
    };
    const estadoDe = (p: VocabPalavra) => (!respondeu ? '' : p === r.alvo ? ' v2-ex__opcao--certa' : p === escolhaPratica ? ' v2-ex__opcao--errada' : ' v2-ex__opcao--apagada');
    const rotulo = r.tipo === 'figura' ? 'Qual é a palavra?' : r.tipo === 'ouvir-fig' ? 'Ouça e toque na figura certa' : r.tipo === 'ouvir' ? 'Ouça e escolha a palavra' : 'Complete a frase';
    return (
      <div className="v2 v2-ex v2-vocab">
        {cabecalho}
        <p className="v2-ex__rotulo">{rotulo}</p>
        {r.tipo === 'figura' && <div className="v2-vocab__palco v2-vocab__palco--ex"><Figura p={r.alvo as any} tamanho={190} /></div>}
        {(r.tipo === 'ouvir' || r.tipo === 'ouvir-fig') && (
          <button type="button" className="v2-vocab__ouvir-grande" onClick={() => ouvir(r.alvo.en)} aria-label="Ouvir de novo">
            <Volume2 size={34} /><span>Toque para ouvir de novo</span>
          </button>
        )}
        {r.tipo === 'frase' && (
          <div className="v2-cartao" style={{ padding: 18, marginBottom: 6 }}>
            <p className="v2-ex__enunciado" lang="en" style={{ fontSize: 22 }}>{respondeu ? r.alvo.ex : lacuna(r.alvo)}</p>
            <p className="v2-suave" style={{ margin: '10px 0 0', fontSize: 14, fontWeight: 600 }}>Dica: {r.alvo.pt}</p>
          </div>
        )}
        {r.tipo === 'ouvir-fig' ? (
          <ul className="v2-vocab__grade-fig">
            {r.opcoes.map((p, k) => (
              <li key={k}>
                <button type="button" className={`v2-vocab__opcao-fig${estadoDe(p)}`} disabled={respondeu} onClick={() => escolher(p)} aria-label={respondeu ? p.en : `Opção ${k + 1}`}>
                  <Figura p={p as any} tamanho={100} />
                  {respondeu && <span lang="en">{p.en}</span>}
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <ul className="v2-ex__opcoes">
            {r.opcoes.map((p, k) => (
              <li key={k}>
                <button type="button" className={`v2-ex__opcao${estadoDe(p)}`} disabled={respondeu} onClick={() => escolher(p)} lang="en">
                  <span className="v2-ex__radio" aria-hidden="true">{respondeu && p === r.alvo ? <Check size={16} strokeWidth={3} /> : respondeu && p === escolhaPratica ? <X size={16} strokeWidth={3} /> : null}</span>
                  <span>{p.en}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {respondeu && (
          <div ref={rolarParaVer} className={`v2-cartao v2-vocab__retorno ${acertou ? 'v2-vocab__retorno--certo' : 'v2-vocab__retorno--errado'}`} role="status">
            <img src={acertou ? '/fred/fred-joinha.webp' : '/fred/fred-ops.webp'} alt="" />
            <div><strong>{acertou ? 'Isso!' : 'Quase'}</strong><p><span lang="en">{r.alvo.en}</span> = {r.alvo.pt}</p></div>
            <button type="button" className="v2-vocab__ouvir v2-vocab__ouvir--mini" onClick={() => ouvir(r.alvo.en)} aria-label={`Ouvir ${r.alvo.en}`}><Volume2 size={16} /></button>
          </div>
        )}
        <div className="v2-vocab__rodape">
          <button type="button" className="v2-botao v2-botao--principal" style={{ flex: 1 }} disabled={!respondeu} onClick={avancar}>
            {pag.i < pratica.length - 1 ? 'Próximo' : 'Ir para o quiz'}
          </button>
        </div>
      </div>
    );
  }

  // ── Quiz final (vale XP) ──
  if (pag.t === 'quiz') {
    const q: VocabQuiz = aula.finalQuiz[pag.i];
    const escolhida = respostas[pag.i] ?? null;
    const respondida = escolhida !== null;
    const ultima = pag.i === aula.finalQuiz.length - 1;
    const responder = (k: number) => {
      if (respondida) return;
      const lista = [...respostas]; lista[pag.i] = k; setRespostas(lista);
      if (k === q.correctIndex) { seguidas.current += 1; sons.acerto(seguidas.current); } else { seguidas.current = 0; sons.erro(); }
    };
    return (
      <div className="v2 v2-ex v2-vocab">
        {cabecalho}
        <p className="v2-ex__rotulo">Quiz final, pergunta {pag.i + 1} de {aula.finalQuiz.length}</p>
        <div className="v2-aula__questao">
          <p className="v2-ex__enunciado">{q.question}</p>
          <ul className="v2-ex__opcoes">
            {q.options.map((opt, k) => {
              const certa = k === q.correctIndex, marcada = k === escolhida;
              const est = !respondida ? '' : certa ? ' v2-ex__opcao--certa' : marcada ? ' v2-ex__opcao--errada' : ' v2-ex__opcao--apagada';
              return (
                <li key={k}>
                  <button type="button" disabled={respondida} onClick={() => responder(k)} className={`v2-ex__opcao${est}`}>
                    <span className="v2-ex__radio" aria-hidden="true">{respondida && certa ? <Check size={16} strokeWidth={3} /> : respondida && marcada ? <X size={16} strokeWidth={3} /> : null}</span>
                    <span style={{ flex: 1 }}>{opt}</span>
                  </button>
                </li>
              );
            })}
          </ul>
          {respondida && (
            <p className={`v2-aula__retorno ${escolhida === q.correctIndex ? 'v2-aula__retorno--certo' : 'v2-aula__retorno--errado'}`} role="status">
              <strong>{escolhida === q.correctIndex ? 'Isso! ' : 'Quase. '}</strong>{q.explanation || `A certa era "${q.options[q.correctIndex]}".`}
            </p>
          )}
        </div>
        <div className="v2-vocab__rodape">
          <button type="button" className="v2-botao v2-botao--principal" style={{ flex: 1 }} disabled={!respondida || enviando}
            onClick={() => (ultima ? enviarQuiz(respostas) : avancar())}>
            {enviando ? <span className="v2-girando v2-girando--escuro" style={{ width: 20, height: 20 }} /> : ultima ? 'Ver meu resultado' : 'Próxima pergunta'}
          </button>
        </div>
      </div>
    );
  }

  // ── Resultado ──
  const r = resultado;
  const passou = !!r?.passed;
  return (
    <div className="v2 v2-ex v2-vocab">
      {cabecalho}
      <div className="v2-vocab-fim">
        <img src={passou ? (r!.pct === 100 ? '/fred/fred-idolo.webp' : '/fred/fred-vibrando.webp') : '/fred/fred-motivado.webp'} alt="" className="v2-vocab-fim__fred" />
        <p className="v2-vocab-fim__nota">{r ? `${r.score} de ${r.total}` : ''}</p>
        <h1 className="v2-vocab-fim__titulo">{passou ? 'Palavras na bagagem!' : 'Quase lá'}</h1>
        <p className="v2-vocab-fim__texto">
          {!r ? '' : passou
            ? (r.xpGained > 0 ? `+${r.xpGained} XP. ${r.dailyCapped ? 'Parte do XP passou do máximo do dia.' : ''}` : r.alreadyCompleted ? 'Você já tinha concluído esta aula; o XP conta só na primeira vez.' : 'Você atingiu o máximo de XP do dia.')
            : `Precisa de 60% para concluir (você fez ${r.pct}%). Revise as palavras e tente o quiz de novo.`}
        </p>
      </div>
      <div className="v2-vocab__rodape v2-vocab__rodape--coluna">
        {!passou && <button type="button" className="v2-botao v2-botao--principal" onClick={refazerQuiz}><RotateCcw size={18} /> Refazer o quiz</button>}
        {passou && onStartJourneyExercise && (
          <button type="button" className="v2-botao v2-botao--principal" disabled={indo}
            onClick={async () => { setIndo(true); const ok = await onStartJourneyExercise(); if (!ok) setIndo(false); }}>
            Fazer o exercício do step
          </button>
        )}
        {!passou && <button type="button" className="v2-botao" onClick={() => ir({ t: 'palavra', i: 0 })}>Rever as palavras</button>}
        <button type="button" className={passou && !onStartJourneyExercise ? 'v2-botao v2-botao--principal' : 'v2-botao'} onClick={onBack}>Voltar</button>
      </div>
    </div>
  );
};

export default VocabLessonScreen;
