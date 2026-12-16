import { supabase } from "@/integrations/supabase/client";
import { mencionaTermos } from "@/lib/mencao";
import { MODELO_ROTINA } from "./modelo";
import type { ItemRotina, NovoItemRotina, StatusRotina } from "./types";
import { itensDoDia } from "./types";

export async function listItensRotina() {
  const { data, error } = await supabase
    .from("rotina_itens")
    .select("*")
    .eq("ativo", true)
    .order("horario", { ascending: true, nullsFirst: false })
    .order("ordem", { ascending: true });
  if (error) throw error;
  return data;
}

export async function salvarItemRotina(id: string | null, input: NovoItemRotina) {
  const { error } = id
    ? await supabase.from("rotina_itens").update(input).eq("id", id)
    : await supabase.from("rotina_itens").insert(input);
  if (error) throw error;
}

/** "Excluir" arquiva: o histórico dos dias passados continua valendo. */
export async function arquivarItemRotina(id: string) {
  const { error } = await supabase.from("rotina_itens").update({ ativo: false }).eq("id", id);
  if (error) throw error;
}

export async function carregarModeloRotina() {
  const { error } = await supabase
    .from("rotina_itens")
    // defaultToNull: false — no insert em lote, campo que falta num item usa o
    // default da coluna (senão vira null e quebra destaque/dias_semana).
    .insert(
      MODELO_ROTINA.map((item, ordem) => ({ ...item, ordem })),
      { defaultToNull: false },
    );
  if (error) throw error;
}

export async function listRegistrosRotina(de: string, ate: string) {
  const { data, error } = await supabase
    .from("rotina_registros")
    .select("*")
    .gte("data", de)
    .lte("data", ate);
  if (error) throw error;
  return data;
}

export type MarcacaoRotina = {
  itemId: string;
  data: string;
  status: StatusRotina;
  oQueHouve?: string | null;
  motivo?: string | null;
};

export async function marcarRotina(m: MarcacaoRotina) {
  const { error } = await supabase.from("rotina_registros").upsert(
    {
      item_id: m.itemId,
      data: m.data,
      status: m.status,
      o_que_houve: m.status === "feito" ? null : (m.oQueHouve ?? null),
      motivo: m.status === "feito" ? null : (m.motivo ?? null),
      origem: "manual",
    },
    { onConflict: "item_id,data" },
  );
  if (error) throw error;
}

export async function desmarcarRotina(itemId: string, data: string) {
  const { error } = await supabase
    .from("rotina_registros")
    .delete()
    .eq("item_id", itemId)
    .eq("data", data);
  if (error) throw error;
}

/** Itens do dia que o texto do Diário diz que foram feitos. */
export function itensMencionados(itens: ItemRotina[], data: string, texto: string) {
  return itensDoDia(itens, data).filter((i) => mencionaTermos(texto, i.palavras_chave));
}

/**
 * Texto do Diário marca como "cumpri" os itens que ele menciona — só os que
 * ainda não têm registro no dia (nunca sobrescreve o que você marcou à mão).
 * Devolve os títulos marcados.
 */
export async function marcarRotinaPeloDiario(itens: ItemRotina[], data: string, texto: string) {
  const alvo = itensMencionados(itens, data, texto);
  if (alvo.length === 0) return [];
  const { data: criados, error } = await supabase
    .from("rotina_registros")
    .upsert(
      alvo.map((i) => ({ item_id: i.id, data, status: "feito", origem: "diario" })),
      { onConflict: "item_id,data", ignoreDuplicates: true },
    )
    .select("item_id");
  if (error) throw error;
  const ids = new Set((criados ?? []).map((c) => c.item_id));
  return alvo.filter((i) => ids.has(i.id)).map((i) => i.titulo);
}
