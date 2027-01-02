// ════════════════════════════════════════════════════════════════
// Aulas da turma no app (integração com a Freedom Gestão e o LPG)
// ────────────────────────────────────────────────────────────────
// O servidor (minhas-aulas.js) já entrega tudo pronto; aqui ficam só:
//   - um cache curto por aluno, para o Início e "Minhas aulas" não
//     pedirem a mesma coisa toda vez que o aluno troca de aba;
//   - os textos de data e hora ("Para a aula de ter, 05/01, às 9h");
//   - a ponte entre o step da aula e a Jornada do aluno.
// Quem fala com o servidor continua sendo services/minhasAulas.ts.
// ════════════════════════════════════════════════════════════════
import { useCallback, useEffect, useState } from 'react';
import { minhasAulas, marcarAvisoVisto, MinhasAulas } from '../services/minhasAulas';

// ── Cache por aluno (3 minutos) ─────────────────────────────────
const VALIDADE = 3 * 60 * 1000;
let cache: { uid: string; dados: MinhasAulas; em: number } | null = null;

/**
 * Aulas do aluno. `ativo = false` (visitante) não pede nada.
 * Erro de rede não trava ninguém: o Início simplesmente não mostra o
 * aviso, e a tela "Minhas aulas" mostra a mensagem com "Tentar de novo".
 */
export const useMinhasAulas = (uid: string | undefined, ativo: boolean = true) => {
  const doCache = uid && cache?.uid === uid ? cache.dados : null;
  const [dados, setDados] = useState<MinhasAulas | null>(doCache);
  const [erro, setErro] = useState('');
  const [vez, setVez] = useState(0);

  useEffect(() => {
    if (!uid || !ativo) return;
    if (vez === 0 && cache?.uid === uid && Date.now() - cache.em < VALIDADE) { setDados(cache.dados); return; }
    let vale = true;
    setErro('');
    minhasAulas()
      .then(d => { if (!vale) return; cache = { uid, dados: d, em: Date.now() }; setDados(d); })
      .catch(e => { if (vale) setErro(e instanceof Error ? e.message : 'Não consegui carregar suas aulas agora.'); });
    return () => { vale = false; };
  }, [uid, ativo, vez]);

  const recarregar = useCallback(() => { setDados(null); setVez(v => v + 1); }, []);

  // Marca o aviso como visto na hora (a tela não espera o servidor).
  // Se o pedido falhar, o pior caso é o aviso voltar a ter destaque.
  const marcarVisto = useCallback((id: string) => {
    setDados(d => {
      if (!d || !d.ligado || !d.aviso || d.aviso.id !== id || d.aviso.visto) return d;
      const novo: MinhasAulas = { ...d, aviso: { ...d.aviso, visto: true } };
      if (uid) cache = { uid, dados: novo, em: cache?.em ?? Date.now() };
      return novo;
    });
    marcarAvisoVisto(id).catch(() => {});
  }, [uid]);

  return { dados, erro, recarregar, marcarVisto };
};

// Datas, horas e o step da aula na Jornada: em aulasRegras.ts (só cálculo, testado).
export * from './aulasRegras';
