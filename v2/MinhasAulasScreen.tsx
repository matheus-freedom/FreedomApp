import React, { useEffect, useMemo, useState } from 'react';
import { ChevronDown, FileText, MessageCircle, PenLine, Play, Target } from 'lucide-react';
import { Level, Theme, UserSession } from '../types';
import { AulaDoAluno } from '../services/minhasAulas';
import { FREEDOM_WHATSAPP_URL } from '../services/christmasApi';
import Topo from './Topo';
import { useMinhasAulas, mesPorExtenso, diaDaSemana, diaDoMes } from './aulas';

// ════════════════════════════════════════════════════════════════
// MINHAS AULAS (v2) — as aulas que o aluno teve na Freedom.
// ────────────────────────────────────────────────────────────────
// Frequência no topo (no computador, numa coluna à direita) e a lista
// por mês: data, título da aula no LPG (tema gramatical embaixo), presença,
// homework e recado do professor. Tudo
// vem da chamada que o professor preenche na Freedom Gestão; a
// apresentação e o worksheet abrem no LPG, em outra aba, só quando a
// aula tem código. Abre pelo Início e pelo Perfil.
// Substitui components/MinhasAulasScreen.tsx (a versão no visual antigo).
// ════════════════════════════════════════════════════════════════

const LPG = 'https://freedomlpg.netlify.app/#/aluno';

const PRESENCA: Record<AulaDoAluno['status'], string> = { presente: 'Presente', falta: 'Faltou', justificada: 'Justificada' };

// "Sem homework", "no homework", "nenhuma tarefa": não vale um bloco.
const SEM_HOMEWORK = /^(sem|no|nenhum|nenhuma)\s*(homework|tarefa)?\.?$/i;

// A0 e Kids praticam no nível A1; nível desconhecido não oferece praticar.
const nivelDoApp = (n?: string | null): Level | null => {
  const u = (n || '').trim().toUpperCase();
  return (Object.values(Level) as string[]).includes(u) ? (u as Level) : u === 'A0' || u === 'KIDS' ? Level.A1 : null;
};

const temConteudo = (a: AulaDoAluno) => !!(a.tema || a.titulo || (a.homework && !SEM_HOMEWORK.test(a.homework.trim())) || a.recado || a.codigo);

interface Props {
  user: UserSession;
  onVoltar: () => void;
  onPraticar: (level: Level, theme: Theme, topic: string) => void;
}

const MinhasAulasScreen: React.FC<Props> = ({ user, onVoltar, onPraticar }) => {
  const { dados, erro, recarregar } = useMinhasAulas(user.userId, true);
  const [aberta, setAberta] = useState<string | null>(null);

  // Abre a aula mais recente que tem algo para mostrar.
  useEffect(() => {
    if (dados?.ligado && aberta === null) setAberta(dados.aulas.find(temConteudo)?.id ?? '');
  }, [dados, aberta]);

  const meses = useMemo(() => {
    if (!dados?.ligado) return [];
    const grupos: { mes: string; aulas: AulaDoAluno[] }[] = [];
    dados.aulas.forEach(a => {
      const mes = a.data.slice(0, 7);
      if (grupos[grupos.length - 1]?.mes !== mes) grupos.push({ mes, aulas: [] });
      grupos[grupos.length - 1].aulas.push(a);
    });
    return grupos;
  }, [dados]);

  const turma = dados?.ligado ? dados.turma : null;
  const sub = turma
    ? [turma.nome, turma.nivel, turma.professor && `Teacher ${turma.professor.split(' ')[0]}`].filter(Boolean).join(', ')
    : 'Presença, homework e materiais das aulas';
  const f = dados?.ligado ? dados.frequencia : null;
  // Frequência sempre na mesma cor e com uma frase que olha para frente
  // (decisão do Matheus, 30/12): um número vermelho desanima justamente o
  // aluno que mais precisa voltar para as aulas.
  const fraseFreq = !f ? '' : f.presencas === 0 ? 'Sua turma te espera na próxima aula'
    : `${f.presencas} ${f.presencas === 1 ? 'aula' : 'aulas'} com a turma até agora`;

  return (
    <main className="v2 v2-tela v2-aulas">
      <Topo titulo="Minhas aulas" sub={sub} onVoltar={onVoltar} />

      {!dados && !erro && (
        <div className="v2-carregando" role="status" style={{ flexDirection: 'column', alignItems: 'center', gap: 14, padding: '80px 0' }}>
          <span className="v2-girando" style={{ width: 34, height: 34 }} />
          <p className="v2-suave" style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>Carregando suas aulas</p>
        </div>
      )}

      {!dados && erro && (
        <div className="v2-cartao v2-vazio">
          <img src="/fred/fred-ops.webp" alt="" />
          <strong>Não consegui carregar suas aulas</strong>
          <p>{erro}</p>
          <button type="button" className="v2-botao v2-botao--principal" style={{ marginTop: 8 }} onClick={recarregar}>Tentar de novo</button>
        </div>
      )}

      {dados && !dados.ligado && (
        <div className="v2-cartao v2-vazio">
          <img src="/fred/fred-professor.webp" alt="" />
          <strong>Sua conta ainda não está ligada à sua turma</strong>
          <p>É só falar com a escola: mande uma mensagem para a secretaria da Freedom com o seu nome completo. Depois disso, suas aulas, sua frequência e o step de cada aula aparecem aqui.</p>
          <a href={FREEDOM_WHATSAPP_URL} target="_blank" rel="noopener noreferrer" className="v2-botao v2-botao--principal" style={{ marginTop: 8, textDecoration: 'none' }}>
            <MessageCircle size={18} /> Falar com a escola
          </a>
        </div>
      )}

      {dados?.ligado && (
        <div className="v2-aulas__grade">
          <aside className="v2-aulas__resumo">
            <section className="v2-cartao v2-aulas__freq" aria-label="Sua frequência">
              <p className="v2-aulas__freq-rotulo">Sua frequência</p>
              {f && f.total > 0 && f.percentual !== null ? (
                <>
                  <p className="v2-aulas__freq-pct">{f.percentual}%</p>
                  <div className="v2-aulas__freq-barra" aria-hidden="true"><div style={{ width: `${f.percentual}%` }} /></div>
                  <p className="v2-suave" style={{ margin: '10px 0 0', fontSize: 14, fontWeight: 600 }}>{fraseFreq}</p>
                  <dl className="v2-aulas__contas">
                    <div><dt>Presenças</dt><dd>{f.presencas}</dd></div>
                    <div><dt>Faltas</dt><dd>{f.faltas}</dd></div>
                    <div><dt>Justificadas</dt><dd>{f.justificadas}</dd></div>
                  </dl>
                </>
              ) : (
                <p className="v2-suave" style={{ margin: '6px 0 0', fontSize: 14, fontWeight: 500 }}>Aparece depois da primeira chamada.</p>
              )}
            </section>
          </aside>

          <section className="v2-aulas__lista" aria-label="Aulas">
            {dados.aulas.length === 0 ? (
              <div className="v2-cartao v2-vazio">
                <img src="/fred/fred-professor.webp" alt="" />
                <strong>Nenhuma aula registrada ainda</strong>
                <p>As aulas aparecem aqui depois que o professor salva a chamada na plataforma da escola.</p>
              </div>
            ) : meses.map(({ mes, aulas }) => (
              <div key={mes}>
                <h2 className="v2-subtitulo">{mesPorExtenso(mes)}</h2>
                <ul className="v2-aulas__itens">
                  {aulas.map(a => {
                    const abre = aberta === a.id;
                    const mais = temConteudo(a);
                    const nivel = nivelDoApp(a.nivel);
                    const homework = a.homework && !SEM_HOMEWORK.test(a.homework.trim()) ? a.homework : '';
                    // O título da aula no LPG vem em destaque; o tema gramatical fica na
                    // linha de baixo (pedido do Matheus, 30/12: para a maioria dos alunos
                    // o tema gramatical importa pouco). Sem título, o tema sobe.
                    const titulo = a.titulo || a.tema || (a.reposicao ? 'Aula de reposição' : 'Aula sem conteúdo registrado');
                    const detalhes = [a.titulo && a.tema && a.tema !== a.titulo ? a.tema : '', a.reposicao ? 'Reposição' : '', a.sessao === 2 ? '2ª aula do dia' : ''].filter(Boolean).join(', ');
                    return (
                      <li key={a.id} className={`v2-aula-item${abre ? ' v2-aula-item--aberta' : ''}`}>
                        <button type="button" className="v2-aula-item__topo" onClick={() => mais && setAberta(abre ? '' : a.id)} aria-expanded={mais ? abre : undefined} disabled={!mais}>
                          <span className="v2-aula-item__data" aria-label={`${diaDaSemana(a.data)}, dia ${diaDoMes(a.data)}`}>
                            <span>{diaDaSemana(a.data)}</span><strong>{diaDoMes(a.data)}</strong>
                          </span>
                          <span className="v2-aula-item__texto">
                            <span className="v2-aula-item__tema">{titulo}</span>
                            {detalhes && <span className="v2-aula-item__meta">{detalhes}</span>}
                          </span>
                          <span className={`v2-aula-item__presenca v2-aula-item__presenca--${a.status}`}>{PRESENCA[a.status]}</span>
                          {mais && <ChevronDown size={18} className="v2-aula-item__seta" aria-hidden="true" />}
                        </button>
                        {abre && (
                          <div className="v2-aula-item__corpo">
                            {a.recado && (
                              <div className="v2-aula-item__bloco v2-aula-item__bloco--recado">
                                <p className="v2-aula-item__bloco-rotulo"><MessageCircle size={15} /> Recado {a.professor ? `de ${a.professor}` : 'do professor'}</p>
                                <p className="v2-aula-item__bloco-texto">{a.recado}</p>
                              </div>
                            )}
                            {homework && (
                              <div className="v2-aula-item__bloco">
                                <p className="v2-aula-item__bloco-rotulo"><PenLine size={15} /> Homework</p>
                                <p className="v2-aula-item__bloco-texto">{homework}</p>
                              </div>
                            )}
                            {(a.codigo || (a.tema && nivel)) && (
                              <div className="v2-aula-item__botoes">
                                {a.codigo && (
                                  <a className="v2-botao v2-botao--principal" href={`${LPG}/aula/${encodeURIComponent(a.codigo)}`} target="_blank" rel="noopener noreferrer">
                                    <Play size={17} /> Ver apresentação
                                  </a>
                                )}
                                {a.codigo && (
                                  <a className="v2-botao" href={`${LPG}/worksheet/${encodeURIComponent(a.codigo)}`} target="_blank" rel="noopener noreferrer">
                                    <FileText size={17} /> Worksheet
                                  </a>
                                )}
                                {a.tema && nivel && (
                                  <button type="button" className="v2-botao v2-aula-item__praticar" onClick={() => onPraticar(nivel, Theme.Grammar, a.tema!)}>
                                    <Target size={17} /> Praticar este tema
                                  </button>
                                )}
                              </div>
                            )}
                            {!a.codigo && <p className="v2-aula-item__nota">Esta aula não tem apresentação nem worksheet no app.</p>}
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </section>
        </div>
      )}
    </main>
  );
};

export default MinhasAulasScreen;
