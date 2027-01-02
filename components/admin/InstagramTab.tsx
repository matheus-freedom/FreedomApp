import React, { useCallback, useEffect, useState } from 'react';
import { Check, Loader2, X, ZoomIn } from 'lucide-react';
import { instaApi, InstaAdminEnvio, InstaStatusEnvio, INSTA_ARROBA } from '../../services/instaApi';
import { showToast } from '../Toast';
import { Section } from './ui';

// ════════════════════════════════════════════════════════════════
// PAINEL ADMIN › INSTAGRAM
// ────────────────────────────────────────────────────────────────
// Prints dos stories com o card do dia. O admin confere se o story
// está publicado e marca @instafreedom_; aprovar credita o bônus (30%
// do XP e das moedas daquele dia, fora do teto diário) e manda um
// recado ao aluno. Recusar também avisa o aluno e libera a vaga da
// semana para ele mandar outro print.
// ════════════════════════════════════════════════════════════════

const fr = (v: number) => `FR$ ${Number(v || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const dataCurta = (ms: number) => new Date(ms).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
const diaLabel = (day: string) => { const [, m, d] = day.split('-'); return `${d}/${m}`; };

const MOTIVOS = [
  `A marcação ${INSTA_ARROBA} não aparece no print`,
  'O print não mostra o story publicado',
  'O card do story não é o card da Freedom',
];

const Imagem: React.FC<{ id: string }> = ({ id }) => {
  const [src, setSrc] = useState<string | null>(null);
  const [grande, setGrande] = useState(false);
  useEffect(() => { let vivo = true; instaApi.adminImagem(id).then(r => vivo && setSrc(r.image)).catch(() => vivo && setSrc('')); return () => { vivo = false; }; }, [id]);
  if (src === null) return <div className="v2-insta-adm__img v2-insta-adm__img--vazio"><Loader2 className="w-6 h-6 animate-spin" /></div>;
  if (!src) return <div className="v2-insta-adm__img v2-insta-adm__img--vazio">Imagem indisponível</div>;
  return (
    <>
      <button type="button" className="v2-insta-adm__img" onClick={() => setGrande(true)} aria-label="Ver o print em tamanho grande">
        <img src={src} alt="Print do story" />
        <span><ZoomIn className="w-4 h-4" /></span>
      </button>
      {grande && (
        <div className="v2-insta-adm__zoom" onClick={() => setGrande(false)} role="dialog" aria-label="Print do story">
          <img src={src} alt="Print do story" />
        </div>
      )}
    </>
  );
};

const InstagramTab: React.FC<{ onPendentes?: (n: number) => void }> = ({ onPendentes }) => {
  const [aba, setAba] = useState<InstaStatusEnvio>('pending');
  const [lista, setLista] = useState<InstaAdminEnvio[] | null>(null);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [motivo, setMotivo] = useState<Record<string, string>>({});

  const carregar = useCallback(async () => {
    setLista(null);
    try {
      const r = await instaApi.adminLista(aba);
      setLista(r.posts);
      if (aba === 'pending') onPendentes?.(r.posts.length);
    } catch (e) { setLista([]); showToast(e instanceof Error ? e.message : 'Erro ao carregar os prints.', 'error'); }
  }, [aba, onPendentes]);
  useEffect(() => { carregar(); }, [carregar]);

  const decidir = async (p: InstaAdminEnvio, aprovar: boolean) => {
    setOcupado(p.id);
    try {
      await instaApi.adminDecidir(p.id, aprovar, motivo[p.id]);
      showToast(aprovar ? `Aprovado: ${p.name || p.username} ganhou +${p.bonusXp} XP e +${fr(p.bonusFr)}.` : `Print de ${p.name || p.username} recusado. O aluno foi avisado.`, aprovar ? 'success' : 'info');
      const resto = (lista || []).filter(x => x.id !== p.id);
      setLista(resto); onPendentes?.(resto.length);
    } catch (e) { showToast(e instanceof Error ? e.message : 'Erro ao decidir.', 'error'); }
    setOcupado(null);
  };

  return (
    <Section title="Stories do card do dia" hint={`Confira se o story está publicado e marca ${INSTA_ARROBA}. Aprovar credita 30% do XP e das moedas do dia do aluno (uma vez por semana) e avisa o aluno.`}>
      <div className="v2-seg" role="radiogroup" aria-label="Situação" style={{ marginBottom: 16, maxWidth: 420 }}>
        {([['pending', 'Aguardando'], ['approved', 'Aprovados'], ['rejected', 'Recusados']] as [InstaStatusEnvio, string][]).map(([k, t]) => (
          <button key={k} type="button" role="radio" aria-checked={aba === k} className="v2-seg__item" onClick={() => setAba(k)}>{t}</button>
        ))}
      </div>

      {!lista ? (
        <div className="flex justify-center py-10"><Loader2 className="w-8 h-8 animate-spin" style={{ color: 'var(--laranja)' }} /></div>
      ) : !lista.length ? (
        <p className="v2-suave" style={{ textAlign: 'center', padding: '28px 0', margin: 0 }}>
          {aba === 'pending' ? 'Nenhum print esperando aprovação.' : aba === 'approved' ? 'Nenhum bônus aprovado ainda.' : 'Nenhum print recusado.'}
        </p>
      ) : (
        <div className="v2-insta-adm">
          {lista.map(p => (
            <article key={p.id} className="v2-insta-adm__item">
              <header>
                <strong>{p.name || p.username}</strong>
                <span>{p.username} · enviado em {dataCurta(p.at)}</span>
              </header>
              <Imagem id={p.id} />
              <dl className="v2-insta-adm__dados">
                <div><dt>Card do dia</dt><dd>{diaLabel(p.day)}</dd></div>
                <div><dt>Exercícios</dt><dd>{p.exercises}</dd></div>
                <div><dt>Ganhou no dia</dt><dd>{p.baseXp} XP · {fr(p.baseFr)}</dd></div>
                <div><dt>Bônus (30%)</dt><dd className="v2-insta-adm__bonus">+{p.bonusXp} XP · +{fr(p.bonusFr)}</dd></div>
              </dl>
              {aba === 'pending' ? (
                <>
                  <label className="v2-insta-adm__motivo">
                    <span>Motivo, se for recusar</span>
                    <input list={`motivos-${p.id}`} value={motivo[p.id] || ''} onChange={e => setMotivo(m => ({ ...m, [p.id]: e.target.value }))} placeholder="O aluno recebe este texto" />
                    <datalist id={`motivos-${p.id}`}>{MOTIVOS.map(m => <option key={m} value={m} />)}</datalist>
                  </label>
                  <div className="v2-insta-adm__botoes">
                    <button type="button" className="v2-botao" disabled={ocupado === p.id} onClick={() => decidir(p, false)}><X className="w-4 h-4" /> Recusar</button>
                    <button type="button" className="v2-botao v2-botao--principal" disabled={ocupado === p.id} onClick={() => decidir(p, true)}>
                      {ocupado === p.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />} Aprovar
                    </button>
                  </div>
                </>
              ) : (
                <p className="v2-suave" style={{ margin: 0, fontSize: 13 }}>
                  {aba === 'approved' ? 'Aprovado' : 'Recusado'}{p.decidedAt ? ` em ${dataCurta(p.decidedAt)}` : ''}{p.reason ? `: ${p.reason}` : '.'}
                </p>
              )}
            </article>
          ))}
        </div>
      )}
    </Section>
  );
};

export default InstagramTab;
