// O app do celular, de mentira (só para a prévia): ?app=1 mostra o que é só do app.
export const ehApp = new URLSearchParams(location.search).has('app');
export const avisosLigados = () => false;
export const ligarAvisos = async () => {}; export const desligarAvisos = async () => {};
export const renovarAvisos = async () => {}; export const esquecerAparelho = async () => {};
export const iniciarApp = async () => {}; export const compartilharNoApp = async () => false;
