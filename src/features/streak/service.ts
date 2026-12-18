import { supabase } from "@/integrations/supabase/client";
import { dataLocalDe } from "@/lib/data";

/**
 * Processa os dias pendentes (desde o último processado até ontem) e devolve
 * o estado atualizado da streak. Idempotente — seguro chamar toda vez que a
 * Home carrega.
 *
 * Manda o fuso atual do celular (não um fixo) — assim viajar não quebra a
 * chama por causa de um dia fechado no fuso errado.
 */
export async function syncStreak() {
  const fuso = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const { data, error } = await supabase.rpc("sync_streak", { fuso });
  if (error) throw error;
  return data;
}

/**
 * Dias (no fuso do celular) em que a skill Livros foi chamada no Claude.
 * Conversar sobre um livro pela skill conta como leitura na Chama Acesa.
 */
export async function listDiasSkillLivros(): Promise<string[]> {
  const { data, error } = await supabase
    .from("skill_sessoes")
    .select("inicio")
    .eq("skill", "livros")
    .order("inicio", { ascending: false })
    .limit(500);
  if (error) throw error;
  return [...new Set((data ?? []).map((s) => dataLocalDe(s.inicio)))];
}
