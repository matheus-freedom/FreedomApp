import { compartilharNoApp } from '../services/nativo';
import React, { forwardRef, useEffect, useRef, useState } from 'react';
import { AtSign, Check, Clock, Copy, Download, Upload, X } from 'lucide-react';
import { UserSession } from '../types';
import FreedomIcon from './FreedomIcon';
import { showToast } from '../components/Toast';
import { todayKey } from '../dailyLimit';
import { nivelInicial } from './PracticeScreen';
import {
  instaApi, InstaStatus, INSTA_ARROBA, INSTA_META, INSTA_CHEIO, bonusEstimado, comprimirPrint,
} from '../services/instaApi';

// ════════════════════════════════════════════════════════════════
// CARD DO DIA PARA O INSTAGRAM
// ────────────────────────────────────────────────────────────────
// Liberado quando o aluno cumpre a meta do dia (3 exercícios). O card
// tem formato de story (9:16) e foi escrito para quem VÊ o story: o
// conquista do aluno em cima e, embaixo, um convite para conhecer a
// Freedom (aula experimental grátis, turmas de até 5 alunos) com o
// @instafreedom_. Salvar a imagem gera um PNG 1080×1920 (no celular
// abre o compartilhar, que já leva para o Instagram).
//
// Bônus: postou marcando o @ e enviou o print, o admin aprova e o aluno
// ganha 30% do XP e das moedas do dia, uma vez por semana, fora do teto
// diário. O valor é calculado na hora do envio do print, por isso a
// tela incentiva fechar os 10 exercícios antes de postar.
//
// Zonas seguras do story: o Instagram cobre cerca de 14% em cima (nome
// e barra de progresso) e 16% embaixo (campo de resposta). Todo o texto
// importante fica entre essas faixas.
// ════════════════════════════════════════════════════════════════

const L = 360, A = 640; // tamanho do card na tela; a imagem sai 3x (1080×1920)

const MAPAS = [
  ...[1, 2, 3, 4, 5].map(n => `/v2/mapas/season-${n}.webp`),
  ...['business', 'young', 'traveler'].flatMap(j => [1, 2, 3, 4, 5].map(n => `/v2/mapas/${j}-${n}.webp`)),
];
const mapaDoDia = (dia: string) => {
  const n = dia.split('-').reduce((s, p) => s + Number(p), 0);
  return MAPAS[n % MAPAS.length];
};

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const dataPorExtenso = (dia: string) => { const [a, m, d] = dia.split('-').map(Number); return a && m && d ? `${d} de ${MESES[m - 1]} de ${a}` : ''; };

const primeiroNome = (u: UserSession) => (u.userName || u.fullName || '').trim().split(/\s+/)[0] || '';
const fr = (v: number) => `FR$ ${v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export interface DadosCartao { nome: string; exercicios: number; xp: number; ofensiva: number; nivel: string; dia: string }

/** O card em si (360×640). Sem transform próprio: a tela escala o contêiner em volta. */
export const CartaoInsta = forwardRef<HTMLDivElement, { d: DadosCartao }>(({ d }, ref) => {
  const fechou = d.exercicios >= INSTA_CHEIO;
  return (
    <div ref={ref} className="v2-insta" style={{ width: L, height: A }}>
      <div className="v2-insta__mapa" style={{ backgroundImage: `url(${mapaDoDia(d.dia)})` }} />
      <div className="v2-insta__veu" />
      <img src="/v2/logo-freedom.webp" alt="" className="v2-insta__logo" />
      <img src={fechou ? '/fred/fred-idolo.webp' : '/fred/fred-vibrando.webp'} alt="" className="v2-insta__fred" />

      <div className="v2-insta__baixo">
        <div className="v2-insta__conquista">
          <p className="v2-insta__rotulo">{fechou ? `Meta de inglês de hoje: ${INSTA_CHEIO} de ${INSTA_CHEIO}` : 'Meta de inglês de hoje: cumprida'}</p>
          <h1 className="v2-insta__titulo">
            {d.nome ? <>{d.nome} fez </> : <>Hoje eu fiz </>}<span>{d.exercicios} exercícios</span> de inglês{d.nome ? ' hoje' : ''}
          </h1>
          <div className="v2-insta__numeros">
            <span><FreedomIcon nome="raio" tamanho={18} />{d.xp.toLocaleString('pt-BR')} XP hoje</span>
            {d.ofensiva > 1 && <span><FreedomIcon nome="tocha" tamanho={20} />{d.ofensiva} dias seguidos</span>}
            {d.nivel && <span>Nível {d.nivel}</span>}
          </div>
        </div>

        <div className="v2-insta__convite">
          <strong>Quer aprender inglês conversando?</strong>
          <p>Na Freedom eu pratico todo dia no app e falo inglês nas aulas ao vivo, em turmas de até 5 alunos.</p>
          <p className="v2-insta__gratis">A primeira aula é grátis. Chama a <b>{INSTA_ARROBA}</b></p>
        </div>
      </div>
      {/* Faixa de baixo fica livre: no story, o campo de resposta cobre essa área. */}
      <p className="v2-insta__data">{dataPorExtenso(d.dia)}</p>
    </div>
  );
});
CartaoInsta.displayName = 'CartaoInsta';

// A fonte vai embutida na imagem (senão o PNG sai com outra letra).
let fonteCss: Promise<string> | null = null;
const cssDaFonte = () => (fonteCss ??= fetch('/fonts/Figtree.woff2')
  .then(r => r.blob())
  .then(b => new Promise<string>((ok) => { const leitor = new FileReader(); leitor.onload = () => ok(String(leitor.result)); leitor.readAsDataURL(b); }))
  .then(url => `@font-face{font-family:'Figtree';src:url(${url}) format('woff2');font-weight:300 900;font-style:normal;}`)
  .catch(() => ''));

interface Props {
  user: UserSession;
  /** Exercícios concluídos hoje (Praticar + Jornada), contados pelo histórico. */
  exerciciosHoje: number;
  onFechar: () => void;
  /** Avisa o App para contar nas métricas (abriu, salvou, enviou). */
  onEvento?: (nome: string) => void;
}

const CardDoDia: React.FC<Props> = ({ user, exerciciosHoje, onFechar, onEvento }) => {
  const g = user.gamification;
  const hoje = todayKey();
  const xpHoje = g.lastXpGainDate === hoje ? g.dailyXpEarned || 0 : 0;
  const frHoje = g.lastXpGainDate === hoje ? (g.dailyFrEarned ?? xpHoje / 100) : 0;
  const dados: DadosCartao = { nome: primeiroNome(user), exercicios: exerciciosHoje, xp: xpHoje, ofensiva: g.streak || 0, nivel: nivelInicial(user), dia: hoje };

  const cartao = useRef<HTMLDivElement>(null);
  const palco = useRef<HTMLDivElement>(null);
  const arquivo = useRef<HTMLInputElement>(null);
  const [escala, setEscala] = useState(1);
  const [status, setStatus] = useState<InstaStatus | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [enviando, setEnviando] = useState(false);

  useEffect(() => { onEvento?.('insta_card_aberto'); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { instaApi.status().then(setStatus).catch(() => setStatus(null)); }, []);
  // O card cabe na largura da tela (no computador, no máximo em tamanho real).
  useEffect(() => {
    const medir = () => { const w = palco.current?.clientWidth || L; setEscala(Math.min(1, w / L)); };
    medir(); window.addEventListener('resize', medir);
    return () => window.removeEventListener('resize', medir);
  }, []);

  const base = status ? status.today : { exercises: exerciciosHoje, xp: xpHoje, fr: frHoje };
  const bonus = bonusEstimado(base.xp, base.fr);
  const semana = status?.weekPost || null;

  // A imagem é gerada assim que o card aparece, e não no clique: no
  // iPhone o "Compartilhar" só abre se for chamado logo no toque, e
  // gerar o PNG leva 1-2 s. O primeiro toBlob também "aquece" as imagens
  // (no Safari a primeira passada às vezes sai sem o mapa e o Fred).
  const imagemPronta = useRef<File | null>(null);
  const gerar = async (): Promise<File | null> => {
    if (!cartao.current) return null;
    const { toBlob } = await import('html-to-image');
    const fontEmbedCSS = await cssDaFonte();
    const opcoes = { pixelRatio: 3, width: L, height: A, fontEmbedCSS, cacheBust: true };
    await toBlob(cartao.current, opcoes).catch(() => null);
    const blob = await toBlob(cartao.current, opcoes);
    return blob ? new File([blob], `freedom-meta-${hoje}.png`, { type: 'image/png' }) : null;
  };
  const chave = `${dados.nome}|${dados.exercicios}|${dados.xp}|${dados.ofensiva}|${dados.nivel}|${dados.dia}`;
  useEffect(() => {
    let vivo = true;
    imagemPronta.current = null;
    const t = setTimeout(() => { gerar().then(f => { if (vivo) imagemPronta.current = f; }).catch(() => {}); }, 700);
    return () => { vivo = false; clearTimeout(t); };
  }, [chave]); // eslint-disable-line react-hooks/exhaustive-deps

  const baixar = async (file: File) => {
    if (await compartilharNoApp(file, 'Meu card da Freedom').catch(() => false)) return;
    const url = URL.createObjectURL(file);
    const a = document.createElement('a'); a.href = url; a.download = file.name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    showToast('Imagem salva. Agora é só postar nos stories marcando ' + INSTA_ARROBA + '.', 'success', 6000);
  };

  const salvar = async () => {
    if (salvando) return;
    const pronto = imagemPronta.current;
    if (pronto) {
      // Caminho rápido: ainda dentro do toque, então o Compartilhar abre.
      onEvento?.('insta_card_salvo');
      if (navigator.canShare?.({ files: [pronto] })) {
        navigator.share({ files: [pronto], title: 'Meu card da Freedom' })
          .catch(e => { if ((e as Error)?.name !== 'AbortError') baixar(pronto); });
        return;
      }
      baixar(pronto);
      return;
    }
    setSalvando(true);
    try {
      const file = await gerar();
      if (!file) throw new Error('vazio');
      imagemPronta.current = file;
      onEvento?.('insta_card_salvo');
      if (navigator.canShare?.({ files: [file] })) {
        try { await navigator.share({ files: [file], title: 'Meu card da Freedom' }); return; }
        catch (e) { if ((e as Error)?.name === 'AbortError') return; }
      }
      baixar(file);
    } catch {
      showToast('Não consegui gerar a imagem. Tire um print da tela com o card.', 'error', 6000);
    } finally { setSalvando(false); }
  };

  const copiarArroba = async () => {
    try { await navigator.clipboard.writeText(INSTA_ARROBA); showToast(`${INSTA_ARROBA} copiado.`, 'success'); }
    catch { showToast(INSTA_ARROBA, 'info'); }
  };

  const enviarPrint = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f || enviando) return;
    setEnviando(true);
    try {
      const imagem = await comprimirPrint(f);
      const st = status || await instaApi.status();
      // O card vale para o dia em que a meta foi feita (hoje ou, depois da virada, ontem).
      const dia = st.today.exercises >= INSTA_META ? st.today.day : st.yesterday.exercises >= INSTA_META ? st.yesterday.day : st.today.day;
      const r = await instaApi.enviar(imagem, dia);
      setStatus({ ...st, weekPost: r.post });
      onEvento?.('insta_print_enviado');
      showToast('Print enviado! Assim que a Freedom conferir, o bônus cai na sua conta.', 'success', 7000);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Não consegui enviar o print.', 'error', 7000);
    } finally { setEnviando(false); }
  };

  return (
    <div className="v2 v2-card-dia" role="dialog" aria-modal="true" aria-label="Seu card do dia">
      <div className="v2-card-dia__miolo">
        <header className="v2-card-dia__topo">
          <button type="button" className="v2-redondo" onClick={onFechar} aria-label="Fechar"><X size={20} /></button>
          <div><h1>Seu card do dia</h1><p>Poste nos stories e ganhe bônus</p></div>
        </header>

        <div className="v2-card-dia__grade">
          <div ref={palco} className="v2-card-dia__palco">
            <div style={{ width: L * escala, height: A * escala }}>
              <div style={{ transform: `scale(${escala})`, transformOrigin: 'top left', width: L, height: A }}>
                <CartaoInsta ref={cartao} d={dados} />
              </div>
            </div>
          </div>

          <div className="v2-card-dia__lado">
            <section className="v2-card-dia__bonus" aria-label="Bônus do story">
              {semana?.status === 'approved' ? (
                <p><Check size={18} /> Você já ganhou o bônus desta semana (+{semana.bonusXp} XP). Pode postar o card mesmo assim: na semana que vem tem bônus de novo.</p>
              ) : semana?.status === 'pending' ? (
                <p><Clock size={18} /> Seu print desta semana está em análise (+{semana.bonusXp} XP e +{fr(semana.bonusFr)} quando aprovado).</p>
              ) : (
                <>
                  <span>Bônus se você postar agora</span>
                  <strong>+{bonus.xp.toLocaleString('pt-BR')} XP e +{fr(bonus.fr)}</strong>
                  <p>É 30% do XP e das Freedom Coins que você ganhou hoje, uma vez por semana. Esse bônus passa do limite de 1.000 XP do dia.</p>
                  {base.exercises < INSTA_CHEIO && (
                    <p className="v2-card-dia__dica">Você fez {base.exercises} de {INSTA_CHEIO} exercícios hoje. Faça até {INSTA_CHEIO} antes de postar e o bônus cresce.</p>
                  )}
                </>
              )}
            </section>

            <ol className="v2-card-dia__passos">
              <li>
                <div><strong>Salve a imagem</strong><span>Ou tire um print da tela com o card.</span></div>
                <button type="button" className="v2-botao v2-botao--principal" onClick={salvar} disabled={salvando}>
                  <Download size={18} /> {salvando ? 'Gerando…' : 'Salvar imagem'}
                </button>
              </li>
              <li>
                <div><strong>Poste nos stories marcando {INSTA_ARROBA}</strong><span>Sem a marcação o bônus não vale.</span></div>
                <button type="button" className="v2-botao" onClick={copiarArroba}><Copy size={18} /> Copiar @</button>
              </li>
              <li>
                <div><strong>Envie o print do story publicado</strong><span>Com a marcação aparecendo. A Freedom confere e libera o bônus.</span></div>
                <input ref={arquivo} type="file" accept="image/*" hidden onChange={enviarPrint} />
                <button type="button" className="v2-botao" onClick={() => arquivo.current?.click()}
                  disabled={enviando || semana?.status === 'pending' || semana?.status === 'approved'}>
                  <Upload size={18} /> {enviando ? 'Enviando…' : semana ? 'Enviado' : 'Enviar print'}
                </button>
              </li>
            </ol>
            <p className="v2-card-dia__rodape"><AtSign size={14} /> O card mostra seu primeiro nome, o XP de hoje, a sua ofensiva e o seu nível.</p>
          </div>
        </div>
      </div>
    </div>
  );
};

export default CardDoDia;
