/**
 * Quando a tela de autorização do OAuth (/oauth/consent) abre sem login, ela
 * guarda aqui o próprio endereço; depois do login o app volta pra ela em vez
 * de ir pra Home.
 */
export const RETORNO_OAUTH_KEY = "gp-retorno-oauth";

/** Lê e apaga o endereço guardado (só aceita a própria tela de autorização). */
export function consumirRetornoOAuth(): string | null {
  try {
    const destino = sessionStorage.getItem(RETORNO_OAUTH_KEY);
    sessionStorage.removeItem(RETORNO_OAUTH_KEY);
    return destino?.startsWith("/oauth/consent?") ? destino : null;
  } catch {
    return null;
  }
}
