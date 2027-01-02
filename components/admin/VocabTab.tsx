import React, { useCallback, useEffect, useRef, useState } from 'react';
import { BookA, CheckCircle2, Clock, AlertTriangle, Hourglass, Loader2, RefreshCw, Play, Pause, RotateCcw } from 'lucide-react';
import { fredVocabApi } from '../../services/fredVocabApi';
import type { VocabAdminResumo, EstadoTema } from '../../services/fredVocabApi';
import { showToast } from '../Toast';
import { Section, KpiCard } from './ui';

// ════════════════════════════════════════════════════════════════
// ABA "VOCABULÁRIO" do painel admin.
//
// Cada uma das 461 aulas de vocabulário (4 jornadas × 117 steps, sem
// repetir tema) é gerada uma vez e fica pronta para todos os alunos.
// Sem gerar antes, o primeiro aluno que abre cada tema espera cerca de
// um minuto. Esta aba liga a geração das que faltam, 5 por vez:
//   - "Gerar" grava no servidor que a geração está ligada e dispara as
//     primeiras; cada aula que termina dispara a próxima sozinha
//     (lib/vocab-aquecer.js), com esta aba aberta ou fechada;
//   - "Pausar" desliga: as em andamento terminam, nenhuma nova começa;
//   - a aba só mostra o andamento (a cada 15 s) e, se a corrente parar
//     com tudo ligado (nenhuma gerando e ainda faltando), dá um empurrão;
//   - A1 primeiro, C1 por último.
// ════════════════════════════════════════════════════════════════

const PARALELO = 5;
const INTERVALO_MS = 15000;

const ROTULO: Record<EstadoTema, string> = {
  pronta: 'Pronta', gerando: 'Gerando', parada: 'Travou (mais de 10 min)', erro: 'Deu erro, vai tentar de novo', falhou: 'Falhou 3 vezes', falta: 'Falta',
};

const mil = (n: number) => (n >= 1e6 ? `${(n / 1e6).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} milhões` : `${Math.round(n / 1000).toLocaleString('pt-BR')} mil`);
// Preço do Gemini 3.1 Pro em dez/2026 (US$ por milhão de tokens): estimativa,
// o valor cobrado de verdade está no AI Studio.
const PRECO = { entrada: 2, saida: 12 };
const custo = (entrada: number, saida: number) => (entrada * PRECO.entrada + saida * PRECO.saida) / 1e6;
const dolar = (v: number) => `US$ ${v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const duracao = (min: number) => (min < 60 ? `${Math.max(1, Math.round(min))} min` : `${Math.floor(min / 60)} h ${Math.round(min % 60)} min`);

const Barra: React.FC<{ valor: number; total: number; altura?: number }> = ({ valor, total, altura = 8 }) => (
  <div style={{ height: altura, background: 'var(--superficie-2)', borderRadius: 999, overflow: 'hidden' }}>
    <div style={{ height: '100%', width: `${total ? Math.round((valor / total) * 100) : 0}%`, background: valor >= total ? 'var(--verde)' : 'var(--laranja)', borderRadius: 999, transition: 'width .4s' }} />
  </div>
);

const VocabTab: React.FC = () => {
  const [resumo, setResumo] = useState<VocabAdminResumo | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [rodando, setRodando] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const [tentando, setTentando] = useState<string | null>(null);
  const inicio = useRef<{ em: number; prontas: number } | null>(null);
  const falhasSeguidas = useRef(0);
  const timer = useRef<number | null>(null);

  const atualizar = useCallback(async () => {
    setCarregando(true);
    try { setResumo(await fredVocabApi.adminStatus()); setAviso(null); }
    catch (e) { setAviso((e as Error).message); }
    finally { setCarregando(false); }
  }, []);
  useEffect(() => { atualizar(); }, [atualizar]);

  const pendentes = (r: VocabAdminResumo | null) => (r ? r.contagem.falta + r.contagem.erro + r.contagem.parada : 0);

  // Ligada no servidor = rodando. Acompanha a cada 15 s enquanto ligada.
  useEffect(() => { setRodando(!!resumo?.ativo); }, [resumo?.ativo]);
  useEffect(() => {
    if (!rodando) return;
    let vivo = true;
    const passo = async () => {
      try {
        let r = await fredVocabApi.adminStatus();
        // A corrente parou com a geração ligada (nenhuma gerando e ainda faltando): empurra.
        if (r.ativo && r.contagem.gerando === 0 && pendentes(r) > 0) r = await fredVocabApi.adminWarm(PARALELO);
        if (!vivo) return;
        falhasSeguidas.current = 0;
        setResumo(r);
        setAviso(null);
        if (!inicio.current) inicio.current = { em: Date.now(), prontas: r.contagem.pronta };
        if (!r.ativo) {
          if (r.motivo === 'sem-credito') {
            showToast('Os créditos do Gemini acabaram: a geração pausou. Recarregue no AI Studio e continue.', 'error');
          } else if (pendentes(r) === 0 && r.contagem.gerando === 0) {
            showToast(r.contagem.falhou ? `Terminou. ${r.contagem.falhou} temas falharam 3 vezes: use "Tentar de novo".` : 'Todas as aulas de vocabulário estão prontas.', r.contagem.falhou ? 'error' : 'success');
          }
          return;
        }
      } catch (e) {
        if (!vivo) return;
        falhasSeguidas.current++;
        setAviso(`Não consegui atualizar o andamento (${(e as Error).message}). A geração continua no servidor.`);
      }
      if (vivo) timer.current = window.setTimeout(passo, INTERVALO_MS);
    };
    timer.current = window.setTimeout(passo, 2000);
    return () => { vivo = false; if (timer.current) window.clearTimeout(timer.current); };
  }, [rodando]);

  const ligar = async (sim: boolean, repetirFalhas = false) => {
    setCarregando(true);
    try {
      const r = await fredVocabApi.adminWarm(PARALELO, sim, repetirFalhas);
      inicio.current = sim ? { em: Date.now(), prontas: r.contagem.pronta } : null;
      setResumo(r);
      setAviso(null);
    } catch (e) { showToast((e as Error).message, 'error'); }
    finally { setCarregando(false); }
  };

  const tentarDeNovo = async (id: string) => {
    setTentando(id);
    try { await fredVocabApi.regenerate(id); showToast('Geração pedida de novo. Em cerca de 1 minuto deve ficar pronta.', 'success'); await atualizar(); }
    catch (e) { showToast((e as Error).message, 'error'); }
    finally { setTentando(null); }
  };

  if (!resumo) {
    return (
      <Section title="Aulas de vocabulário" icon={<BookA className="w-4 h-4" />}>
        {aviso
          ? <div className="py-8 text-center space-y-3"><p className="text-sm text-gray-300">{aviso}</p><button type="button" className="v2-botao" onClick={atualizar}>Tentar de novo</button></div>
          : <div className="py-10 text-center"><Loader2 className="w-8 h-8 animate-spin mx-auto text-[#f7931e]" /></div>}
      </Section>
    );
  }

  const { contagem: c, porNivel, ordemNiveis, problemas, uso } = resumo;
  const faltam = pendentes(resumo);
  const tudoPronto = c.pronta === c.total;
  // Nada mais anda sozinho: o que sobrou falhou 3 vezes e só volta pelo botão.
  const soFalhas = !tudoPronto && faltam === 0 && c.gerando === 0 && c.falhou > 0;
  const semCredito = resumo.motivo === 'sem-credito' || (resumo.semCredito || 0) > 0;

  // Previsão: ritmo de aulas prontas desde que esta aba começou a gerar.
  let previsao: string | null = null;
  if (rodando && inicio.current) {
    const feitas = c.pronta - inicio.current.prontas;
    const minutos = (Date.now() - inicio.current.em) / 60000;
    if (feitas >= 3 && minutos > 1) previsao = `cerca de ${duracao((faltam + c.gerando) / (feitas / minutos))} para terminar`;
  }

  return (
    <div className="space-y-6">
      <Section
        title="Aulas de vocabulário"
        icon={<BookA className="w-4 h-4" />}
        hint={`Cada tema é gerado uma vez e fica pronto para todos os alunos. Gere as que faltam antes do lançamento: assim nenhum aluno espera o minuto da primeira abertura. A geração roda no servidor, ${PARALELO} aulas por vez, do A1 ao C1, e continua mesmo com esta aba fechada.`}
        right={<button type="button" onClick={atualizar} disabled={carregando} className="flex items-center gap-2 text-[11px] font-bold text-gray-300 bg-[#333333] hover:bg-[#3a3a3a] rounded-xl px-3 py-2 disabled:opacity-50">
          {carregando ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />} Atualizar
        </button>}
      >
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <KpiCard label={`prontas de ${c.total}`} value={String(c.pronta)} icon={<CheckCircle2 className="w-5 h-5" />} showDelta={false} />
          <KpiCard label="gerando agora" value={String(c.gerando)} icon={<Clock className="w-5 h-5" />} showDelta={false} />
          <KpiCard label="faltam" value={String(faltam)} icon={<Hourglass className="w-5 h-5" />} showDelta={false} />
          <KpiCard label="falharam 3 vezes" value={String(c.falhou)} icon={<AlertTriangle className="w-5 h-5" />} showDelta={false} />
        </div>

        <div className="mt-5 space-y-2">
          <div className="flex items-baseline justify-between text-sm font-bold">
            <span>{tudoPronto ? 'Todas as aulas prontas' : `${Math.round((c.pronta / c.total) * 100)}% prontas`}</span>
            {previsao && <span className="v2-suave" style={{ fontSize: 13 }}>{previsao}</span>}
          </div>
          <Barra valor={c.pronta} total={c.total} altura={12} />
        </div>

        <div className="mt-5" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 12 }}>
          {ordemNiveis.filter(n => porNivel[n]).map(n => (
            <div key={n} className="bg-[#222222] rounded-2xl p-3 border border-white/5">
              <div className="flex items-baseline justify-between mb-2"><b className="text-sm">{n}</b><span className="v2-suave text-xs font-bold tabular-nums">{porNivel[n].prontas}/{porNivel[n].total}</span></div>
              <Barra valor={porNivel[n].prontas} total={porNivel[n].total} />
            </div>
          ))}
        </div>

        {semCredito && !rodando && (
          <div className="mt-4 text-[13px] font-bold text-red-200 bg-red-500/10 border border-red-400/30 rounded-xl px-3 py-2.5 space-y-1">
            <p className="flex items-center gap-2"><AlertTriangle className="w-4 h-4 shrink-0" /> Os créditos do Gemini acabaram e a geração pausou sozinha.</p>
            <p className="font-semibold text-red-100/80">Sem crédito, toda a IA do app para (exercícios, chat do Fred, correção de escrita). Recarregue em aistudio.google.com/billing e depois toque em Continuar a geração: os temas parados não perdem tentativa.</p>
          </div>
        )}
        {!rodando && (resumo.motivo === 'muitas-falhas' || resumo.motivo === 'limite-disparos') && (
          <p className="mt-4 text-[13px] font-bold text-yellow-200 bg-yellow-400/10 border border-yellow-400/30 rounded-xl px-3 py-2.5 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            {resumo.motivo === 'muitas-falhas'
              ? 'A geração pausou sozinha depois de 10 falhas seguidas, para não gastar à toa. Veja os temas com problema abaixo antes de continuar.'
              : 'A geração pausou sozinha porque disparou mais vezes do que o esperado (3 por tema). Confira os temas com problema antes de continuar.'}
          </p>
        )}
        {aviso && <p className="mt-4 text-[13px] font-bold text-yellow-200 bg-yellow-400/10 border border-yellow-400/30 rounded-xl px-3 py-2">{aviso}</p>}

        <div className="mt-5 flex flex-wrap items-center gap-3">
          {tudoPronto ? (
            <p className="flex items-center gap-2 text-sm font-bold" style={{ color: 'var(--verde)' }}><CheckCircle2 className="w-5 h-5" /> Nada a gerar.</p>
          ) : rodando ? (
            <button type="button" className="v2-botao" disabled={carregando} onClick={() => ligar(false)}><Pause size={18} /> Pausar</button>
          ) : soFalhas && !semCredito ? (
            <button type="button" className="v2-botao v2-botao--principal" disabled={carregando} onClick={() => ligar(true, true)}>
              <RotateCcw size={18} /> Gerar de novo as {c.falhou} que falharam
            </button>
          ) : (
            <button type="button" className="v2-botao v2-botao--principal" disabled={carregando} onClick={() => ligar(true)}>
              <Play size={18} /> {semCredito ? `Continuar a geração (${faltam + c.falhou} temas)` : c.pronta > 0 ? `Gerar as ${faltam} que faltam` : `Gerar as ${faltam} aulas`}
            </button>
          )}
          {rodando && <span className="flex items-center gap-2 v2-suave text-sm font-bold"><Loader2 className="w-4 h-4 animate-spin" /> Gerando no servidor. Pode fechar esta aba.</span>}
        </div>

        {uso.aulasComUso > 0 && (
          <p className="mt-4 v2-suave text-[13px]">
            Uso de IA nas {uso.aulasComUso} aulas que registraram: {mil(uso.entrada)} tokens de entrada e {mil(uso.saida)} de saída (média de {mil(uso.entrada / uso.aulasComUso)} e {mil(uso.saida / uso.aulasComUso)} por aula).
            {' '}Custo estimado: {dolar(custo(uso.entrada, uso.saida))} até agora{tudoPronto ? '' : `, e cerca de ${dolar(custo(uso.entrada, uso.saida) / uso.aulasComUso * (faltam + c.falhou + c.gerando))} para as que faltam`}.
          </p>
        )}
      </Section>

      {problemas.length > 0 && (
        <Section title="Temas com problema" icon={<AlertTriangle className="w-4 h-4" />} hint={'"Deu erro" e "Travou" entram de novo sozinhos na próxima rodada da geração. "Falhou 3 vezes" só volta pelo botão Tentar de novo.'}>
          <div className="divide-y divide-white/5">
            {problemas.map(p => (
              <div key={p.id} className="flex items-center gap-3 py-3">
                <span className="w-10 text-center text-[11px] font-black text-[#f7931e] bg-[#f7931e]/10 rounded-lg py-1">{p.level}</span>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-bold truncate">{p.theme}</p>
                  <p className="text-[12px] v2-suave truncate">{ROTULO[p.estado]}{p.tentativas ? ` · ${p.tentativas} tentativa${p.tentativas > 1 ? 's' : ''}` : ''}{p.erro ? ` · ${p.erro}` : ''}</p>
                </div>
                <button type="button" disabled={tentando === p.id} onClick={() => tentarDeNovo(p.id)}
                  className="flex items-center gap-1.5 text-[12px] font-bold text-gray-300 bg-[#333333] hover:bg-[#3a3a3a] rounded-xl px-3 py-2 disabled:opacity-50">
                  {tentando === p.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <RotateCcw className="w-4 h-4" />} Tentar de novo
                </button>
              </div>
            ))}
          </div>
        </Section>
      )}
    </div>
  );
};

export default VocabTab;
