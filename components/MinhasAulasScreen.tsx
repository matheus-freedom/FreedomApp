import React, { useEffect, useState } from 'react';
import { BookOpen, ChevronDown, Download, Home, Loader2, MessageSquare, PenLine, Play, Target } from 'lucide-react';
import { Level, Theme } from '../types';
import { minhasAulas, AulaDoAluno, MinhasAulas } from '../services/minhasAulas';

// ══════════════════════════════════════════════════════════════
// MINHAS AULAS — as aulas que o aluno teve na Freedom, com a
// frequência dele. Tudo vem da chamada que o professor preenche na
// Gestão; a apresentação e o worksheet abrem no LPG por um link próprio.
// ══════════════════════════════════════════════════════════════

const LPG = 'https://freedomlpg.netlify.app/#/aluno';
const STATUS: Record<AulaDoAluno['status'], { label: string; cls: string }> = {
  presente: { label: 'Presente', cls: 'bg-green-500/15 text-green-400' },
  falta: { label: 'Faltou', cls: 'bg-red-500/15 text-red-300' },
  justificada: { label: 'Justificada', cls: 'bg-amber-500/15 text-amber-300' },
};
const dataBR = (iso: string) => new Date(iso + 'T12:00:00').toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: 'short' }).replace(/\./g, '');
const mesBR = (iso: string) => new Date(iso.slice(0, 7) + '-15T12:00:00').toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
// A0 e Kids praticam no nível A1; Business não tem exercício de gramática.
const nivelDoApp = (n?: string | null): Level | null => {
  const u = (n || '').toUpperCase();
  return (Object.values(Level) as string[]).includes(u) ? (u as Level) : u === 'A0' || u === 'KIDS' ? Level.A1 : null;
};
const SEM_HOMEWORK = /^(sem|no|nenhum)\s*(homework|tarefa)?\.?$/i;

interface Props {
  onHome: () => void;
  onPraticar: (level: Level, theme: Theme, topic: string) => void;
}

const MinhasAulasScreen: React.FC<Props> = ({ onHome, onPraticar }) => {
  const [dados, setDados] = useState<MinhasAulas | null>(null);
  const [erro, setErro] = useState('');
  const [aberta, setAberta] = useState<string | null>(null);
  const [vez, setVez] = useState(0);

  useEffect(() => {
    let vale = true;
    setErro(''); setDados(null);
    minhasAulas()
      .then(d => { if (!vale) return; setDados(d); if (d.ligado) setAberta(d.aulas.find(a => a.tema || a.titulo)?.id ?? null); })
      .catch(e => { if (vale) setErro(e instanceof Error ? e.message : 'Não consegui carregar suas aulas.'); });
    return () => { vale = false; };
  }, [vez]);

  const f = dados?.ligado ? dados.frequencia : null;
  return (
    <div className="max-w-3xl mx-auto py-8 space-y-6 animate-fade-in">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-black text-white uppercase tracking-tighter">Minhas aulas</h1>
          {dados?.ligado && dados.turma && (
            <p className="text-sm text-gray-400 font-medium mt-1">
              {[dados.turma.nome, dados.turma.nivel, dados.turma.professor && `Teacher ${dados.turma.professor.split(' ')[0]}`].filter(Boolean).join(' · ')}
            </p>
          )}
        </div>
        <button onClick={onHome} aria-label="Voltar ao início" className="p-3 rounded-2xl bg-[#2a2a2a] text-gray-300 hover:text-white border border-white/10"><Home className="w-5 h-5" /></button>
      </div>

      {!dados && !erro && <div className="py-24 flex justify-center"><Loader2 className="w-10 h-10 text-[#f7931e] animate-spin" /></div>}
      {erro && (
        <div className="p-8 rounded-3xl bg-[#2a2a2a] border border-white/10 text-center">
          <p className="text-gray-300 mb-4">{erro}</p>
          <button onClick={() => setVez(v => v + 1)} className="px-6 py-3 rounded-2xl bg-[#f7931e] text-[#222222] font-black text-sm">Tentar de novo</button>
        </div>
      )}
      {dados && !dados.ligado && (
        <div className="p-8 rounded-3xl bg-[#2a2a2a] border border-white/10 text-center space-y-2">
          <p className="text-white font-black text-lg">Sua conta ainda não está ligada à sua turma</p>
          <p className="text-gray-400 text-sm">Avise a secretaria da Freedom com o seu nome completo. Depois disso, suas aulas e sua frequência aparecem aqui.</p>
        </div>
      )}

      {f && f.total > 0 && (
        <div className="p-6 rounded-3xl bg-[#2a2a2a] border border-white/10">
          <div className="flex items-end justify-between gap-4">
            <div>
              <p className="text-xs font-bold text-gray-400">Sua frequência</p>
              <p className="text-5xl font-black text-white tabular-nums leading-none mt-1">{f.percentual}%</p>
            </div>
            <p className="text-sm text-gray-400 font-medium text-right">
              {f.presencas} de {f.total} aulas<br />{f.faltas} {f.faltas === 1 ? 'falta' : 'faltas'} · {f.justificadas} {f.justificadas === 1 ? 'justificada' : 'justificadas'}
            </p>
          </div>
          <div className="h-2 rounded-full bg-white/10 mt-4 overflow-hidden"><div className="h-full bg-[#f7931e] rounded-full" style={{ width: `${f.percentual}%` }} /></div>
        </div>
      )}
      {dados?.ligado && dados.aulas.length === 0 && <p className="text-center text-gray-400 py-12">Nenhuma aula registrada ainda. Elas aparecem depois que o professor salva a chamada.</p>}

      {dados?.ligado && (
        <ul className="space-y-3">
          {dados.aulas.map((a, i) => {
            const abre = aberta === a.id, st = STATUS[a.status], nivel = nivelDoApp(a.nivel);
            const temMais = !!(a.tema || a.titulo || a.homework || a.recado);
            const novoMes = i === 0 || dados.aulas[i - 1].data.slice(0, 7) !== a.data.slice(0, 7);
            return (
              <React.Fragment key={a.id}>
                {novoMes && <li className="pt-4 text-sm font-bold text-gray-400 first-letter:uppercase">{mesBR(a.data)}</li>}
                <li className="rounded-3xl bg-[#2a2a2a] border border-white/10 overflow-hidden">
                  <button onClick={() => temMais && setAberta(abre ? null : a.id)} aria-expanded={abre} disabled={!temMais} className="w-full p-5 flex items-center gap-4 text-left">
                    <span className="w-20 shrink-0 text-xs font-bold text-gray-400">{dataBR(a.data)}</span>
                    <span className="flex-1 min-w-0">
                      <span className="block font-bold text-white leading-snug">{a.tema || a.titulo || (a.reposicao ? 'Aula de reposição' : 'Aula sem conteúdo registrado')}</span>
                      {a.titulo && a.tema && <span className="block text-sm text-gray-400 truncate">{a.titulo}</span>}
                    </span>
                    <span className={`shrink-0 px-2.5 py-1 rounded-full text-[11px] font-bold ${st.cls}`}>{st.label}</span>
                    {temMais && <ChevronDown className={`w-4 h-4 shrink-0 text-gray-500 transition-transform ${abre ? 'rotate-180' : ''}`} />}
                  </button>
                  {abre && (
                    <div className="px-5 pb-5 space-y-4">
                      {a.recado && (
                        <div className="p-4 rounded-2xl bg-[#f7931e]/10">
                          <p className="text-xs font-bold text-[#f7931e] flex items-center gap-1.5 mb-1"><MessageSquare className="w-3.5 h-3.5" /> Recado {a.professor ? `de ${a.professor}` : 'do professor'}</p>
                          <p className="text-sm text-gray-200 whitespace-pre-line">{a.recado}</p>
                        </div>
                      )}
                      {a.homework && !SEM_HOMEWORK.test(a.homework) && (
                        <div className="p-4 rounded-2xl bg-white/5">
                          <p className="text-xs font-bold text-gray-400 flex items-center gap-1.5 mb-1"><PenLine className="w-3.5 h-3.5" /> Homework</p>
                          <p className="text-sm text-gray-200 whitespace-pre-line">{a.homework}</p>
                        </div>
                      )}
                      <div className="flex flex-wrap gap-2">
                        {a.codigo && <a href={`${LPG}/aula/${a.codigo}`} target="_blank" className="px-4 py-3 rounded-2xl bg-[#f7931e] text-[#222222] font-black text-sm flex items-center gap-2"><Play className="w-4 h-4" /> Ver apresentação</a>}
                        {a.codigo && <a href={`${LPG}/worksheet/${a.codigo}`} target="_blank" className="px-4 py-3 rounded-2xl bg-white/10 text-white font-bold text-sm flex items-center gap-2"><Download className="w-4 h-4" /> Worksheet em PDF</a>}
                        {a.tema && nivel && <button onClick={() => onPraticar(nivel, Theme.Grammar, a.tema!)} className="px-4 py-3 rounded-2xl bg-white/10 text-white font-bold text-sm flex items-center gap-2"><Target className="w-4 h-4" /> Praticar este tema</button>}
                      </div>
                      {!a.codigo && <p className="text-xs text-gray-500 flex items-center gap-1.5"><BookOpen className="w-3.5 h-3.5" /> Esta aula não tem apresentação no app.</p>}
                    </div>
                  )}
                </li>
              </React.Fragment>
            );
          })}
        </ul>
      )}
    </div>
  );
};

export default MinhasAulasScreen;
