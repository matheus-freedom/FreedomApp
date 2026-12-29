// Prévia: histórico do chat do Fred sem Firebase.
export const MAX_SAVED_MESSAGES = 80;
export const MAX_LISTED = 40;
export const RESUME_WINDOW = 6 * 60 * 60 * 1000;
export type FredChatSummary = any;
export const buildSummary = (m: any[]) => ({ title: m.find(x => x.role === 'user')?.text || '', preview: '' });
export const toStorable = (m: any[]) => m;
export const fredChatHistory = {
  save: async () => {},
  list: async () => [
    { id: 'c1', title: 'Diferença entre for e since', preview: 'For é duração; since é o ponto de partida…', updatedAt: Date.now() - 3600e3, createdAt: 0, count: 4 },
    { id: 'c2', title: 'Como usar "used to"', preview: 'Used to fala de hábitos do passado…', updatedAt: Date.now() - 2 * 864e5, createdAt: 0, count: 6 },
  ],
  get: async () => null,
  remove: async () => {},
};
export const getActiveChat = () => null;
export const setActiveChat = () => {};
