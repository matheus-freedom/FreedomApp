// Prévia: sem IA nem áudio de verdade.
export const generateAudioFromText = async () => { await new Promise(r => setTimeout(r, 400)); return ''; };
export const translateWordToPortuguese = async (w: string) => `(${w})`;
export const evaluateWritingExercise = async () => ({ score: 82, feedback: 'Convite claro e simpático. Só faltou ajustar o futuro com going to e o verbo depois de can.', annotatedHtml: 'We are going to eat pizza. My sister <span class="error-text">go</span> <span class="improvement-text">is going</span> to make a cake. I hope you can <span class="error-text">to</span> come! <img src=x onerror=alert(1)><script>alert(2)</script>', suggestions: ['Para planos já decididos, use be going to.', 'Depois de can, o verbo vem sem to.'], recommendedTopics: ['Futuro com going to', 'Modal can'] });
export const generateWritingExample = async () => 'Hi Tom! I am having a party next Saturday.';
export const generatePlacementVariation = async () => {};
export const triggerPlacementGeneration = () => {};
export const evaluateWritingPlacement = async () => { await new Promise(r => setTimeout(r, 1500)); return { level: 'B1', score: 74, feedback: '' }; };
