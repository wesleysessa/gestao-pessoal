/**
 * Cada publicação troca o nome dos arquivos do app. Quem estava com o app
 * aberto pede um arquivo antigo, que não existe mais, e a tela não carrega.
 * Aqui o app se recarrega sozinho para pegar a versão nova.
 */
const CHAVE = "gp_recarregou_em";
/** Se falhar de novo logo depois, não insiste: evita recarregar sem parar. */
const INTERVALO_MS = 30_000;

window.addEventListener("vite:preloadError", () => {
  if (!navigator.onLine) return;
  try {
    const ultima = Number(sessionStorage.getItem(CHAVE) ?? 0);
    if (Date.now() - ultima < INTERVALO_MS) return;
    sessionStorage.setItem(CHAVE, String(Date.now()));
  } catch {
    return; // sem como lembrar que já recarregou, melhor não arriscar um ciclo
  }
  window.location.reload();
});
