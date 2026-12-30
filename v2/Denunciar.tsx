import React, { useState } from 'react';
import Folha from './Folha';
import { convivioApi, MOTIVOS, MotivoDenuncia } from '../services/convivioApi';
import { showToast } from '../components/Toast';

interface Props { alvo: { userId: string; nome: string }; mensagemId?: string; onFechar: () => void; onBloqueado?: () => void }

const Denunciar: React.FC<Props> = ({ alvo, mensagemId, onFechar, onBloqueado }) => {
  const [motivo, setMotivo] = useState<MotivoDenuncia | null>(null);
  const [detalhe, setDetalhe] = useState('');
  const [bloquear, setBloquear] = useState(true);
  const [enviando, setEnviando] = useState(false);

  const enviar = async () => {
    if (!motivo || enviando) return;
    setEnviando(true);
    try {
      await convivioApi.denunciar(alvo.userId, motivo, detalhe, mensagemId);
      if (bloquear) { await convivioApi.bloquear(alvo.userId); onBloqueado?.(); }
      showToast('Denúncia enviada. A escola vai analisar.', 'success');
      onFechar();
    } catch (e) { showToast(e instanceof Error ? e.message : 'Não consegui enviar a denúncia.', 'error'); setEnviando(false); }
  };

  return (
    <Folha titulo={`Denunciar ${alvo.nome}`} onFechar={onFechar}>
      <p className="v2-suave" style={{ margin: 0, fontSize: 15, lineHeight: 1.5 }}>A escola recebe a denúncia com as últimas mensagens da conversa. A pessoa não fica sabendo quem denunciou.</p>
      <div role="radiogroup" aria-label="Motivo" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {MOTIVOS.map(m => (
          <label key={m.id} style={{ display: 'flex', alignItems: 'center', gap: 12, minHeight: 48, padding: '0 14px', borderRadius: 14, background: 'var(--superficie-2)', fontSize: 16, fontWeight: 700, cursor: 'pointer' }}>
            <input type="radio" name="motivo" checked={motivo === m.id} onChange={() => setMotivo(m.id)} style={{ width: 20, height: 20, accentColor: 'var(--laranja)' }} />{m.rotulo}
          </label>
        ))}
      </div>
      <textarea className="v2-campo" value={detalhe} onChange={e => setDetalhe(e.target.value)} maxLength={500} rows={3} aria-label="Conte o que aconteceu (opcional)"
        placeholder="Conte o que aconteceu (opcional)" style={{ height: 'auto', padding: 14, resize: 'vertical' }} />
      <label style={{ display: 'flex', alignItems: 'center', gap: 12, minHeight: 44, fontSize: 15, fontWeight: 700 }}>
        <input type="checkbox" checked={bloquear} onChange={e => setBloquear(e.target.checked)} style={{ width: 20, height: 20, accentColor: 'var(--laranja)' }} />Bloquear esta pessoa também
      </label>
      <button type="button" className="v2-botao v2-botao--principal v2-botao--largo" style={{ height: 56, fontSize: 17 }} disabled={!motivo || enviando} onClick={enviar}>{enviando ? 'Enviando' : 'Enviar denúncia'}</button>
      <button type="button" className="v2-botao v2-botao--largo" style={{ height: 52 }} onClick={onFechar}>Cancelar</button>
    </Folha>
  );
};
export default Denunciar;
