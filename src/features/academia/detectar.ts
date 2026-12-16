import { mencionaPadroes } from "@/lib/mencao";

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

export function mencionaAcademia(texto: string | null | undefined): boolean {
  return mencionaPadroes(texto, PADROES);
}
