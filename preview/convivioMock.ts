// Mensagens, denúncia e exclusão, de mentira (só para a prévia).
export const MOTIVOS = [
  { id: 'ofensa', rotulo: 'Ofensa ou xingamento' }, { id: 'assedio', rotulo: 'Assédio ou perseguição' }, { id: 'conteudo_sexual', rotulo: 'Conteúdo sexual' },
  { id: 'spam', rotulo: 'Propaganda ou golpe' }, { id: 'outro', rotulo: 'Outro motivo' },
];
const ok = async () => ({ ok: true });
export const convivioApi = {
  enviar: ok, bloquear: ok, desbloquear: ok, denunciar: ok, resolver: ok,
  denuncias: async () => ({ denuncias: [{ id: 'd1', situacao: 'aberta', em: Date.now() - 36e5, motivo: 'ofensa', detalhe: 'Me xingou depois do duelo.', de: { uid: 'u1', nome: 'Ana Souza', usuario: '@ana.souza' }, alvo: { uid: 'u2', nome: 'Bruno Lima', usuario: '@bruno' },
    conversa: [{ de: 'quem denunciou', texto: 'Good game!', em: 1, marcada: false }, { de: 'denunciado', texto: 'Mensagem denunciada', em: 2, marcada: true }] }] }),
};
export const excluirMinhaConta = async (senha: string) => { if (senha !== '123') throw new Error('Senha incorreta.'); };
export const contaExcluida = () => alert('conta excluída');
