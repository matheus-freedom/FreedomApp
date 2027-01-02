import { useEffect, useRef } from 'react';

// ════════════════════════════════════════════════════════════════
// Botão voltar do celular e do navegador (v2)
// ────────────────────────────────────────────────────────────────
// O app troca de tela mudando um "status" na memória, sem mudar o
// endereço. Para o navegador, então, o aluno nunca saiu da primeira
// página, e o voltar do Android fechava o app no meio de um exercício.
//
// Como resolvemos, sem reescrever a navegação inteira:
//   • fora das telas "raiz" (Início, login…), deixamos UMA entrada
//     extra no histórico do navegador;
//   • quando o aluno aperta voltar, o navegador consome essa entrada
//     e avisa (evento popstate). Aí chamamos onBack, que leva para a
//     tela de cima (exercício → Jornada, aula → catálogo, aba → Início);
//   • se a tela de destino ainda não é raiz, recolocamos a entrada,
//     para o próximo voltar também funcionar;
//   • chegou ao Início por um botão do app? Tiramos a entrada que
//     sobrou, para o voltar seguinte sair do app de primeira.
// ════════════════════════════════════════════════════════════════

export function useBackButton(status: string, roots: string[], onBack: () => void) {
  const armed = useRef(false);        // existe a nossa entrada no histórico?
  const ignoreNext = useRef(false);   // o próximo popstate fomos nós que causamos
  const onBackRef = useRef(onBack);
  const statusRef = useRef(status);
  const rootsRef = useRef(roots);
  onBackRef.current = onBack;
  statusRef.current = status;
  rootsRef.current = roots;

  const rootsKey = roots.join('|');
  useEffect(() => {
    const isRoot = rootsKey.split('|').includes(status);
    if (!isRoot && !armed.current) {
      window.history.pushState({ freedomApp: true }, '');
      armed.current = true;
    } else if (isRoot && armed.current) {
      armed.current = false;
      ignoreNext.current = true;
      window.history.back();
    }
  }, [status, rootsKey]);

  useEffect(() => {
    const onPop = () => {
      if (ignoreNext.current) { ignoreNext.current = false; return; }
      armed.current = false;
      onBackRef.current();
      // Se a tela de destino é igual à atual (nada mudou), o efeito
      // acima não roda de novo; confere aqui depois da troca de tela.
      setTimeout(() => {
        if (!rootsRef.current.includes(statusRef.current) && !armed.current) {
          window.history.pushState({ freedomApp: true }, '');
          armed.current = true;
        }
      }, 0);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
}
