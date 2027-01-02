import React, { useEffect, useMemo, useState } from 'react';
import { Search, X, ChevronLeft, Check, ChevronRight } from 'lucide-react';
import { Level, UserSession } from '../types';
import { CatalogEntry, FRED_CATALOG, FRED_LEVELS, FredProgressDoc, searchCatalog } from '../fredExplains';
import { api } from '../services/api';
import { loadFredDraft } from '../services/fredDraft';
import { nivelInicial } from '../v2/PracticeScreen';
import { VocabEntry, VOCAB_CATALOG, VOCAB_JOURNEYS, vocabDaJornada } from '../vocab';
import { JourneyId, getJourney } from '../journeys';

// ══════════════════════════════════════════════════════════════
// FRED EXPLICA — catálogo de temas (visual da v2)
// ──────────────────────────────────────────────────────────────
// Biblioteca com todos os temas de gramática do A1 ao C1. O aluno
// escolhe o nível (abre no nível dele) e filtra pela situação; a
// busca procura em TODOS os níveis (sem acento/caixa, com sinônimos
// tipo "passado"), porque quem digita "present perfect" quer achar o
// tema, seja qual for o nível marcado.
//
// A tela NÃO carrega o conteúdo das aulas, só dois documentos leves:
// o progresso do aluno (fred_progress/{uid}) e o índice de aulas
// prontas (fred_meta/index). O conteúdo só é baixado quando o aluno
// abre um tema, na FredLessonScreen.
// ══════════════════════════════════════════════════════════════

interface FredExplainsScreenProps {
  user: UserSession;
  onHome: () => void;
  onOpenLesson: (entry: CatalogEntry) => void;
  // Nível pré-selecionado (ex.: quando vem da Journey).
  initialLevel?: Level | null;
  // Aba Vocabulário (30/12): aulas de palavras dos temas das Seasons.
  onOpenVocab?: (entry: VocabEntry) => void;
  initialTab?: 'gramatica' | 'vocabulario';
  initialJourney?: JourneyId;
}

const sem = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

type StatusFilter = 'all' | 'new' | 'progress' | 'done';
const FILTROS: [StatusFilter, string][] = [['all', 'Todos'], ['new', 'Não começados'], ['progress', 'Em andamento'], ['done', 'Concluídos']];

const FredExplainsScreen: React.FC<FredExplainsScreenProps> = ({ user, onHome, onOpenLesson, initialLevel, onOpenVocab, initialTab = 'gramatica', initialJourney = 'freedom' }) => {
  const [aba, setAba] = useState<'gramatica' | 'vocabulario'>(onOpenVocab ? initialTab : 'gramatica');
  const [jornada, setJornada] = useState<JourneyId>(initialJourney);
  const [query, setQuery] = useState('');
  const [level, setLevel] = useState<Level>(() => nivelInicial(user, initialLevel));
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [progress, setProgress] = useState<FredProgressDoc | null>(null);
  const [ready, setReady] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(true);
  const draft = useMemo(() => loadFredDraft(user.userId), [user.userId]);

  useEffect(() => {
    let alive = true;
    (async () => {
      const [p, r] = await Promise.all([api.getFredProgress(user.userId), api.getFredReadyIndex()]);
      if (!alive) return;
      setProgress(p); setReady(r); setLoading(false);
    })();
    return () => { alive = false; };
  }, [user.userId]);

  const lessons = progress?.lessons || {};
  const statusOf = (id: string): 'done' | 'progress' | 'new' => {
    const l = lessons[id];
    if (l?.completedAt) return 'done';
    if (l?.openedAt) return 'progress';
    return 'new';
  };

  const buscando = query.trim().length > 0;
  const results = useMemo(() => {
    const base = searchCatalog(query, buscando ? 'ALL' : level);
    return statusFilter === 'all' ? base : base.filter(c => statusOf(c.id) === statusFilter);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, level, statusFilter, progress]);

  const doNivel = FRED_CATALOG.filter(c => c.level === level);
  const concluidosNivel = doNivel.filter(c => statusOf(c.id) === 'done').length;

  // Vocabulário: os temas da jornada no nível, na ordem dos Steps; a
  // busca procura em todos os temas de todas as jornadas e níveis.
  const vocabDoNivel = useMemo(() => vocabDaJornada(jornada, level), [jornada, level]);
  const vocabResultados = useMemo(() => {
    const q = sem(query.trim());
    const base = q ? VOCAB_CATALOG.filter(e => sem(e.theme).includes(q)) : vocabDoNivel;
    return statusFilter === 'all' ? base : base.filter(e => statusOf(e.id) === statusFilter);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, vocabDoNivel, statusFilter, progress]);
  const vocabConcluidos = vocabDoNivel.filter(e => statusOf(e.id) === 'done').length;
  const ehVocab = aba === 'vocabulario';

  // "Continuar de onde parou": a última aula aberta e não concluída.
  const continueEntry = useMemo(() => {
    let best: { entry: CatalogEntry; at: number } | null = null;
    for (const c of FRED_CATALOG) {
      const l = lessons[c.id];
      if (l?.openedAt && !l.completedAt && (!best || l.openedAt > best.at)) best = { entry: c, at: l.openedAt };
    }
    return best?.entry || null;
  }, [lessons]);

  const situacao = (c: CatalogEntry): React.ReactNode => {
    const st = statusOf(c.id);
    if (st === 'done') return <span className="v2-explica__ok"><Check className="w-4 h-4" strokeWidth={3} aria-hidden="true" /> {lessons[c.id]?.bestPct ?? 0}%</span>;
    if (st === 'progress') return <span className="v2-explica__andamento">{draft?.lessonId === c.id ? `Seção ${Math.max(1, draft.revealed)}` : 'Em andamento'}</span>;
    return null;
  };

  return (
    <div className="v2 v2-explica">
      <header className="v2-explica__topo">
        <button type="button" className="v2-redondo" aria-label="Voltar" onClick={onHome}><ChevronLeft className="w-5 h-5" /></button>
        <div style={{ minWidth: 0 }}>
          <h1 className="v2-explica__titulo">Fred explica</h1>
          <p className="v2-suave" style={{ margin: 0, fontSize: 14, fontWeight: 600 }}>{ehVocab ? 'As palavras de cada step, com áudio e exercícios' : 'Gramática do A1 ao C1, na voz do Fred'}</p>
        </div>
      </header>

      {onOpenVocab && (
        <div className="v2-seg v2-explica__abas" role="radiogroup" aria-label="Tipo de aula">
          <button type="button" role="radio" aria-checked={!ehVocab} className="v2-seg__item" onClick={() => setAba('gramatica')}>Gramática</button>
          <button type="button" role="radio" aria-checked={ehVocab} className="v2-seg__item" onClick={() => setAba('vocabulario')}>Vocabulário</button>
        </div>
      )}

      <div className="v2-explica__busca">
        <Search className="w-5 h-5" aria-hidden="true" />
        <input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder={ehVocab ? 'Buscar: food, hotel, meetings...' : 'Buscar: present perfect, preposições...'} aria-label="Buscar tema" />
        {query && <button type="button" aria-label="Limpar busca" onClick={() => setQuery('')}><X className="w-4 h-4" /></button>}
      </div>

      {ehVocab && !buscando && (
        <div className="v2-explica__jornadas" role="radiogroup" aria-label="Jornada">
          {VOCAB_JOURNEYS.map(j => (
            <button key={j} type="button" role="radio" aria-checked={jornada === j} className="v2-chip" aria-pressed={jornada === j} onClick={() => setJornada(j)}>{getJourney(j).name.replace(' Journey', '')}</button>
          ))}
        </div>
      )}

      {!buscando && (
        <div className="v2-niveis" role="radiogroup" aria-label="Nível">
          {FRED_LEVELS.map(l => (
            <button key={l} type="button" role="radio" aria-checked={level === l} className="v2-niveis__item" onClick={() => setLevel(l)}>{l}</button>
          ))}
        </div>
      )}

      {continueEntry && !buscando && !ehVocab && (
        <button type="button" className="v2-explica__continuar" onClick={() => onOpenLesson(continueEntry)}>
          <span style={{ flex: 1, minWidth: 0 }}>
            <span className="v2-explica__continuar-rotulo">Continuar de onde parou</span>
            <span className="v2-explica__continuar-tema">{continueEntry.topic}</span>
            <span className="v2-explica__continuar-nivel">{continueEntry.level}{draft?.lessonId === continueEntry.id ? ` · seção ${Math.max(1, draft.revealed)}` : ''}</span>
          </span>
          <img src="/fred/fred-professor.webp" alt="" className="v2-explica__continuar-fred" />
        </button>
      )}

      <div className="v2-explica__cabeca-lista">
        {ehVocab ? (
          <>
            <h2>{buscando ? `${vocabResultados.length} ${vocabResultados.length === 1 ? 'tema encontrado' : 'temas encontrados'}` : `${vocabDoNivel.length} temas no ${level}`}</h2>
            {!buscando && <span className="v2-suave">{vocabConcluidos} {vocabConcluidos === 1 ? 'concluído' : 'concluídos'}</span>}
          </>
        ) : (
          <>
            <h2>{buscando ? `${results.length} ${results.length === 1 ? 'tema encontrado' : 'temas encontrados'}` : `${doNivel.length} temas no ${level}`}</h2>
            {!buscando && <span className="v2-suave">{concluidosNivel} {concluidosNivel === 1 ? 'concluído' : 'concluídos'}</span>}
          </>
        )}
      </div>

      <div className="v2-explica__filtros" role="radiogroup" aria-label="Situação">
        {FILTROS.map(([k, label]) => (
          <button key={k} type="button" role="radio" aria-checked={statusFilter === k} className="v2-chip" aria-pressed={statusFilter === k} onClick={() => setStatusFilter(k)}>{label}</button>
        ))}
      </div>

      {loading ? (
        <p className="v2-suave" style={{ textAlign: 'center', padding: '32px 0', fontWeight: 600 }}>Carregando seu progresso...</p>
      ) : ehVocab ? (
        vocabResultados.length === 0 ? (
          <div className="v2-explica__vazio">
            <img src="/fred/fred-motivado.webp" alt="" />
            <p style={{ margin: 0, fontWeight: 800, fontSize: 17 }}>Nenhum tema com essa busca.</p>
            <button type="button" className="v2-botao" style={{ marginTop: 14, height: 46 }} onClick={() => { setQuery(''); setStatusFilter('all'); }}>Limpar filtros</button>
          </div>
        ) : (
          <ul className="v2-explica__lista">
            {vocabResultados.map(e => {
              const st = statusOf(e.id);
              const passo = e.journeys.find(j => j.journey === jornada)?.step ?? e.journeys[0]?.step ?? 0;
              return (
                <li key={e.id}>
                  <button type="button" className={`v2-explica__tema v2-explica__tema--${st}`} onClick={() => onOpenVocab?.(e)}>
                    <span className="v2-explica__num" aria-hidden="true">{passo}</span>
                    <span className="v2-explica__nome" lang="en">
                      {e.theme}
                      {buscando && <span className="v2-explica__selo">{e.level}</span>}
                    </span>
                    {st === 'done'
                      ? <span className="v2-explica__ok"><Check className="w-4 h-4" strokeWidth={3} aria-hidden="true" /> {lessons[e.id]?.bestPct ?? 0}%</span>
                      : st === 'progress' ? <span className="v2-explica__andamento">Em andamento</span>
                      : <ChevronRight className="w-4 h-4 v2-explica__seta" aria-hidden="true" />}
                  </button>
                </li>
              );
            })}
          </ul>
        )
      ) : results.length === 0 ? (
        <div className="v2-explica__vazio">
          <img src="/fred/fred-motivado.webp" alt="" />
          <p style={{ margin: 0, fontWeight: 800, fontSize: 17 }}>Nenhum tema com essa busca.</p>
          <p className="v2-suave" style={{ margin: '4px 0 0' }}>Tente outra palavra ou limpe os filtros.</p>
          <button type="button" className="v2-botao" style={{ marginTop: 14, height: 46 }} onClick={() => { setQuery(''); setStatusFilter('all'); }}>Limpar filtros</button>
        </div>
      ) : (
        <ul className="v2-explica__lista">
          {results.map(c => {
            const st = statusOf(c.id);
            return (
              <li key={c.id}>
                <button type="button" className={`v2-explica__tema v2-explica__tema--${st}`} onClick={() => onOpenLesson(c)}>
                  <span className="v2-explica__num" aria-hidden="true">{c.order + 1}</span>
                  <span className="v2-explica__nome">
                    {c.topic}
                    {buscando && <span className="v2-explica__selo">{c.level}</span>}
                    {c.extra && !buscando && <span className="v2-explica__selo">Extra</span>}
                    {st === 'new' && !ready[c.id] && <span className="v2-visualmente-oculto"> (o Fred prepara na hora, cerca de 1 minuto)</span>}
                  </span>
                  {situacao(c) || <ChevronRight className="w-4 h-4 v2-explica__seta" aria-hidden="true" />}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};

export default FredExplainsScreen;
