import React, { useEffect, useMemo, useState } from 'react';
import { X, Volume2, ChevronLeft, ChevronRight, Check, Eye } from 'lucide-react';
import FreedomIcon from '../FreedomIcon';

// ════════════════════════════════════════════════════════════════
// FRED EXPLICA · VOCABULÁRIO (protótipo para aprovação, 29/12)
// ────────────────────────────────────────────────────────────────
// Ainda NÃO está ligado ao app: roda só na prévia (?tela=vocab-*).
// A aula mostra uma palavra por vez, com figura voxel, áudio, a
// tradução escondida até o aluno tocar e uma frase de exemplo. Depois
// vêm três tipos de exercício com as mesmas palavras:
//   1. Qual é a palavra?  (figura → 4 palavras)
//   2. Ouça e toque       (áudio → 4 figuras)
//   3. Complete a frase   (frase com lacuna → 4 palavras)
// As listas ficam em public/vocab/<jornada>-<nível>.json e as figuras
// num banco único, reaproveitado entre temas (public/vocab/fig).
// ════════════════════════════════════════════════════════════════

export interface Palavra { en: string; pt: string; ex: string; img: string | null; dica?: string; cor?: string; rotulo?: string }
export interface TemaVocab { id: string; nome: string; pt: string; palavras: Palavra[] }

export const figura = (img: string | null) => {
  if (!img) return null;
  if (img.startsWith('kids:')) return `/kids/fig/${img.slice(5)}.webp`;
  if (img.startsWith('icone:')) return `/icones/${img.slice(6)}.webp`;
  return `/vocab/fig/${img}.webp`;
};

export const falar = (texto: string) => {
  try {
    const u = new SpeechSynthesisUtterance(texto);
    u.lang = 'en-US'; u.rate = 0.9;
    speechSynthesis.cancel(); speechSynthesis.speak(u);
  } catch { /* prévia: sem voz no navegador */ }
};

/** Figura da palavra, ou um cartão desenhado pelo app (cor, número, dia). */
export const Figura: React.FC<{ p: Palavra; tamanho?: number }> = ({ p, tamanho = 168 }) => {
  const src = figura(p.img);
  const [falhou, setFalhou] = useState(false);
  useEffect(() => setFalhou(false), [src]);
  if (src && !falhou) return <img src={src} alt="" className="v2-vocab__fig" style={{ width: tamanho, height: tamanho }} onError={() => setFalhou(true)} />;
  if (p.cor) return <span className="v2-vocab__cor" style={{ width: tamanho * 0.7, height: tamanho * 0.7, background: p.cor }} aria-hidden="true" />;
  if (p.rotulo) return <span className="v2-vocab__rotulo" style={{ fontSize: p.rotulo.length > 2 ? tamanho * 0.26 : tamanho * 0.4 }} aria-hidden="true">{p.rotulo}</span>;
  return <FreedomIcon nome="balao" tamanho={tamanho * 0.6} />;
};

// Destaca a palavra (ou o começo dela) dentro da frase de exemplo.
export const Destaque: React.FC<{ frase: string; palavra: string }> = ({ frase, palavra }) => {
  const base = palavra.toLowerCase().replace(/[?!.]/g, '').split(' ')[0].slice(0, Math.max(3, palavra.length - 2));
  const i = frase.toLowerCase().indexOf(base);
  if (i < 0) return <>{frase}</>;
  let f = i + base.length;
  while (f < frase.length && /[a-zA-Z'-]/.test(frase[f])) f++;
  if (palavra.includes(' ')) { const fim = frase.toLowerCase().indexOf(palavra.toLowerCase().split(' ').slice(-1)[0], i); if (fim >= 0) f = Math.max(f, fim + palavra.split(' ').slice(-1)[0].length); }
  return <>{frase.slice(0, i)}<mark className="v2-vocab__marca">{frase.slice(i, f)}</mark>{frase.slice(f)}</>;
};

// ── A aula: uma palavra por vez ─────────────────────────────────
export const AulaVocab: React.FC<{ tema: TemaVocab; nivel: string; onSair: () => void; onPraticar: () => void }> = ({ tema, nivel, onSair, onPraticar }) => {
  const [i, setI] = useState(0);
  const [verPt, setVerPt] = useState(false);
  const p = tema.palavras[i];
  const total = tema.palavras.length;
  useEffect(() => { setVerPt(false); }, [i]);

  return (
    <div className="v2 v2-ex v2-vocab">
      <header className="v2-ex__topo">
        <button type="button" className="v2-redondo" aria-label="Sair da aula" onClick={onSair}><X size={20} /></button>
        <div className="v2-ex__progresso" role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={i + 1}><span style={{ width: `${((i + 1) / total) * 100}%` }} /></div>
        <span className="v2-ex__conta">{i + 1}/{total}</span>
      </header>
      <p className="v2-ex__rotulo">{tema.nome} · {tema.pt} · {nivel}</p>

      <article className="v2-vocab__cartao" aria-live="polite">
        <div className="v2-vocab__palco"><Figura p={p} /></div>
        <div className="v2-vocab__palavra">
          <h1 lang="en">{p.en}</h1>
          <button type="button" className="v2-vocab__ouvir" onClick={() => falar(p.en)} aria-label={`Ouvir ${p.en}`}><Volume2 size={22} /></button>
        </div>
        <button type="button" className={`v2-vocab__traducao${verPt ? ' v2-vocab__traducao--aberta' : ''}`} onClick={() => setVerPt(true)} aria-expanded={verPt}>
          {verPt ? p.pt : <><Eye size={16} /> Toque para ver a tradução</>}
        </button>
        <p className="v2-vocab__exemplo" lang="en">
          <button type="button" className="v2-vocab__ouvir v2-vocab__ouvir--mini" onClick={() => falar(p.ex)} aria-label="Ouvir a frase"><Volume2 size={16} /></button>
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
        <button type="button" className="v2-botao" onClick={() => setI(v => Math.max(0, v - 1))} disabled={i === 0} aria-label="Palavra anterior"><ChevronLeft size={20} /></button>
        {i < total - 1
          ? <button type="button" className="v2-botao v2-botao--principal" style={{ flex: 1 }} onClick={() => setI(v => v + 1)}>Próxima palavra <ChevronRight size={20} /></button>
          : <button type="button" className="v2-botao v2-botao--principal" style={{ flex: 1 }} onClick={onPraticar}>Praticar estas palavras</button>}
      </div>
    </div>
  );
};

// ── Exercícios com as mesmas palavras ───────────────────────────
type Tipo = 'palavra' | 'ouvir' | 'frase';
const embaralha = <T,>(a: T[]) => a.map(v => [Math.random(), v] as const).sort((x, y) => x[0] - y[0]).map(v => v[1]);

export const ExercicioVocab: React.FC<{ tema: TemaVocab; tipo: Tipo; indice?: number; onSair: () => void }> = ({ tema, tipo, indice = 0, onSair }) => {
  const comFigura = tema.palavras.filter(p => p.img);
  const lista = tipo === 'frase' ? tema.palavras : comFigura;
  const alvo = lista[indice % lista.length];
  const opcoes = useMemo(() => embaralha([alvo, ...embaralha(lista.filter(p => p !== alvo)).slice(0, 3)]), [alvo]); // eslint-disable-line react-hooks/exhaustive-deps
  const [escolha, setEscolha] = useState<Palavra | null>(null);
  const respondeu = escolha !== null;
  const fraseLacuna = (() => {
    const base = alvo.en.toLowerCase().split(' ')[0].slice(0, Math.max(3, alvo.en.length - 2));
    const i = alvo.ex.toLowerCase().indexOf(base);
    if (i < 0) return alvo.ex;
    let f = i + base.length; while (f < alvo.ex.length && /[a-zA-Z'-]/.test(alvo.ex[f])) f++;
    if (alvo.en.includes(' ')) { const ult = alvo.en.split(' ').slice(-1)[0]; const k = alvo.ex.toLowerCase().indexOf(ult.toLowerCase(), i); if (k >= 0) f = Math.max(f, k + ult.length); }
    return alvo.ex.slice(0, i) + '_____' + alvo.ex.slice(f);
  })();
  useEffect(() => { if (tipo === 'ouvir') setTimeout(() => falar(alvo.en), 400); }, [tipo, alvo]);

  const rotulo = tipo === 'palavra' ? 'Qual é a palavra?' : tipo === 'ouvir' ? 'Ouça e toque na figura certa' : 'Complete a frase';
  const estado = (p: Palavra) => !respondeu ? '' : p === alvo ? ' v2-ex__opcao--certa' : p === escolha ? ' v2-ex__opcao--errada' : ' v2-ex__opcao--apagada';

  return (
    <div className="v2 v2-ex v2-vocab">
      <header className="v2-ex__topo">
        <button type="button" className="v2-redondo" aria-label="Sair" onClick={onSair}><X size={20} /></button>
        <div className="v2-ex__progresso"><span style={{ width: `${(tipo === 'palavra' ? 2 : tipo === 'ouvir' ? 5 : 8) * 10}%` }} /></div>
        <span className="v2-ex__conta">{tipo === 'palavra' ? 2 : tipo === 'ouvir' ? 5 : 8}/10</span>
      </header>
      <p className="v2-ex__rotulo">{rotulo}</p>

      {tipo === 'palavra' && <div className="v2-vocab__palco v2-vocab__palco--ex"><Figura p={alvo} tamanho={190} /></div>}
      {tipo === 'ouvir' && (
        <button type="button" className="v2-vocab__ouvir-grande" onClick={() => falar(alvo.en)} aria-label="Ouvir de novo">
          <Volume2 size={34} /><span>Toque para ouvir de novo</span>
        </button>
      )}
      {tipo === 'frase' && (
        <div className="v2-cartao" style={{ padding: 18, marginBottom: 6 }}>
          <p className="v2-ex__enunciado" lang="en" style={{ fontSize: 22 }}>{respondeu ? alvo.ex : fraseLacuna}</p>
          <p className="v2-suave" style={{ margin: '10px 0 0', fontSize: 14, fontWeight: 600 }}>Dica: {alvo.pt}</p>
        </div>
      )}

      {tipo === 'ouvir' ? (
        <ul className="v2-vocab__grade-fig">
          {opcoes.map((p, k) => (
            <li key={k}>
              <button type="button" className={`v2-vocab__opcao-fig${estado(p)}`} disabled={respondeu} onClick={() => setEscolha(p)} aria-label={respondeu ? p.en : `Opção ${k + 1}`}>
                <Figura p={p} tamanho={104} />
                {respondeu && <span lang="en">{p.en}</span>}
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <ul className="v2-ex__opcoes">
          {opcoes.map((p, k) => (
            <li key={k}>
              <button type="button" className={`v2-ex__opcao${estado(p)}`} disabled={respondeu} onClick={() => setEscolha(p)} lang="en">
                <span className="v2-ex__radio" aria-hidden="true">{respondeu && p === alvo ? <Check size={16} strokeWidth={3} /> : respondeu && p === escolha ? <X size={16} strokeWidth={3} /> : null}</span>
                <span>{p.en}</span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {respondeu && (
        <div className={`v2-cartao v2-vocab__retorno ${escolha === alvo ? 'v2-vocab__retorno--certo' : 'v2-vocab__retorno--errado'}`} role="status">
          <img src={escolha === alvo ? '/fred/fred-joinha.webp' : '/fred/fred-ops.webp'} alt="" />
          <div>
            <strong>{escolha === alvo ? 'Isso!' : 'Quase'}</strong>
            <p><span lang="en">{alvo.en}</span> = {alvo.pt}</p>
          </div>
          <button type="button" className="v2-vocab__ouvir v2-vocab__ouvir--mini" onClick={() => falar(alvo.en)} aria-label={`Ouvir ${alvo.en}`}><Volume2 size={16} /></button>
        </div>
      )}
    </div>
  );
};

// ── Catálogo: aba Vocabulário do Fred explica ───────────────────
export const CatalogoVocab: React.FC<{ temas: TemaVocab[]; nivel: string; onAbrir: (t: TemaVocab) => void; onVoltar: () => void }> = ({ temas, nivel, onAbrir, onVoltar }) => (
  <div className="v2 v2-tela v2-vocab-cat">
    <header className="v2-topo">
      <button type="button" className="v2-redondo" onClick={onVoltar} aria-label="Voltar"><ChevronLeft size={22} /></button>
      <div className="v2-topo__titulo"><h1>Fred explica</h1><p>Aulas curtas, com exercícios no fim</p></div>
    </header>
    <div className="v2-seg" role="tablist" style={{ display: 'inline-flex', marginBottom: 14 }}>
      <button type="button" role="tab" aria-selected={false} aria-checked={false} className="v2-seg__item" style={{ height: 36, padding: '0 16px', fontSize: 14 }}>Gramática</button>
      <button type="button" role="tab" aria-selected aria-checked className="v2-seg__item" style={{ height: 36, padding: '0 16px', fontSize: 14 }}>Vocabulário</button>
    </div>
    <div className="v2-niveis" style={{ marginBottom: 18 }}>
      {['A1', 'A2', 'B1', 'B2', 'C1'].map(n => <button key={n} type="button" className="v2-niveis__item" aria-checked={n === nivel} role="radio" style={{ height: 40 }}>{n}</button>)}
    </div>
    <ul className="v2-vocab-cat__lista">
      {temas.map((t, k) => {
        const figs = t.palavras.filter(p => p.img).slice(0, 3);
        return (
          <li key={t.id}>
            <button type="button" className="v2-vocab-cat__item" onClick={() => onAbrir(t)}>
              <span className="v2-vocab-cat__mosaico" aria-hidden="true">
                {figs.map((p, j) => <img key={j} src={figura(p.img)!} alt="" onError={(e) => { e.currentTarget.style.display = 'none'; }} />)}
              </span>
              <span className="v2-vocab-cat__texto">
                <strong lang="en">{t.nome}</strong>
                <span>{t.pt} · {t.palavras.length} palavras</span>
                {k < 2 && <span className="v2-vocab-cat__barra"><span style={{ width: k === 0 ? '100%' : '40%' }} /></span>}
              </span>
              {k === 0 ? <span className="v2-etiqueta v2-etiqueta--verde"><Check size={13} strokeWidth={3} /> Feita</span> : <ChevronRight size={20} color="var(--texto-suave)" />}
            </button>
          </li>
        );
      })}
    </ul>
  </div>
);
