import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, Flag, Headphones, RotateCcw, Scissors, SkipForward, Check, X } from 'lucide-react';
import { showToast } from '../Toast';
import { Duel, DuelApiError, DuelResult, duelApi, serverNow } from '../../services/duelApi';
import { CAT_META, CATEGORIES, DuelCategory, MAX_TURNS, METER_MAX, WHEEL, WheelSlot } from '../../duelConfig';
import FreedomIcon from '../../v2/FreedomIcon';
import { FRED_POSE_IMG, FredPose } from '../../v2/fredReage';
import { sons } from '../../services/sons';
import Wheel, { targetRotation } from './Wheel';
import { CatDot, CrownRow, Folha, PlayerAvatar, fr, timeLeftLabel } from './ui';

// ════════════════════════════════════════════════════════════════
// TELA DA PARTIDA — Duelo da Roleta (visual da v2)
// ────────────────────────────────────────────────────────────────
// Pranchas Duelo-Roleta e Duelo-Pergunta (aprovadas em 28/12).
// Máquina de estados simples, guiada pelo que o SERVIDOR diz:
//   duel.phase = 'spin'       → mostra a roleta (se for a minha vez)
//   duel.phase = 'crown_pick' → escolher a categoria da coroa
//   duel.phase = 'question'   → pergunta com cronômetro
// Por cima disso, a tela guarda só o que é visual: a animação da
// roleta, a alternativa clicada e o "retorno" depois de responder.
//
// Detalhe importante: quando o servidor devolve o giro, a resposta
// JÁ traz a pergunta. A tela segura essa informação ("staged") até
// a roleta parar, senão a pergunta apareceria antes da animação.
// ════════════════════════════════════════════════════════════════

const GRACE_MS = 5000;
const POLL_MS = 8000;

interface Props {
  duelId: string;
  initial?: Duel | null;
  uid: string;
  onBack: () => void;
  onChanged: () => void;                // avisa a lista para recarregar (saldo, partidas)
  onRematch: (opponentId: string, stake: number) => void;
}

type Feedback = { result: DuelResult; event: string; timedOut?: boolean; next: Duel };

const vibrate = (p: number | number[]) => { try { navigator.vibrate?.(p); } catch { /* sem suporte */ } };

// ── Voz do Listening ──────────────────────────────────────────
// O Mac (e o iPhone) trazem, junto com as vozes normais, vozes "de
// brincadeira" (Albert, Bells, Zarvox...). Pegar simplesmente a
// primeira voz em inglês caía justamente numa delas. Aqui preferimos
// vozes naturais conhecidas de cada sistema e descartamos as esquisitas.
const NOVELTY_VOICES = /bolhas|sinos|órgão|orgao|sussurr|boas notícias|más notícias|violoncelo|albert|bad news|bahh|bells|boing|bubbles|cellos|good news|jester|organ|superstar|trinoids|whisper|wobble|zarvox|junior|ralph|fred|kathy|grandma|grandpa|rocko|shelley|flo|eddy|reed|sandy/i;
const PREFERRED_VOICES = ['Google US English', 'Samantha', 'Ava', 'Allison', 'Susan', 'Tom', 'Alex', 'Microsoft Aria', 'Microsoft Jenny', 'Microsoft Guy', 'Microsoft Zira', 'Nicky', 'Aaron', 'Evan', 'Joelle', 'Nathan', 'Noelle', 'Zoe', 'Karen', 'Daniel', 'Google UK English Female'];
export const pickEnglishVoice = (): SpeechSynthesisVoice | null => {
  const all = window.speechSynthesis?.getVoices?.() || [];
  const english = all.filter(v => v.lang.replace('_', '-').toLowerCase().startsWith('en') && !NOVELTY_VOICES.test(v.name));
  for (const name of PREFERRED_VOICES) {
    const hit = english.find(v => v.name.startsWith(name) && v.lang.replace('_', '-').startsWith('en-US'))
      || english.find(v => v.name.startsWith(name));
    if (hit) return hit;
  }
  return english.find(v => v.lang.replace('_', '-') === 'en-US') || english[0] || null;
};

const Fred: React.FC<{ pose: FredPose; className?: string }> = ({ pose, className }) => (
  <img src={FRED_POSE_IMG[pose]} alt="" aria-hidden="true" className={className} draggable={false} />
);

const DuelGame: React.FC<Props> = ({ duelId, initial, uid, onBack, onChanged, onRematch }) => {
  const [duel, setDuel] = useState<Duel | null>(initial || null);
  const [busy, setBusy] = useState(false);
  const [rotation, setRotation] = useState(0);
  const [spinning, setSpinning] = useState(false);
  const [splash, setSplash] = useState<WheelSlot | null>(null);
  const [picked, setPicked] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [confirmQuit, setConfirmQuit] = useState(false);
  const [celebrate, setCelebrate] = useState(false);
  const staged = useRef<Duel | null>(null);

  const load = useCallback(async () => {
    try {
      const { duel: d } = await duelApi.get(duelId);
      // Não atropela uma animação/retorno em andamento.
      if (!spinning && !feedback) setDuel(d);
      return d;
    } catch (e) {
      if (e instanceof DuelApiError && e.status === 404) { showToast('Duelo não encontrado.', 'error'); onBack(); }
      return null;
    }
  }, [duelId, spinning, feedback, onBack]);

  // Sempre confere o estado real ao abrir: a cópia que veio da lista
  // pode ter até 20s de atraso.
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const me = uid;
  const opp = duel ? (duel.players[0] === me ? duel.players[1] : duel.players[0]) : '';
  const myTurn = !!duel && duel.status === 'active' && duel.turn === me;

  // Enquanto espero o adversário (ou o aceite), consulto o servidor de
  // tempos em tempos. Para quando a aba fica escondida.
  useEffect(() => {
    if (!duel) return;
    const waiting = duel.status === 'invited' || (duel.status === 'active' && duel.turn !== me);
    if (!waiting) return;
    const t = setInterval(() => { if (!document.hidden) load(); }, POLL_MS);
    return () => clearInterval(t);
  }, [duel?.status, duel?.turn, me, load]); // eslint-disable-line react-hooks/exhaustive-deps

  // Duelo terminou nesta tela → avisa a lista (saldo, XP, partidas).
  const finishedRef = useRef(duel?.status === 'finished');
  useEffect(() => {
    if (duel?.status === 'finished' && !finishedRef.current) {
      finishedRef.current = true;
      onChanged();
      if (duel.winner === me) { setCelebrate(true); vibrate([60, 40, 60, 40, 120]); sons.perfeito(); }
    }
  }, [duel?.status]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleError = (e: unknown) => {
    const msg = e instanceof Error ? e.message : 'Algo deu errado.';
    showToast(msg, 'error');
    // Jogada "velha" (outra aba, clique duplo): recarrega o estado real.
    if (e instanceof DuelApiError && (e.code === 'STALE' || e.status === 409)) load();
  };

  // ── Girar ─────────────────────────────────────────────────────
  const spin = async () => {
    if (!duel || busy || spinning) return;
    setBusy(true);
    try {
      const res = await duelApi.spin(duel.id);
      staged.current = res.duel;
      setSpinning(true);
      setRotation(r => targetRotation(r, res.slot));
      setTimeout(() => {
        setSplash(WHEEL[res.slot]);
        vibrate(30);
        setTimeout(() => {
          setSplash(null);
          setSpinning(false);
          setPicked(null);
          if (staged.current) setDuel(staged.current);
          staged.current = null;
        }, 1100);
      }, 3700);
    } catch (e) { handleError(e); }
    finally { setBusy(false); }
  };

  const pickCrown = async (cat: DuelCategory) => {
    if (!duel || busy) return;
    setBusy(true);
    try { const { duel: d } = await duelApi.pickCrown(duel.id, cat); setPicked(null); setDuel(d); }
    catch (e) { handleError(e); }
    finally { setBusy(false); }
  };

  const answer = async (choice: number) => {
    if (!duel?.question || busy || picked !== null) return;
    setPicked(choice);
    setBusy(true);
    window.speechSynthesis?.cancel();
    try {
      const res = await duelApi.answer(duel.id, duel.question.n, choice);
      vibrate(res.result.ok ? 40 : [80, 50, 80]);
      if (res.event === 'crown') { sons.perfeito(); setCelebrate(true); setTimeout(() => setCelebrate(false), 2200); }
      else if (res.result.ok) sons.acerto(Math.max(1, res.duel.meter?.[me] || METER_MAX));
      else sons.erro();
      setFeedback({ result: res.result, event: res.event, timedOut: res.timedOut, next: res.duel });
    } catch (e) { setPicked(null); handleError(e); }
    finally { setBusy(false); }
  };

  const useHelp = async (kind: 'fifty' | 'skip') => {
    if (!duel || busy || picked !== null) return;
    setBusy(true);
    try {
      const { duel: d } = await duelApi.help(duel.id, kind);
      setDuel(d);
      if (kind === 'skip') showToast('Pergunta trocada. O tempo recomeçou!', 'info');
    } catch (e) { handleError(e); }
    finally { setBusy(false); }
  };

  const continueAfterFeedback = () => {
    if (!feedback) return;
    setDuel(feedback.next);
    setFeedback(null);
    setPicked(null);
  };

  const respond = async (accept: boolean) => {
    if (!duel || busy) return;
    setBusy(true);
    try {
      const { duel: d } = await duelApi.respond(duel.id, accept);
      setDuel(d); onChanged();
      if (!accept) onBack();
    } catch (e) {
      // Sem nível: volta à lista, que abre o "Qual seu nível?" sozinha.
      if (e instanceof DuelApiError && e.code === 'NEED_LEVEL') { showToast('Antes de aceitar, conte pra gente o seu nível.', 'info'); onBack(); }
      else handleError(e);
    } finally { setBusy(false); }
  };

  const quit = async () => {
    if (!duel || busy) return;
    setBusy(true);
    try {
      const { duel: d } = await duelApi.forfeit(duel.id);
      setConfirmQuit(false); setDuel(d); onChanged();
      if (d.status !== 'finished') onBack();
    } catch (e) { handleError(e); }
    finally { setBusy(false); }
  };

  if (!duel) {
    return <main className="v2 v2-tela v2-duelo"><div style={{ display: 'flex', justifyContent: 'center', padding: '120px 0' }}><span className="v2-girando" /></div></main>;
  }

  const oppInfo = duel.info[opp];
  const oppName = oppInfo?.username || 'adversário';
  const shown = feedback ? feedback.next : duel;
  const round = Math.min(MAX_TURNS, Math.max(shown.turns[me] || 0, shown.turns[opp] || 0) + 1);
  const naPergunta = (myTurn && duel.phase === 'question' && !!duel.question && !spinning) || !!feedback;
  const naRoleta = myTurn && !feedback && (duel.phase === 'spin' || spinning);

  const subtitulo =
    duel.status === 'invited' ? (duel.players[1] === me ? 'Convite para você' : 'Convite enviado') :
    duel.status === 'active' ? `${myTurn ? 'Sua vez' : `Vez de ${oppName}`}, rodada ${round} de ${MAX_TURNS}` :
    duel.status === 'finished' ? 'Fim de jogo' : 'Duelo da Roleta';

  return (
    <main className="v2 v2-tela v2-duelo" style={{ minHeight: 'calc(100vh - var(--barra-abas))' }}>
      <DuelStyles />
      {celebrate && <Confetti />}

      {naPergunta ? (
        <QuestionCard
          key={(feedback ? feedback.result.n : duel.question?.n) || 0}
          duel={duel}
          me={me}
          picked={picked}
          feedback={feedback}
          busy={busy}
          onAnswer={answer}
          onHelp={useHelp}
          onContinue={continueAfterFeedback}
          oppName={oppName}
        />
      ) : (
        <>
          {/* ── Topo ─────────────────────────────────────────── */}
          <header className="v2-duelo__topo">
            <button type="button" className="v2-duelo__voltar" onClick={onBack} aria-label="Voltar para os duelos"><ChevronLeft size={26} /></button>
            <div className="v2-duelo__titulo">
              <h1>Duelo com {oppName}</h1>
              <p>{subtitulo}</p>
            </div>
            {(duel.status === 'active' || duel.status === 'invited') && (
              <button type="button" className="v2-duelo__acao" onClick={() => setConfirmQuit(true)}
                aria-label={duel.status === 'invited' ? (duel.players[0] === me ? 'Cancelar convite' : 'Recusar convite') : 'Desistir do duelo'}><Flag size={18} /></button>
            )}
          </header>

          {duel.status !== 'invited' && <Scoreboard duel={shown} me={me} opp={opp} />}

          {duel.status === 'invited' && (
            <InviteCard duel={duel} me={me} busy={busy} onRespond={respond} onCancel={() => setConfirmQuit(true)} />
          )}

          {duel.status === 'active' && !myTurn && !feedback && (
            <WaitingCard duel={duel} oppName={oppName} me={me} />
          )}

          {naRoleta && (
            <>
              <OpponentRecap duel={duel} me={me} opp={opp} />
              <div className="v2-duelo__roleta">
                <Wheel rotation={rotation} spinning={spinning} onSpin={spin} disabled={busy}
                  size={Math.min(300, typeof window !== 'undefined' ? window.innerWidth - 60 : 300)} />
                {splash && (
                  <div className="v2-duelo__splash" aria-live="polite">
                    <div style={{ background: CAT_META[splash].color, color: CAT_META[splash].tinta }}>
                      <FreedomIcon nome={CAT_META[splash].icone} tamanho={60} />
                      {CAT_META[splash].label}
                    </div>
                  </div>
                )}
              </div>
              <Medidor valor={duel.meter[me] || 0} />
              <div className="v2-duelo__rodape">
                <button type="button" className="v2-botao v2-botao--principal v2-botao--largo" onClick={spin} disabled={busy || spinning}>
                  {spinning ? 'Girando...' : busy ? <span className="v2-girando v2-girando--escuro" /> : 'Girar a roleta'}
                </button>
              </div>
            </>
          )}

          {myTurn && !feedback && duel.phase === 'crown_pick' && !spinning && (
            <CrownPicker duel={duel} me={me} busy={busy} onPick={pickCrown} />
          )}

          {duel.status === 'finished' && !feedback && (
            <FinishCard duel={duel} me={me} opp={opp} onBack={onBack} onRematch={() => onRematch(opp, duel.stake)} />
          )}

          {['declined', 'expired', 'cancelled'].includes(duel.status) && (
            <div className="v2-duelo__cartao-centro">
              <h2>{duel.status === 'declined' ? 'Convite recusado' : duel.status === 'expired' ? 'O convite expirou' : 'Convite cancelado'}</h2>
              {duel.stake > 0 && <p>A aposta de {fr(duel.stake)} voltou para quem convidou.</p>}
              <button type="button" className="v2-botao" style={{ marginTop: 6 }} onClick={onBack}>Voltar para os duelos</button>
            </div>
          )}
        </>
      )}

      {/* ── Confirmar desistência ───────────────────────────── */}
      {confirmQuit && (
        <Folha
          titulo={duel.status === 'invited' ? (duel.players[0] === me ? 'Cancelar o convite?' : 'Recusar o convite?') : 'Desistir do duelo?'}
          onClose={() => setConfirmQuit(false)}
          rodape={
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <button type="button" className="v2-botao v2-botao--principal v2-botao--largo" style={{ height: 52 }} onClick={() => setConfirmQuit(false)}>
                {duel.status === 'invited' ? 'Voltar' : 'Continuar no duelo'}
              </button>
              <button type="button" className="v2-botao v2-botao--largo" style={{ height: 52, background: 'var(--rosa-fundo)', color: '#F7A8B4' }} onClick={quit} disabled={busy}>
                {busy ? <span className="v2-girando" /> : duel.status === 'invited' ? (duel.players[0] === me ? 'Cancelar convite' : 'Recusar convite') : 'Desistir'}
              </button>
            </div>
          }
        >
          <p className="v2-suave" style={{ margin: 0, fontSize: 15, lineHeight: 1.5, fontWeight: 500 }}>
            {duel.status === 'invited'
              ? (duel.stake > 0 ? `A aposta de ${fr(duel.stake)} volta para quem convidou.` : 'Tudo bem, dá para desafiar de novo depois.')
              : `Desistir conta como derrota (−20 troféus)${duel.stake > 0 ? ` e o pote de ${fr(duel.stake * 2)} vai para ${oppName}` : ''}.`}
          </p>
        </Folha>
      )}
    </main>
  );
};

// ════════════════════════════════════════════════════════════════
// Peças da tela
// ════════════════════════════════════════════════════════════════

const Scoreboard: React.FC<{ duel: Duel; me: string; opp: string }> = ({ duel, me, opp }) => {
  const linha = (uid: string) => {
    const info = duel.info[uid] || { username: '?', name: '?', photo: null, level: null };
    const vez = duel.status === 'active' && duel.turn === uid;
    const acertos = duel.correct[uid] || 0;
    return (
      <div className="v2-duelo__jogador">
        <PlayerAvatar photo={info.photo} name={uid === me ? (info.username || 'Você') : (info.username || info.name)} size={32} vez={vez} />
        <span className="v2-duelo__jogador-nome">{uid === me ? 'Você' : (info.username || '').replace(/^@/, '')}</span>
        <CrownRow crowns={duel.crowns[uid] || []} size={24} />
        <span className="v2-duelo__jogador-pts" title={`${acertos} acerto${acertos === 1 ? '' : 's'}`}>{(duel.crowns[uid] || []).length}</span>
      </div>
    );
  };
  return (
    <section className="v2-duelo__placar" aria-label="Placar de coroas">
      {linha(me)}
      {linha(opp)}
      {duel.stake > 0 && <div className="v2-duelo__pote"><FreedomIcon nome="moeda" tamanho={18} />Pote de {fr(duel.stake * 2)} para quem vencer</div>}
    </section>
  );
};

const Medidor: React.FC<{ valor: number }> = ({ valor }) => {
  const falta = Math.max(0, METER_MAX - valor);
  return (
    <section aria-label="Medidor da coroa">
      <div className="v2-duelo__medidor-topo"><span>Medidor da coroa</span><span>{valor} de {METER_MAX} acertos</span></div>
      <div className="v2-duelo__medidor" aria-hidden="true">
        {Array.from({ length: METER_MAX }).map((_, i) => <i key={i} className={i < valor ? 'cheio' : ''} />)}
      </div>
      <p className="v2-duelo__dica">{falta === 0 ? 'Medidor cheio: acerte e escolha uma coroa.' : falta === 1 ? 'Mais 1 acerto e você escolhe uma coroa.' : `Acerte ${falta} seguidas para disputar uma coroa. Errou, a vez passa.`}</p>
    </section>
  );
};

// O que o adversário fez na última vez dele (aparece quando a minha vez começa).
const OpponentRecap: React.FC<{ duel: Duel; me: string; opp: string }> = ({ duel, me, opp }) => {
  const recent = useMemo(() => {
    const out: Duel['log'] = [];
    for (let i = duel.log.length - 1; i >= 0; i--) {
      if (duel.log[i].uid === me) break;
      out.unshift(duel.log[i]);
    }
    return out.filter(l => l.uid === opp);
  }, [duel.log, me, opp]);
  if (!recent.length) return null;
  return (
    <div className="v2-duelo__recap">
      <span>Na vez de {duel.info[opp]?.username}:</span>
      {recent.map((l, i) => (
        <span key={i} className={`v2-duelo__recap-item ${l.ok ? 'certo' : 'errado'}`} aria-label={`${CAT_META[l.cat].label}${l.kind === 'crown' ? ', pergunta da coroa' : ''}: ${l.ok ? 'acertou' : 'errou'}`}>
          <CatDot cat={l.cat} size={20} />
          {l.kind === 'crown' && <FreedomIcon nome="coroa" tamanho={14} />}
          {l.ok ? <Check size={14} strokeWidth={3} /> : <X size={14} strokeWidth={3} />}
        </span>
      ))}
    </div>
  );
};

const CrownPicker: React.FC<{ duel: Duel; me: string; busy: boolean; onPick: (c: DuelCategory) => void }> = ({ duel, me, busy, onPick }) => {
  const mine = duel.crowns[me] || [];
  return (
    <section style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div className="v2-duelo__cartao-centro" style={{ background: 'transparent', padding: '6px 0' }}>
        <span className="duel-bounce"><FreedomIcon nome="coroa" tamanho={72} /></span>
        <h2>Hora da coroa!</h2>
        <p>{duel.crownSource === 'wheel' ? 'A roleta caiu na Coroa.' : 'Medidor cheio!'} Escolha qual coroa você quer disputar.</p>
      </div>
      <div className="v2-duelo__coroa-grade">
        {CATEGORIES.map(c => {
          const has = mine.includes(c);
          return (
            <button key={c} type="button" disabled={has || busy} onClick={() => onPick(c)} className="v2-duelo__coroa-opcao"
              style={{ borderColor: CAT_META[c].color, background: `${CAT_META[c].color}22` }}>
              <FreedomIcon nome={CAT_META[c].icone} tamanho={44} />
              {CAT_META[c].label}
              {has && <small>Já é sua</small>}
            </button>
          );
        })}
      </div>
      {busy && <div style={{ display: 'flex', justifyContent: 'center' }}><span className="v2-girando" /></div>}
    </section>
  );
};

// ── Pergunta ────────────────────────────────────────────────────
const QuestionCard: React.FC<{
  duel: Duel; me: string; picked: number | null; feedback: Feedback | null; busy: boolean; oppName: string;
  onAnswer: (i: number) => void; onHelp: (k: 'fifty' | 'skip') => void; onContinue: () => void;
}> = ({ duel, me, picked, feedback, busy, oppName, onAnswer, onHelp, onContinue }) => {
  const q = duel.question;
  const result = feedback?.result;
  const cat = (result?.cat || q?.cat) as DuelCategory;
  const meta = CAT_META[cat];
  const isCrown = (result?.kind || q?.kind) === 'crown';

  // Cronômetro local. Começa do que sobra segundo o servidor (útil ao
  // recarregar a página no meio da pergunta), limitado ao tempo total.
  const [left, setLeft] = useState(() => {
    if (!q) return 0;
    // Pergunta que saiu de um giro começa a contar depois da animação
    // (o servidor já soma esse tempo em askedAt/deadline).
    const byServer = q.deadline - GRACE_MS - serverNow();
    return Math.max(0, Math.min(q.limitMs, byServer));
  });
  const fired = useRef(false);
  useEffect(() => {
    if (!q || feedback || picked !== null) return;
    const end = Date.now() + left;
    const t = setInterval(() => {
      const rest = Math.max(0, end - Date.now());
      setLeft(rest);
      if (rest <= 0 && !fired.current) { fired.current = true; clearInterval(t); onAnswer(-1); }
    }, 100);
    return () => clearInterval(t);
  }, [q?.n, feedback, picked]); // eslint-disable-line react-hooks/exhaustive-deps

  // Listening: o sintetizador de voz do navegador lê a frase (em inglês
  // americano, um pouco mais devagar). Até 2 vezes, como numa prova.
  const [plays, setPlays] = useState(0);
  const canSpeak = typeof window !== 'undefined' && 'speechSynthesis' in window;
  const speak = () => {
    if (!q?.audio || !canSpeak || plays >= 2) return;
    const u = new SpeechSynthesisUtterance(q.audio);
    u.lang = 'en-US'; u.rate = 0.9;
    const voice = pickEnglishVoice();
    if (voice) u.voice = voice;
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(u);
    setPlays(p => p + 1);
  };
  useEffect(() => () => { window.speechSynthesis?.cancel(); }, []);

  const [verMotivos, setVerMotivos] = useState(false);
  const [reported, setReported] = useState(false);
  const report = async (reason: string) => {
    if (!result?.qid) return;
    setReported(true);
    try { await duelApi.report(duel.id, result.qid, reason); showToast('Obrigado! O Matheus vai revisar essa pergunta.', 'success'); }
    catch { /* sem drama: é só um aviso */ }
  };

  // Na hora do retorno a pergunta some do estado do servidor; a tela
  // usa a cópia que tinha (duel.question do estado anterior).
  const view = q || null;
  if (!view) return null;
  const helps = duel.helps[me] || { fifty: 0, skip: 0 };
  const pct = view.limitMs ? (left / view.limitMs) * 100 : 0;
  const answered = !!result;
  // Depois de responder, o medidor mostra o valor novo (o que o servidor devolveu).
  const meter = ((feedback ? feedback.next : duel).meter[me]) || 0;

  const estado = (i: number) => {
    if (answered) {
      if (i === result!.correctIndex) return ' v2-ex__opcao--certa';
      if (i === result!.choice) return ' v2-ex__opcao--errada duel-shake';
      return ' v2-ex__opcao--apagada';
    }
    if (view.removed?.includes(i)) return ' v2-ex__opcao--apagada';
    return '';
  };

  const next = feedback?.next;
  const nextLabel = !feedback ? '' :
    next?.status === 'finished' ? 'Ver o resultado' :
    feedback.event === 'meter_full' ? 'Escolher a coroa' :
    feedback.event === 'crown' || feedback.event === 'correct' ? 'Girar de novo' :
    `Passar a vez para ${oppName}`;
  const tempoAcabou = !!result && !result.ok && (feedback?.timedOut || result.choice === -1);
  const titulo = !result ? '' :
    feedback!.event === 'crown' ? 'Coroa conquistada!' :
    result.ok ? (feedback!.event === 'meter_full' ? 'Medidor cheio!' : 'Acertou!') :
    tempoAcabou ? 'O tempo acabou' : 'Não foi dessa vez';
  const pose: FredPose = !result ? 'joinha' : feedback!.event === 'crown' ? 'idolo' : result.ok ? (feedback!.event === 'meter_full' ? 'vibrando' : 'joinha') : tempoAcabou ? 'ops' : 'forca';

  return (
    <>
      {/* Categoria + tempo */}
      <div className="v2-duelo__pergunta-topo">
        <span className="v2-duelo__cat" style={{ background: meta.color, color: meta.tinta }}>
          <FreedomIcon nome={meta.icone} tamanho={22} />{meta.label}
        </span>
        {!answered ? (
          <>
            <div className="v2-duelo__tempo" role="timer" aria-label={`${Math.ceil(left / 1000)} segundos restantes`}><i className={pct < 25 ? 'acabando' : ''} style={{ width: `${pct}%` }} /></div>
            <span className="v2-duelo__segundos" aria-hidden="true">{Math.ceil(left / 1000)}s</span>
          </>
        ) : <span style={{ flex: 1 }} />}
      </div>
      <div className="v2-duelo__info-linha">
        {isCrown
          ? <><FreedomIcon nome="coroa" tamanho={18} /><b style={{ color: 'var(--texto)' }}>Pergunta da coroa</b></>
          : <>Medidor da coroa<span className="v2-duelo__medidor-mini" aria-label={`${meter} de ${METER_MAX}`}>{Array.from({ length: METER_MAX }).map((_, i) => <i key={i} className={i < meter ? 'cheio' : ''} />)}</span></>}
      </div>

      {view.passage && <div className="v2-duelo__texto">{view.passage}</div>}
      {view.audio && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {canSpeak ? (
            <button type="button" onClick={speak} disabled={plays >= 2 || answered} className={`v2-duelo__audio${plays === 0 && !answered ? ' duel-pulse' : ''}`} style={{ borderColor: meta.color }}>
              <Headphones size={20} /> {plays === 0 ? 'Ouvir o áudio' : plays === 1 ? 'Ouvir de novo (última vez)' : 'Áudio ouvido 2 vezes'}
            </button>
          ) : (
            <p className="v2-duelo__texto" style={{ margin: 0 }}>Seu navegador não fala em voz alta. Texto do áudio: “{view.audio}”</p>
          )}
          {answered && <p className="v2-suave" style={{ margin: 0, fontSize: 14 }}>Áudio: <i style={{ color: 'var(--texto)' }}>“{view.audio}”</i></p>}
        </div>
      )}

      <h1 className="v2-ex__enunciado">{view.q}</h1>

      <ul className="v2-ex__opcoes">
        {view.options.map((o, i) => {
          const removida = view.removed?.includes(i);
          return (
            <li key={i}>
              <button type="button" onClick={() => onAnswer(i)} disabled={answered || busy || picked !== null || removida}
                className={`v2-ex__opcao${estado(i)}`}
                style={!answered && picked === i ? { borderColor: 'var(--laranja)' } : removida ? { textDecoration: 'line-through' } : undefined}>
                <span className="v2-ex__radio" aria-hidden="true">
                  {answered && i === result!.correctIndex ? <Check size={16} strokeWidth={3.5} /> : answered && i === result!.choice ? <X size={16} strokeWidth={3.5} /> : !answered && picked === i ? <span className="v2-girando" style={{ width: 14, height: 14, borderWidth: 2 }} /> : null}
                </span>
                <span style={{ flex: 1 }}>{o}</span>
              </button>
            </li>
          );
        })}
      </ul>

      {!answered && (
        <div className="v2-duelo__ajudas">
          <button type="button" className="v2-duelo__ajuda" onClick={() => onHelp('fifty')} disabled={!helps.fifty || busy || picked !== null || (view.removed || []).length > 0}>
            <Scissors size={18} /> 50/50{helps.fifty ? '' : ' (usado)'}
          </button>
          <button type="button" className="v2-duelo__ajuda" onClick={() => onHelp('skip')} disabled={!helps.skip || busy || picked !== null}>
            <SkipForward size={18} /> Trocar{helps.skip ? '' : ' (usado)'}
          </button>
        </div>
      )}

      {/* Retorno com o Fred */}
      {feedback && result && (
        <section className="v2-duelo__retorno" aria-live="polite">
          <div className="v2-duelo__retorno-topo">
            <Fred pose={pose} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <h2 className={result.ok ? 'certo' : 'errado'}>{titulo}</h2>
              {result.explain && <p>{result.explain}</p>}
            </div>
          </div>
          {result.qid && !reported && (
            verMotivos ? (
              <div className="v2-duelo__motivos" aria-label="O que estava errado na pergunta?">
                {['Gabarito errado', 'Duas corretas', 'Texto confuso'].map(r => <button key={r} type="button" onClick={() => report(r)}>{r}</button>)}
              </div>
            ) : (
              <button type="button" className="v2-duelo__link" style={{ alignSelf: 'flex-start', paddingLeft: 0 }} onClick={() => setVerMotivos(true)}><Flag size={16} />Avisar erro na pergunta</button>
            )
          )}
        </section>
      )}

      {feedback && (
        <div className="v2-duelo__rodape">
          <button type="button" className="v2-botao v2-botao--principal v2-botao--largo" onClick={onContinue}>{nextLabel}</button>
        </div>
      )}
    </>
  );
};

const InviteCard: React.FC<{ duel: Duel; me: string; busy: boolean; onRespond: (a: boolean) => void; onCancel: () => void }> = ({ duel, me, busy, onRespond, onCancel }) => {
  const creator = duel.info[duel.players[0]];
  const invited = duel.info[duel.players[1]];
  const iAmInvited = duel.players[1] === me;
  return (
    <section className="v2-duelo__cartao-centro">
      <PlayerAvatar photo={(iAmInvited ? creator : invited)?.photo} name={(iAmInvited ? creator : invited)?.username || '?'} size={64} />
      {iAmInvited ? (
        <>
          <h2>{creator?.username} te desafiou para um Duelo da Roleta</h2>
          <p>6 coroas, cada um joga na sua hora, e {creator?.username} começa girando. {duel.stake > 0 ? `Aposta de ${fr(duel.stake)} de cada um: quem vencer leva ${fr(duel.stake * 2)}.` : 'Sem aposta.'}</p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, width: '100%', marginTop: 8 }}>
            <button type="button" className="v2-botao v2-botao--principal v2-botao--largo" style={{ height: 52 }} onClick={() => onRespond(true)} disabled={busy}>
              {busy ? <span className="v2-girando v2-girando--escuro" /> : 'Aceitar o duelo'}
            </button>
            <button type="button" className="v2-botao v2-botao--largo" style={{ height: 52 }} onClick={() => onRespond(false)} disabled={busy}>Agora não</button>
          </div>
          <p style={{ fontSize: 13 }}>O convite expira em {timeLeftLabel(duel.expiresAt)}.</p>
        </>
      ) : (
        <>
          <h2>Convite enviado</h2>
          <p>Assim que {invited?.username} aceitar, você começa girando. O convite expira em {timeLeftLabel(duel.expiresAt)}.</p>
          <button type="button" className="v2-botao" style={{ marginTop: 6 }} onClick={onCancel}>Cancelar o convite</button>
        </>
      )}
    </section>
  );
};

const WaitingCard: React.FC<{ duel: Duel; oppName: string; me: string }> = ({ duel, oppName, me }) => {
  const last = duel.lastResult && duel.lastResult.uid === me ? duel.lastResult : null;
  return (
    <section className="v2-duelo__cartao-centro">
      <Fred pose="torcendo" className="v2-duelo__fred" />
      <h2>Vez de {oppName}</h2>
      <p>Pode sair tranquilo: avisamos quando for a sua vez. Prazo da jogada: {timeLeftLabel(duel.turnDeadline)}.</p>
      {last && last.explain && (
        <div style={{ width: '100%', marginTop: 8, padding: 14, borderRadius: 14, background: 'var(--superficie-2)', textAlign: 'left' }}>
          <b style={{ display: 'block', fontSize: 13, color: 'var(--texto-suave)', marginBottom: 4 }}>Sua última pergunta</b>
          <span style={{ fontSize: 14, lineHeight: 1.5 }}>{last.explain}</span>
        </div>
      )}
    </section>
  );
};

const FinishCard: React.FC<{ duel: Duel; me: string; opp: string; onBack: () => void; onRematch: () => void }> = ({ duel, me, opp, onBack, onRematch }) => {
  const rw = duel.rewards?.[me];
  const result = duel.winner === null ? 'draw' : duel.winner === me ? 'win' : 'loss';
  const oppName = duel.info[opp]?.username || 'adversário';
  const reason =
    duel.endReason === 'crowns' ? (result === 'win' ? 'Você juntou as 6 coroas!' : `${oppName} juntou as 6 coroas.`) :
    duel.endReason === 'turns' ? `Fim das ${MAX_TURNS} rodadas: ${duel.winner === null ? 'empate em coroas e acertos' : 'decidido por coroas e acertos'}.` :
    duel.endReason === 'forfeit' ? (result === 'win' ? `${oppName} desistiu.` : 'Você desistiu.') :
    (result === 'win' ? `${oppName} não jogou a tempo (W.O.).` : 'O prazo da sua jogada acabou (W.O.).');
  const stats = CATEGORIES.map(c => ({ c, v: duel.catStats[me]?.[c] })).filter(x => x.v && x.v.t > 0);

  return (
    <section style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div className="v2-duelo__cartao-centro" style={{ background: 'transparent', padding: '0 0 4px' }}>
        <Fred pose={result === 'win' ? 'idolo' : result === 'draw' ? 'joinha' : 'forca'} className="v2-duelo__fred" />
        <h2 style={{ fontSize: 32, color: result === 'win' ? 'var(--laranja)' : 'var(--texto)' }}>{result === 'win' ? 'Vitória!' : result === 'draw' ? 'Empate' : 'Derrota'}</h2>
        <p>{reason}</p>
      </div>

      {rw && (
        <div className="v2-duelo__premios">
          <Premio icone="raio" rotulo="XP" valor={`+${rw.xp}`} />
          <Premio icone="moeda" rotulo="Prêmio" valor={`+${fr(rw.fr)}`} />
          <Premio icone="trofeu" rotulo="Troféus" valor={`${rw.trophies >= 0 ? '+' : ''}${rw.trophies}`} destaque={rw.trophies > 0} />
          <Premio icone="moeda" rotulo={duel.stake > 0 ? 'Pote' : 'Aposta'} valor={duel.stake > 0 ? (rw.pot > 0 ? `+${fr(rw.pot)}` : `−${fr(duel.stake)}`) : 'Sem aposta'} destaque={rw.pot > 0} />
        </div>
      )}
      {rw?.capped && <p className="v2-suave" style={{ margin: 0, fontSize: 13, textAlign: 'center' }}>{rw.tetoDia ? 'Você atingiu o máximo de 1.000 XP de hoje, então esta partida não somou todo o XP e as Freedom Coins. Troféus e pote continuam valendo.' : 'Você bateu o teto diário de prêmios dos duelos; amanhã ele zera. Troféus e pote continuam valendo.'}</p>}

      {stats.length > 0 && (
        <section className="v2-cartao" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <h2 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>Seus acertos neste duelo</h2>
          <div className="v2-duelo__barras">
            {stats.map(({ c, v }) => (
              <div key={c} className="v2-duelo__barra">
                <span className="v2-duelo__barra-nome"><CatDot cat={c} size={24} />{CAT_META[c].label}</span>
                <span className="v2-duelo__barra-trilho"><i style={{ width: `${(v!.c / v!.t) * 100}%`, background: CAT_META[c].color }} /></span>
                <span className="v2-duelo__barra-valor">{v!.c}/{v!.t}</span>
              </div>
            ))}
          </div>
        </section>
      )}

      <div className="v2-duelo__rodape">
        <button type="button" className="v2-botao v2-botao--principal v2-botao--largo" onClick={onRematch}><RotateCcw size={20} /> Revanche</button>
        <button type="button" className="v2-botao v2-botao--largo" style={{ height: 50 }} onClick={onBack}>Voltar para os duelos</button>
      </div>
    </section>
  );
};

const Premio: React.FC<{ icone: 'raio' | 'moeda' | 'trofeu'; rotulo: string; valor: string; destaque?: boolean }> = ({ icone, rotulo, valor, destaque }) => (
  <div className={`v2-duelo__premio${destaque ? ' v2-duelo__premio--destaque' : ''}`}>
    <FreedomIcon nome={icone} tamanho={28} />
    <strong>{valor}</strong>
    <span>{rotulo}</span>
  </div>
);

// Chuva de ícones da Freedom (vitória / coroa). Só CSS, sem biblioteca.
const Confetti: React.FC = () => {
  const bits = useMemo(() => Array.from({ length: 36 }).map((_, i) => ({
    left: Math.random() * 100, delay: Math.random() * 0.8, dur: 1.8 + Math.random() * 1.4,
    e: (['coroa', 'estrela', 'moeda', 'chama', 'raio'] as const)[i % 5], size: 20 + Math.random() * 18,
  })), []);
  return (
    <div aria-hidden="true" style={{ position: 'fixed', inset: 0, pointerEvents: 'none', zIndex: 650, overflow: 'hidden' }}>
      {bits.map((b, i) => (
        <span key={i} className="duel-fall" style={{ position: 'absolute', left: `${b.left}%`, top: -40, animationDelay: `${b.delay}s`, animationDuration: `${b.dur}s` }}><FreedomIcon nome={b.e} tamanho={Math.round(b.size)} /></span>
      ))}
    </div>
  );
};

// Animações usadas só nesta tela.
export const DuelStyles: React.FC = () => (
  <style>{`
    @keyframes duelFall { to { transform: translateY(110vh) rotate(540deg); opacity: .2; } }
    .duel-fall { animation-name: duelFall; animation-timing-function: linear; animation-fill-mode: forwards; }
    @keyframes duelShake { 0%,100%{transform:translateX(0)} 20%{transform:translateX(-6px)} 40%{transform:translateX(6px)} 60%{transform:translateX(-4px)} 80%{transform:translateX(4px)} }
    .duel-shake { animation: duelShake .45s ease; }
    @keyframes duelBounce { 0%,100%{transform:translateY(0)} 50%{transform:translateY(-8px)} }
    .duel-bounce { display: inline-block; animation: duelBounce 1.4s ease-in-out infinite; }
    @keyframes duelPulse { 0%,100%{box-shadow:0 0 0 0 rgba(247,147,30,.5)} 50%{box-shadow:0 0 0 10px rgba(247,147,30,0)} }
    .duel-pulse { animation: duelPulse 1.4s ease-in-out infinite; }
    @media (prefers-reduced-motion: reduce) { .duel-fall, .duel-shake, .duel-bounce, .duel-pulse { animation: none; } }
  `}</style>
);

export default DuelGame;
