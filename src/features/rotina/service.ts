import { supabase } from "@/integrations/supabase/client";
import { addDias, dataLocalDe, hoje } from "@/lib/data";
import { mencionaTermos } from "@/lib/mencao";
import { MODELO_ROTINA } from "./modelo";
import type { ItemRotina, NovoItemRotina, StatusRotina } from "./types";
import { diaDaSemana, itensDoDia } from "./types";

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
  // Só um item pode ficar ligado ao deitar e um ao acordar: liga este,
  // desliga os outros.
  for (const coluna of ["sono_limite", "acordar_limite"] as const) {
    if (!input[coluna]) continue;
    let q = supabase
      .from("rotina_itens")
      .update(coluna === "sono_limite" ? { sono_limite: null } : { acordar_limite: null })
      .not(coluna, "is", null);
    if (id) q = q.neq("id", id);
    const { error: e0 } = await q;
    if (e0) throw e0;
  }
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
  /** "HH:MM" — só para Cumpri / Cumpri, mas diferente. */
  realizadoEm?: string | null;
};

export async function marcarRotina(m: MarcacaoRotina) {
  const { error } = await supabase.from("rotina_registros").upsert(
    {
      item_id: m.itemId,
      data: m.data,
      status: m.status,
      o_que_houve: m.status === "feito" ? null : (m.oQueHouve ?? null),
      motivo: m.status === "feito" ? null : (m.motivo ?? null),
      realizado_em: m.status === "nao_feito" ? null : (m.realizadoEm ?? null),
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

const pad = (n: number) => String(n).padStart(2, "0");

type MarcacaoPulseira = { titulo: string; marcados: number };
type DiaPulseira = { hhmm: string; status: string; texto: string };

/**
 * Marca os itens ligados à pulseira, só nos dias sem marcação (nunca
 * sobrescreve). Usa o fuso do celular.
 * - Deitar (`sono_limite`): horário em que pegou no sono. A noite é do dia em
 *   que deitou: começou entre 0h e 12h → dia anterior, e conta como depois do
 *   limite.
 * - Acordar (`acordar_limite`): horário em que acordou (`sono_fim`), no dia em
 *   que acordou. Não vale no sábado nem no domingo.
 * Devolve um resultado por item ligado.
 */
export async function marcarRotinaPelaPulseira(): Promise<MarcacaoPulseira[]> {
  const { data: itens, error: e1 } = await supabase
    .from("rotina_itens")
    .select("id, titulo, dias_semana, sono_limite, acordar_limite, created_at")
    .eq("ativo", true)
    .or("sono_limite.not.is.null,acordar_limite.not.is.null");
  if (e1) throw e1;
  if (!itens?.length) return [];
  const { data: noites, error: e2 } = await supabase
    .from("google_health_dados")
    .select("sono_inicio, sono_fim")
    .gte("data", addDias(hoje(), -7));
  if (e2) throw e2;

  const resultados: MarcacaoPulseira[] = [];
  for (const item of itens) {
    const criadoEm = dataLocalDe(item.created_at);
    const vale = (dia: string) =>
      dia >= criadoEm && (!item.dias_semana?.length || item.dias_semana.includes(diaDaSemana(dia)));

    if (item.sono_limite) {
      const limite = item.sono_limite.slice(0, 5);
      const porNoite = new Map<string, DiaPulseira>();
      for (const n of noites ?? []) {
        if (!n.sono_inicio) continue;
        const inicio = new Date(n.sono_inicio);
        const h = inicio.getHours();
        const noite = h < 12 ? addDias(dataLocalDe(inicio), -1) : dataLocalDe(inicio);
        if (!vale(noite)) continue;
        const hhmm = `${pad(h)}:${pad(inicio.getMinutes())}`;
        const cumpriu = h >= 12 && hhmm <= limite;
        porNoite.set(noite, {
          hhmm,
          status: cumpriu ? "feito" : "nao_feito",
          texto: `Pulseira: dormiu às ${h}h${pad(inicio.getMinutes())}`,
        });
      }
      resultados.push({ titulo: item.titulo, marcados: await gravarPulseira(item.id, porNoite) });
    }

    if (item.acordar_limite) {
      const limite = item.acordar_limite.slice(0, 5);
      const porDia = new Map<string, DiaPulseira>();
      for (const n of noites ?? []) {
        if (!n.sono_fim) continue;
        const fim = new Date(n.sono_fim);
        const dia = dataLocalDe(fim);
        if (!vale(dia)) continue;
        // Fim de semana (domingo = 0, sábado = 6): o horário de acordar não vale.
        const dow = diaDaSemana(dia);
        if (dow === 0 || dow === 6) continue;
        const h = fim.getHours();
        const hhmm = `${pad(h)}:${pad(fim.getMinutes())}`;
        porDia.set(dia, {
          hhmm,
          status: hhmm <= limite ? "feito" : "nao_feito",
          texto: `Pulseira: acordou às ${h}h${pad(fim.getMinutes())}`,
        });
      }
      resultados.push({ titulo: item.titulo, marcados: await gravarPulseira(item.id, porDia) });
    }
  }
  return resultados;
}

/** Grava as marcações da pulseira de um item; devolve quantos dias marcou. */
async function gravarPulseira(itemId: string, porDia: Map<string, DiaPulseira>) {
  if (porDia.size === 0) return 0;
  const { data: criados, error: e3 } = await supabase
    .from("rotina_registros")
    .upsert(
      [...porDia].map(([data, { hhmm, status, texto }]) => ({
        item_id: itemId,
        data,
        status,
        o_que_houve: status === "feito" ? texto : null,
        motivo: status === "feito" ? null : texto,
        realizado_em: hhmm,
        origem: "pulseira",
      })),
      { onConflict: "item_id,data", ignoreDuplicates: true },
    )
    .select("id");
  if (e3) throw e3;
  return criados?.length ?? 0;
}
