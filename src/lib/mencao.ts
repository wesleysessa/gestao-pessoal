/**
 * Reconhece, num texto livre (Diário), que algo FOI feito — "fui à academia",
 * "fiz o inglês" — ignorando negação e intenção ("não fui", "amanhã vou",
 * "preciso voltar"). Usado pela academia e pela Rotina do Dia.
 *
 * Mesma regra em supabase/functions/mcp/index.ts — manter as duas iguais.
 */

/** Palavras que, logo antes da menção, cancelam: negação ou plano futuro. */
const CANCELA =
  /\b(nao|nem|sem|faltei|pulei|perdi|vou|irei|iremos|vamos|pretendo|quero|queria|preciso|devo|deveria)\b/;

export function normalizar(s: string) {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "");
}

export function mencionaPadroes(texto: string | null | undefined, padroes: RegExp[]): boolean {
  if (!texto || padroes.length === 0) return false;
  for (const frase of normalizar(texto).split(/[.!?;\n]+/)) {
    if (/\bamanha\b/.test(frase)) continue;
    for (const padrao of padroes) {
      const achou = padrao.exec(frase);
      if (!achou) continue;
      // até 4 palavras antes da menção
      const antes = frase.slice(0, achou.index).trim().split(/\s+/).slice(-4).join(" ");
      if (!CANCELA.test(antes)) return true;
    }
  }
  return false;
}

/** "Café com notícias" → /\bcafe com noticias\b/ (sem acento, sem caixa). */
export function termosParaPadroes(termos: string[]): RegExp[] {
  return termos
    .map((t) => normalizar(t).trim().replace(/\s+/g, " "))
    .filter((t) => t.length >= 2)
    .map((t) => new RegExp(`\\b${t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`));
}

export function mencionaTermos(texto: string | null | undefined, termos: string[]): boolean {
  return mencionaPadroes(texto, termosParaPadroes(termos));
}
