
import React, { useEffect, useState } from 'react';
import { GeneratedContent, Level, WritingFeedback, Theme } from '../types';
import { evaluateWritingExercise, generateWritingExample } from '../services/geminiService';
import { InteractiveText } from './QuizScreen';
import { X, Home, Send, PenTool, Lightbulb, Loader2, BookOpen, Sparkles, Languages, ChevronDown, ChevronUp, RotateCcw, CheckCircle2, AlertCircle, Book, Target } from 'lucide-react';

import { showToast } from './Toast';
interface WritingScreenProps {
  content: GeneratedContent;
  level: Level;
  theme: Theme;
  topic: string;
  onHome: () => void;
  onFinish: (score: number) => void;
  // Retomada: texto já digitado (rascunho) + aviso a cada mudança.
  initialText?: string;
  onTextChange?: (text: string) => void;
}

const WritingScreen: React.FC<WritingScreenProps> = ({ content, level, theme, topic, onHome, onFinish, initialText = '', onTextChange }) => {
  const [userText, setUserText] = useState(initialText);
  useEffect(() => {
    onTextChange?.(userText);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userText]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<WritingFeedback | null>(null);
  const [example, setExample] = useState<string | null>(null);
  const [isGeneratingExample, setIsGeneratingExample] = useState(false);
  const [showTranslation, setShowTranslation] = useState(false);

  // Helper function to clean markdown characters that clutter the UI
  const cleanMarkdown = (text: string | undefined): string => {
    if (!text) return "";
    return text.replace(/(\*\*|__|\*|_|#+|---)/g, '');
  };

  const handleSubmit = async () => {
    if (!userText.trim()) return;
    setIsSubmitting(true);
    try {
      const result = await evaluateWritingExercise(userText, content.writingPrompt || '', level);
      setFeedback(result);
    } catch (e) { 
      console.error(e);
      showToast("Erro ao avaliar sua escrita. Verifique sua conexão e tente novamente.", 'error');
    }
    setIsSubmitting(false);
  };

  const handleRetry = () => {
    setFeedback(null);
  };

  const handleFinishWriting = () => {
    if (feedback) {
      onFinish(feedback.score);
    }
  };

  const handleSeeExample = async () => {
    if (example) return;
    setIsGeneratingExample(true);
    const text = await generateWritingExample(content.writingPrompt || '', level);
    setExample(text);
    setIsGeneratingExample(false);
  };

  // A correção vem da IA como HTML (<span class="error-text"> e
  // <span class="improvement-text">). Antes de pôr na tela, só passam
  // span/b/i/em/strong/br/p/del/ins e o atributo class: nada de script,
  // link ou evento.
  const htmlSeguro = (html: string): string => {
    try {
      const doc = new DOMParser().parseFromString(`<div>${html || ''}</div>`, 'text/html');
      const PERMITIDAS = new Set(['SPAN', 'B', 'I', 'EM', 'STRONG', 'BR', 'P', 'DEL', 'INS']);
      const limpar = (el: Element) => {
        [...el.children].forEach(filho => {
          if (['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'TEMPLATE'].includes(filho.tagName)) { filho.remove(); return; }
          if (!PERMITIDAS.has(filho.tagName)) { filho.replaceWith(...[...filho.childNodes].map(n => (n.nodeType === 1 ? n : document.createTextNode(n.textContent || '')))); return; }
          [...filho.attributes].forEach(a => { if (a.name !== 'class') filho.removeAttribute(a.name); });
          limpar(filho);
        });
      };
      const raiz = doc.body.firstElementChild as Element;
      limpar(raiz); limpar(raiz); // segunda passada pega o que subiu de nível
      return raiz.innerHTML;
    } catch { return ''; }
  };

  const palavras = userText.trim() ? userText.trim().split(/\s+/).length : 0;

  // ── Correção ─────────────────────────────────────────────────
  if (feedback) {
    return (
      <div className="v2 v2-ex v2-escrita">
        <header className="v2-ex__topo">
          <button type="button" className="v2-redondo" aria-label="Sair do exercício" onClick={onHome}><X className="w-5 h-5" /></button>
          <div style={{ flex: 1 }}>
            <h1 style={{ margin: 0, fontSize: 18, fontWeight: 800 }}>Correção</h1>
            <p className="v2-suave" style={{ margin: 0, fontSize: 13, fontWeight: 600 }}>Escrita, nível {level}</p>
          </div>
        </header>

        <div className="v2-escrita__grade">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <section className="v2-cartao v2-escrita__nota">
              <div style={{ position: 'relative', zIndex: 1, maxWidth: '62%' }}>
                <div><strong style={{ fontSize: 44, fontWeight: 900, letterSpacing: '-0.03em' }}>{feedback.score}</strong> <span className="v2-suave" style={{ fontSize: 15, fontWeight: 700 }}>de 100</span></div>
                <p style={{ margin: '6px 0 0', fontSize: 15, lineHeight: 1.5, color: 'var(--texto-medio)' }}>{cleanMarkdown(feedback.feedback)}</p>
              </div>
              <img src="/fred/fred-professor.webp" alt="" className="v2-escrita__fred" />
            </section>

            <section className="v2-cartao">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
                <h2 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>Seu texto corrigido</h2>
                <span className="v2-suave" style={{ fontSize: 13, fontWeight: 600 }}><span className="error-text">riscado</span>: seu texto. <span className="improvement-text">verde</span>: correção.</span>
              </div>
              <div className="v2-escrita__corrigido correction-container" dangerouslySetInnerHTML={{ __html: htmlSeguro(feedback.annotatedHtml) }} />
            </section>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {feedback.suggestions?.length > 0 && (
              <section className="v2-cartao">
                <h2 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>Dicas do Fred</h2>
                <ul className="v2-escrita__dicas">
                  {feedback.suggestions.map((tip, i) => <li key={i}>{cleanMarkdown(tip)}</li>)}
                </ul>
              </section>
            )}
            {feedback.recommendedTopics?.length > 0 && (
              <section className="v2-cartao">
                <h2 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>Para treinar depois</h2>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
                  {feedback.recommendedTopics.map((t, i) => <span key={i} className="v2-chip" style={{ cursor: 'default' }}>{t}</span>)}
                </div>
              </section>
            )}
          </div>
        </div>

        <div className="v2-escrita__rodape">
          <button type="button" className="v2-botao" style={{ flex: 1, height: 54, fontSize: 16 }} onClick={handleRetry}><RotateCcw className="w-4 h-4" /> Reescrever</button>
          <button type="button" className="v2-botao v2-botao--principal" style={{ flex: 1, height: 54, fontSize: 17 }} onClick={handleFinishWriting}>Concluir</button>
        </div>
      </div>
    );
  }

  // ── Escrevendo ───────────────────────────────────────────────
  return (
    <div className="v2 v2-ex v2-escrita">
      <header className="v2-ex__topo">
        <button type="button" className="v2-redondo" aria-label="Sair do exercício" onClick={onHome}><X className="w-5 h-5" /></button>
        <div style={{ flex: 1 }}>
          <h1 style={{ margin: 0, fontSize: 18, fontWeight: 800 }}>Escrita</h1>
          <p className="v2-suave" style={{ margin: 0, fontSize: 13, fontWeight: 600 }}>{topic ? `${topic}, ` : ''}nível {level}</p>
        </div>
      </header>

      <div className="v2-escrita__grade">
        <section className="v2-cartao" style={{ alignSelf: 'start' }}>
          <p className="v2-suave" style={{ margin: 0, fontSize: 13, fontWeight: 700 }}>Sua tarefa</p>
          <p style={{ margin: '6px 0 0', fontSize: 17, lineHeight: 1.5, fontWeight: 700 }}>{cleanMarkdown(content.writingPrompt)}</p>
          {content.writingLengthHint && <p className="v2-suave" style={{ margin: '8px 0 0', fontSize: 14, fontWeight: 600 }}>{content.writingLengthHint}</p>}
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
            <button type="button" className="v2-chip" aria-expanded={showTranslation} onClick={() => setShowTranslation(!showTranslation)}><Languages className="w-4 h-4" /> {showTranslation ? 'Esconder tradução' : 'Ver em português'}</button>
            <button type="button" className="v2-chip" onClick={handleSeeExample} disabled={isGeneratingExample || !!example}>
              {isGeneratingExample ? <Loader2 className="w-4 h-4 animate-spin" /> : <Lightbulb className="w-4 h-4" />} {example ? 'Exemplo abaixo' : isGeneratingExample ? 'Preparando…' : 'Ver um exemplo'}
            </button>
          </div>
          {showTranslation && <p className="v2-ex__traducao">{cleanMarkdown(content.writingPromptPT) || 'Tradução não disponível para esta atividade.'}</p>}
          {example && (
            <div className="v2-ex__traducao" style={{ color: 'var(--texto)' }}>
              <p className="v2-suave" style={{ margin: '0 0 6px', fontSize: 13, fontWeight: 700 }}>Exemplo do Fred</p>
              <div className="v2-ex__texto" style={{ fontSize: 15 }}><InteractiveText text={cleanMarkdown(example)} /></div>
            </div>
          )}
        </section>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <label htmlFor="v2-escrita-texto" className="v2-visualmente-oculto">Seu texto em inglês</label>
          <textarea id="v2-escrita-texto" value={userText} onChange={(e) => setUserText(e.target.value)} disabled={isSubmitting}
            placeholder="Escreva seu texto aqui, em inglês" className="v2-escrita__caixa" spellCheck={false} />
          <div className="v2-suave" style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, fontWeight: 600, padding: '0 2px' }}>
            <span>{userText.trim() ? 'Rascunho salvo' : ''}</span>
            <span>{palavras} {palavras === 1 ? 'palavra' : 'palavras'}</span>
          </div>
        </div>
      </div>

      <div className="v2-escrita__rodape">
        <button type="button" className="v2-botao v2-botao--principal v2-botao--largo" style={{ height: 56, fontSize: 17 }} onClick={handleSubmit} disabled={!userText.trim() || isSubmitting}>
          {isSubmitting ? <><Loader2 className="w-5 h-5 animate-spin" /> O Fred está corrigindo…</> : 'Enviar para correção'}
        </button>
      </div>
    </div>
  );
};

export default WritingScreen;
