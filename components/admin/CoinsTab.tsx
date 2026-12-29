import React, { useCallback, useEffect, useState } from 'react';
import { Coins, Loader2, RefreshCw, RotateCcw, ShieldCheck, Swords, Users, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { api } from '../../services/api';
import type { FrRecomecoEstado, FrRecomecoSimulacao } from '../../services/api';
import { showToast } from '../Toast';
import { Section } from './ui';

// ════════════════════════════════════════════════════════════════
// ABA "MOEDAS E PRÊMIOS" do painel admin.
//
// Hoje: o recomeço das Freedom Coins no lançamento da v2 (03/01/2027).
// Decisão do Matheus (29/12): as FR$ antigas não valiam dinheiro; no
// lançamento o saldo de todos volta a zero, e só as moedas ganhas dali
// em diante contam para a loja de cupons, que abre em 01/02/2027.
// Quem faz o trabalho é o servidor (netlify/functions/fr-recomeco.js),
// que guarda uma cópia de cada saldo antes de zerar, para poder desfazer.
//
// Depois: a apuração do pódio do mês (desconto de 15/10/5% na
// mensalidade do mês seguinte) e os cupons da loja também ficam aqui.
// ════════════════════════════════════════════════════════════════

// Mesma data da trava no servidor (fr-recomeco.js): antes dela o botão fica
// desligado, porque o endereço de teste usa o banco de produção.
const LIBERADO_EM = Date.parse('2027-01-03T00:00:00-03:00');

const fr = (n: number) => 'FR$ ' + (n || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const quando = (t?: number) => (t ? new Date(t).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—');

const Numero: React.FC<{ icon: React.ReactNode; label: string; valor: string }> = ({ icon, label, valor }) => (
  <div className="bg-[#222222] rounded-2xl p-4 border border-white/5">
    <div className="flex items-center gap-2 text-gray-400 text-[11px] font-bold">{icon}{label}</div>
    <p className="text-xl font-black text-white mt-1 tabular-nums">{valor}</p>
  </div>
);

const CoinsTab: React.FC = () => {
  const [sim, setSim] = useState<FrRecomecoSimulacao | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [texto, setTexto] = useState('');
  const [rodando, setRodando] = useState<null | 'zerar' | 'desfazer'>(null);
  const [verDesfazer, setVerDesfazer] = useState(false);
  const [textoDesfazer, setTextoDesfazer] = useState('');

  const simular = useCallback(async () => {
    setCarregando(true);
    try { setSim(await api.admin_frRecomeco('simular')); }
    catch (e) { showToast((e as Error).message, 'error'); }
    finally { setCarregando(false); }
  }, []);
  useEffect(() => { simular(); }, [simular]);

  const estado: FrRecomecoEstado | null = sim?.estado || null;
  const feito = estado?.status === 'feito';

  const zerar = async () => {
    if (texto !== 'ZERAR' || rodando) return;
    setRodando('zerar');
    try {
      const r = await api.admin_frRecomeco('zerar', 'ZERAR');
      showToast(r.jaFeito ? 'O recomeço já tinha sido feito.' : `Pronto: ${r.estado.alunos} saldos zerados (${fr(r.estado.totalFr)}).`, 'success');
      setTexto('');
      await simular();
    } catch (e) { showToast((e as Error).message, 'error'); }
    finally { setRodando(null); }
  };

  const desfazer = async () => {
    if (textoDesfazer !== 'DESFAZER' || rodando) return;
    setRodando('desfazer');
    try {
      const r = await api.admin_frRecomeco('desfazer', 'DESFAZER');
      showToast(`Desfeito: ${r.estado.devolvidos ?? 0} saldos devolvidos (${fr(r.estado.totalDevolvido ?? 0)}).`, 'success');
      setTextoDesfazer(''); setVerDesfazer(false);
      await simular();
    } catch (e) { showToast((e as Error).message, 'error'); }
    finally { setRodando(null); }
  };

  return (
    <div className="space-y-6">
      <Section
        title="Recomeço das Freedom Coins"
        icon={<Coins className="w-4 h-4 text-[#f7931e]" />}
        hint="No lançamento do app novo, o saldo de todos os alunos volta a zero: as moedas antigas não valiam dinheiro, e a partir de agora elas compram cupom de desconto (a loja abre em 01/02/2027). O XP não muda. Antes de zerar, o servidor guarda uma cópia de cada saldo, então dá para desfazer."
        right={<button type="button" onClick={simular} disabled={carregando} className="flex items-center gap-2 text-[11px] font-bold text-gray-300 bg-[#333333] hover:bg-[#3a3a3a] rounded-xl px-3 py-2 disabled:opacity-50">
          {carregando ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />} Atualizar números
        </button>}
      >
        {!sim ? (
          <div className="py-10 text-center"><Loader2 className="w-8 h-8 animate-spin mx-auto text-[#f7931e]" /></div>
        ) : (
          <div className="space-y-5">
            {feito ? (
              <div className="flex items-start gap-3 bg-[#0ca30c]/10 border border-[#0ca30c]/30 rounded-2xl p-4">
                <CheckCircle2 className="w-5 h-5 text-[#3DB39B] shrink-0 mt-0.5" />
                <div className="text-sm text-gray-200 leading-relaxed">
                  <b>Recomeço feito em {quando(estado?.feitoEm)}.</b> {estado?.alunos} saldos zerados, somando {fr(estado?.totalFr || 0)}, e {estado?.duelos} apostas de duelos abertos zeradas.
                </div>
              </div>
            ) : estado?.status === 'desfeito' ? (
              <div className="flex items-start gap-3 bg-yellow-400/10 border border-yellow-400/30 rounded-2xl p-4">
                <RotateCcw className="w-5 h-5 text-yellow-300 shrink-0 mt-0.5" />
                <p className="text-sm text-yellow-100 leading-relaxed">O recomeço de {quando(estado.feitoEm)} foi desfeito em {quando(estado.desfeitoEm)}: {estado.devolvidos} saldos devolvidos. Dá para zerar de novo abaixo.</p>
              </div>
            ) : null}

            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <Numero icon={<Users className="w-4 h-4" />} label="Contas com saldo" valor={`${sim.alunosComSaldo} de ${sim.totalContas}`} />
              <Numero icon={<Coins className="w-4 h-4" />} label="Soma dos saldos" valor={fr(sim.totalFr)} />
              <Numero icon={<Coins className="w-4 h-4" />} label="Maior saldo" valor={fr(sim.maiorSaldo)} />
              <Numero icon={<Swords className="w-4 h-4" />} label="Apostas em duelos abertos" valor={`${sim.duelosComAposta} (${fr(sim.frEmApostas)})`} />
            </div>

            {!feito && (
              <div className="bg-[#222222] rounded-2xl p-5 border border-white/5 space-y-3">
                <p className="text-sm text-gray-200 leading-relaxed">
                  <b>Quando apertar:</b> no lançamento, logo depois que o app novo entrar no ar e antes de avisar os alunos. Os números acima são o que vai ser zerado. As apostas dos duelos ainda abertos também vão a zero, para nenhuma moeda antiga voltar quando o duelo terminar.
                </p>
                {Date.now() < LIBERADO_EM && (
                  <p className="text-[12px] font-bold text-yellow-200 bg-yellow-400/10 border border-yellow-400/30 rounded-xl px-3 py-2">O botão só funciona a partir de 03/01/2027, no lançamento. Até lá dá para ver os números, mas não zerar.</p>
                )}
                <label className="block text-[11px] font-bold text-gray-400" htmlFor="confirma-zerar">Para confirmar, digite ZERAR</label>
                <div className="flex flex-wrap gap-2">
                  <input id="confirma-zerar" value={texto} onChange={e => setTexto(e.target.value.toUpperCase())} autoComplete="off"
                    className="flex-1 min-w-[160px] bg-[#1b1b1b] border border-white/10 rounded-xl px-4 py-3 text-white font-bold tracking-widest outline-none focus:border-[#f7931e]" placeholder="ZERAR" />
                  <button type="button" onClick={zerar} disabled={texto !== 'ZERAR' || !!rodando || Date.now() < LIBERADO_EM}
                    className="flex items-center gap-2 bg-[#d03b3b] hover:bg-[#b83232] text-white font-black text-sm rounded-xl px-5 py-3 disabled:opacity-40 disabled:cursor-not-allowed">
                    {rodando === 'zerar' ? <Loader2 className="w-4 h-4 animate-spin" /> : <AlertTriangle className="w-4 h-4" />} Zerar os saldos de todos
                  </button>
                </div>
              </div>
            )}

            {feito && (
              <div className="bg-[#222222] rounded-2xl p-5 border border-white/5 space-y-3">
                {!verDesfazer ? (
                  <button type="button" onClick={() => setVerDesfazer(true)} className="flex items-center gap-2 text-[12px] font-bold text-gray-400 hover:text-gray-200">
                    <RotateCcw className="w-4 h-4" /> Precisa desfazer?
                  </button>
                ) : (
                  <>
                    <p className="text-sm text-gray-200 leading-relaxed">
                      <b>Desfazer</b> devolve a cada aluno o saldo antigo, <b>somado</b> ao que ele ganhou depois do recomeço, e devolve as apostas dos duelos que ainda não terminaram.
                    </p>
                    <label className="block text-[11px] font-bold text-gray-400" htmlFor="confirma-desfazer">Para confirmar, digite DESFAZER</label>
                    <div className="flex flex-wrap gap-2">
                      <input id="confirma-desfazer" value={textoDesfazer} onChange={e => setTextoDesfazer(e.target.value.toUpperCase())} autoComplete="off"
                        className="flex-1 min-w-[160px] bg-[#1b1b1b] border border-white/10 rounded-xl px-4 py-3 text-white font-bold tracking-widest outline-none focus:border-[#f7931e]" placeholder="DESFAZER" />
                      <button type="button" onClick={desfazer} disabled={textoDesfazer !== 'DESFAZER' || !!rodando}
                        className="flex items-center gap-2 bg-[#333333] hover:bg-[#3a3a3a] text-white font-black text-sm rounded-xl px-5 py-3 disabled:opacity-40 disabled:cursor-not-allowed">
                        {rodando === 'desfazer' ? <Loader2 className="w-4 h-4 animate-spin" /> : <RotateCcw className="w-4 h-4" />} Desfazer o recomeço
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}

            <p className="flex items-start gap-2 text-[11px] text-gray-500 leading-snug">
              <ShieldCheck className="w-4 h-4 shrink-0" /> Só o administrador consegue usar esta aba: o servidor confere a conta antes de qualquer coisa. Apertar duas vezes não zera duas vezes.
            </p>
          </div>
        )}
      </Section>
    </div>
  );
};

export default CoinsTab;
