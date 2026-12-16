import { supabase } from "@/integrations/supabase/client";
import { addDias, dataLocalDe, hoje } from "@/lib/data";
import { diaDaSemana } from "@/features/rotina/types";
import { FAMILIA_EVENTOS, FAMILIA_ROTINA, MODELO_PRATOS, ROTINA_PARA_PRATO } from "./modelo";
import type { Alcool, Doce, NovoPrato } from "./types";

export async function listPratos() {
  const { data, error } = await supabase
    .from("pratos")
    .select("*")
    .eq("ativo", true)
    .order("ordem", { ascending: true });
  if (error) throw error;
  return data;
}

export async function salvarPrato(id: string | null, input: NovoPrato) {
  const { error } = id
    ? await supabase.from("pratos").update(input).eq("id", id)
    : await supabase.from("pratos").insert(input);
  if (error) throw error;
}

export async function arquivarPrato(id: string) {
  const { error } = await supabase.from("pratos").update({ ativo: false }).eq("id", id);
  if (error) throw error;
}

/**
 * Primeiro acesso: cria os pratos do modelo, etiqueta os itens do modelo da
 * Rotina e cria os itens de Família (rotina diária + dois eventos semanais).
 */
export async function criarPratosIniciais() {
  const { data: criados, error } = await supabase
    .from("pratos")
    .insert(
      MODELO_PRATOS.map((p, ordem) => ({ ...p, ordem })),
      { defaultToNull: false },
    )
    .select("id, nome");
  if (error) throw error;
  const idDe = (nome: string) => criados.find((p) => p.nome === nome)?.id ?? null;

  const { data: itens, error: e1 } = await supabase
    .from("rotina_itens")
    .select("id, titulo, prato_id, ordem")
    .eq("ativo", true);
  if (e1) throw e1;
  for (const item of itens ?? []) {
    const nome = ROTINA_PARA_PRATO[item.titulo];
    if (!nome || item.prato_id) continue;
    const { error: e2 } = await supabase
      .from("rotina_itens")
      .update({ prato_id: idDe(nome) })
      .eq("id", item.id);
    if (e2) throw e2;
  }

  const familia = idDe("Família");
  if (!(itens ?? []).some((i) => i.titulo === FAMILIA_ROTINA.titulo)) {
    const ordem = Math.max(0, ...(itens ?? []).map((i) => i.ordem)) + 1;
    const { error: e3 } = await supabase
      .from("rotina_itens")
      .insert({ ...FAMILIA_ROTINA, prato_id: familia, ordem });
    if (e3) throw e3;
  }

  const h = hoje();
  const { error: e4 } = await supabase.from("agenda_eventos").insert(
    FAMILIA_EVENTOS.map(({ titulo, diaDaSemana: alvo }) => {
      const data = addDias(h, (alvo - diaDaSemana(h) + 7) % 7);
      return {
        titulo,
        data,
        dia_inteiro: true,
        recorrencia: "semanal",
        cor: "flamingo",
        escopo: "pessoal",
        prato_id: familia,
      };
    }),
    { defaultToNull: false },
  );
  if (e4) throw e4;
}

export async function listAlimentacao(de: string, ate: string) {
  const { data, error } = await supabase
    .from("alimentacao_dias")
    .select("*")
    .gte("data", de)
    .lte("data", ate);
  if (error) throw error;
  return data;
}

export async function salvarAlimentacao(data: string, campos: { alcool?: Alcool; doce?: Doce }) {
  const { error } = await supabase
    .from("alimentacao_dias")
    .upsert({ data, ...campos }, { onConflict: "user_id,data", defaultToNull: false });
  if (error) throw error;
}

/** Total de água por dia local no intervalo. */
export async function aguaPorDiaEntre(de: string, ate: string) {
  const inicio = new Date(`${de}T00:00:00`).toISOString();
  const fim = new Date(`${addDias(ate, 1)}T00:00:00`).toISOString();
  const { data, error } = await supabase
    .from("agua_registros")
    .select("quantidade_ml, registrado_em")
    .gte("registrado_em", inicio)
    .lt("registrado_em", fim);
  if (error) throw error;
  const mapa = new Map<string, number>();
  for (const r of data ?? []) {
    const dia = dataLocalDe(r.registrado_em);
    mapa.set(dia, (mapa.get(dia) ?? 0) + r.quantidade_ml);
  }
  return mapa;
}
