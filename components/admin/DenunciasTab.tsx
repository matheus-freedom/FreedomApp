import React, { useCallback, useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { convivioApi, Denuncia, MOTIVOS } from '../../services/convivioApi';
import { showToast } from '../Toast';
import { Section, Empty } from './ui';

// Denúncias de alunos. As lojas esperam resposta rápida (a Apple fala em
// 24 horas): ver a conversa, bloquear a conta se for o caso e resolver.
const DenunciasTab: React.FC<{ onAbrirAluno: (uid: string) => void; onAbertas?: (n: number) => void }> = ({ onAbrirAluno, onAbertas }) => {
  const [aba, setAba] = useState<Denuncia['situacao']>('aberta');
  const [lista, setLista] = useState<Denuncia[] | null>(null);
  const carregar = useCallback(async () => {
    setLista(null);
    try { const r = await convivioApi.denuncias(aba); setLista(r.denuncias); if (aba === 'aberta') onAbertas?.(r.denuncias.length); }
    catch (e) { setLista([]); showToast(e instanceof Error ? e.message : 'Não consegui carregar as denúncias.', 'error'); }
  }, [aba, onAbertas]);
  useEffect(() => { carregar(); }, [carregar]);
  const mudar = async (d: Denuncia) => {
    try { await convivioApi.resolver(d.id, d.situacao === 'aberta' ? 'resolvida' : 'aberta'); carregar(); }
    catch (e) { showToast(e instanceof Error ? e.message : 'Não consegui salvar.', 'error'); }
  };
  return (
    <Section title="Denúncias" hint="Responda em até 24 horas. Para suspender alguém, abra a ficha do aluno e use Bloquear acesso.">
      <div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
        {(['aberta', 'resolvida'] as const).map(s => (
          <button key={s} type="button" className="v2-botao" aria-pressed={aba === s} onClick={() => setAba(s)} style={{ height: 40, fontSize: 14, opacity: aba === s ? 1 : .6 }}>{s === 'aberta' ? 'Abertas' : 'Resolvidas'}</button>
        ))}
      </div>
      {!lista ? <Loader2 className="w-6 h-6 animate-spin" /> : lista.length === 0 ? <Empty text={aba === 'aberta' ? 'Nenhuma denúncia aberta.' : 'Nenhuma denúncia resolvida.'} /> : lista.map(d => (
        <article key={d.id} className="v2-cartao" style={{ marginBottom: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'baseline' }}>
            <strong style={{ fontSize: 16 }}>{MOTIVOS.find(m => m.id === d.motivo)?.rotulo}</strong>
            <span className="v2-suave" style={{ fontSize: 13 }}>{new Date(d.em).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</span>
          </div>
          <p style={{ margin: 0, fontSize: 15 }}>
            <button type="button" className="v2-link" onClick={() => onAbrirAluno(d.alvo.uid)}>{d.alvo.nome} ({d.alvo.usuario})</button> denunciado por <button type="button" className="v2-link" onClick={() => onAbrirAluno(d.de.uid)}>{d.de.nome} ({d.de.usuario})</button>
          </p>
          {d.detalhe && <p style={{ margin: 0, fontSize: 15 }}>{d.detalhe}</p>}
          {d.conversa.length > 0 && (
            <details>
              <summary style={{ cursor: 'pointer', fontSize: 14, fontWeight: 700 }}>Últimas mensagens ({d.conversa.length})</summary>
              <ul style={{ margin: '8px 0 0', padding: 0, listStyle: 'none', fontSize: 14, lineHeight: 1.5 }}>
                {d.conversa.map((m, i) => <li key={i} style={m.marcada ? { color: '#F7A8B4', fontWeight: 700 } : undefined}><strong>{m.de === 'denunciado' ? d.alvo.nome : d.de.nome}:</strong> {m.texto}</li>)}
              </ul>
            </details>
          )}
          <button type="button" className="v2-botao" style={{ height: 42, fontSize: 14, alignSelf: 'flex-start' }} onClick={() => mudar(d)}>{d.situacao === 'aberta' ? 'Marcar como resolvida' : 'Reabrir'}</button>
        </article>
      ))}
    </Section>
  );
};
export default DenunciasTab;
