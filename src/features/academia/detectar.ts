/**
 * Reconhece, no texto do Diário, que o dia teve academia ("fui à academia",
 * "treinei perna", "malhei"...) — pra marcar o bonequinho sozinho ao salvar.
 *
 * Ignora frases negativas ou de intenção ("não fui à academia", "amanhã vou
 * treinar"). Mesma regra em supabase/functions/mcp/index.ts — manter as duas
 * iguais.
 */
const PADROES = [
  /\bacademia\b/,
  /\btreinei\b/,
  /\bmalhei\b/,
  /\bmusculacao\b/,
  /\bcrossfit\b/,
  /\bfui (treinar|malhar)\b/,
  /\bfiz (o |um |meu )?treino\b/,
  /\btreino (de|do|da) (perna|pernas|costas|peito|braco|bracos|ombro|ombros|biceps|triceps|gluteo|gluteos|abdomen|superiores|inferiores|cardio|funcional|personal)\b/,
];

/** Palavras que, logo antes da menção, cancelam: negação ou plano futuro. */
const CANCELA =
  /\b(nao|nem|sem|faltei|pulei|perdi|vou|irei|iremos|vamos|pretendo|quero|queria|preciso|devo|deveria)\b/;

function normalizar(s: string) {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "");
}

export function mencionaAcademia(texto: string | null | undefined): boolean {
  if (!texto) return false;
  for (const frase of normalizar(texto).split(/[.!?;\n]+/)) {
    if (/\bamanha\b/.test(frase)) continue;
    for (const padrao of PADROES) {
      const achou = padrao.exec(frase);
      if (!achou) continue;
      // até 4 palavras antes da menção
      const antes = frase.slice(0, achou.index).trim().split(/\s+/).slice(-4).join(" ");
      if (!CANCELA.test(antes)) return true;
    }
  }
  return false;
}
