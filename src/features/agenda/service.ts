import { supabase } from "@/integrations/supabase/client";
import { dataLocalDe } from "@/lib/data";
import type { Evento, NovoEvento, Ocorrencia } from "./types";

export const FOTOS_BUCKET = "agenda-fotos";

export async function listEventos() {
  const { data, error } = await supabase.from("agenda_eventos").select("*").order("data");
  if (error) throw error;
  return data;
}

/** Retorna a linha criada — precisamos do id pra poder anexar fotos em seguida. */
/** `kanban_cartao_id` só vem quando o evento nasce de um cartão do Kanban. */
export async function createEvento(input: NovoEvento & { kanban_cartao_id?: string | null }) {
  const { data, error } = await supabase.from("agenda_eventos").insert(input).select("*").single();
  if (error) throw error;
  return data;
}

export async function updateEvento(id: string, input: NovoEvento) {
  const { error } = await supabase.from("agenda_eventos").update(input).eq("id", id);
  if (error) throw error;
}

/**
 * Altera só UMA ocorrência de um evento recorrente: a série ganha a data como
 * exceção (some naquele dia) e nasce um evento avulso com a versão alterada.
 * A conclusão e a posição manual daquele dia passam para o avulso.
 * Os meses/semanas seguintes ficam como estavam.
 */
export async function editarSoUmaOcorrencia(
  evento: Evento,
  dataOcorrencia: string,
  input: NovoEvento,
) {
  const { data: novo, error } = await supabase
    .from("agenda_eventos")
    .insert({ ...input, recorrencia: "nenhuma", recorrencia_fim: null })
    .select("*")
    .single();
  if (error) throw error;

  await adicionarExcecao(evento, dataOcorrencia);

  await supabase
    .from("agenda_conclusoes")
    .update({ evento_id: novo.id, data: novo.data })
    .eq("evento_id", evento.id)
    .eq("data", dataOcorrencia);
  await supabase
    .from("agenda_ordem")
    .delete()
    .eq("evento_id", evento.id)
    .eq("data", dataOcorrencia);
  return novo;
}

/** Tira só uma data da série (os demais dias continuam). */
export async function adicionarExcecao(evento: Evento, dataOcorrencia: string) {
  const excecoes = Array.from(new Set([...(evento.excecoes ?? []), dataOcorrencia])).sort();
  const { error } = await supabase.from("agenda_eventos").update({ excecoes }).eq("id", evento.id);
  if (error) throw error;
}

export async function deleteEvento(id: string) {
  const { error } = await supabase.from("agenda_eventos").delete().eq("id", id);
  if (error) throw error;
}

export async function listFotosEvento(eventoId: string) {
  const { data, error } = await supabase
    .from("agenda_fotos")
    .select("*")
    .eq("evento_id", eventoId)
    .order("created_at", { ascending: true });
  if (error) throw error;
  return data;
}

export async function uploadFotoEvento(eventoId: string, userId: string, file: File) {
  const ext = file.name.split(".").pop()?.toLowerCase() || "jpg";
  const path = `${userId}/${eventoId}/${crypto.randomUUID()}.${ext}`;
  const { error: uploadError } = await supabase.storage.from(FOTOS_BUCKET).upload(path, file, {
    cacheControl: "3600",
    upsert: false,
    contentType: file.type,
  });
  if (uploadError) throw uploadError;
  const { error } = await supabase
    .from("agenda_fotos")
    .insert({ evento_id: eventoId, storage_path: path });
  if (error) throw error;
}

export async function deleteFotoEvento(id: string, storagePath: string) {
  await supabase.storage.from(FOTOS_BUCKET).remove([storagePath]);
  const { error } = await supabase.from("agenda_fotos").delete().eq("id", id);
  if (error) throw error;
}

export async function listConclusoes() {
  const { data, error } = await supabase.from("agenda_conclusoes").select("*");
  if (error) throw error;
  return data;
}

export async function marcarConcluido(eventoId: string, data: string) {
  const { error } = await supabase.from("agenda_conclusoes").insert({ evento_id: eventoId, data });
  if (error) throw error;
}

export async function desmarcarConcluido(id: string) {
  const { error } = await supabase.from("agenda_conclusoes").delete().eq("id", id);
  if (error) throw error;
}

/** Mais recentes primeiro: se um dia passar do limite de linhas da API, só dias antigos ficam de fora. */
export async function listOrdem() {
  const { data, error } = await supabase
    .from("agenda_ordem")
    .select("evento_id, data, posicao")
    .order("data", { ascending: false });
  if (error) throw error;
  return data;
}

/** Grava a ordem de um dia inteiro (ids já na ordem desejada). */
export async function salvarOrdemDoDia(data: string, eventoIds: string[]) {
  const { error } = await supabase
    .from("agenda_ordem")
    .upsert(eventoIds.map((evento_id, posicao) => ({ evento_id, data, posicao })));
  if (error) throw error;
}

/** Apaga a ordem manual do dia — ele volta à ordem cronológica. */
export async function limparOrdemDoDia(data: string) {
  const { error } = await supabase.from("agenda_ordem").delete().eq("data", data);
  if (error) throw error;
}

function addDias(iso: string, n: number): string {
  const [a, m, d] = iso.split("-").map(Number);
  const dt = new Date(a, m - 1, d + n);
  return dataLocalDe(dt);
}

function addMeses(iso: string, n: number): string {
  const [a, m, d] = iso.split("-").map(Number);
  const dt = new Date(a, m - 1 + n, d);
  return dataLocalDe(dt);
}

function addAnos(iso: string, n: number): string {
  const [a, m, d] = iso.split("-").map(Number);
  const dt = new Date(a + n, m - 1, d);
  return dataLocalDe(dt);
}

/** Duas datas ISO em ordem cronológica. */
function menor(a: string, b: string): string {
  return a < b ? a : b;
}

/**
 * Materializa as ocorrências de uma lista de eventos dentro do intervalo
 * [de, ate] (ambos yyyy-mm-dd, inclusive). Eventos sem recorrência geram uma
 * ocorrência por dia entre `data` e `data_fim` (evento de dia inteiro com
 * mais de um dia); os demais repetem a partir de `data` no passo escolhido,
 * limitados por `recorrencia_fim` (se houver) e sempre pelo próprio `ate`.
 */
export function expandirOcorrencias(eventos: Evento[], de: string, ate: string): Ocorrencia[] {
  const ocorrencias: Ocorrencia[] = [];

  for (const evento of eventos) {
    if (evento.recorrencia === "nenhuma") {
      const fimSpan = evento.data_fim ?? evento.data;
      let cursor = evento.data > de ? evento.data : de;
      const fim = menor(fimSpan, ate);
      while (cursor <= fim) {
        ocorrencias.push({ evento, dataOcorrencia: cursor });
        cursor = addDias(cursor, 1);
      }
      continue;
    }

    const passo =
      evento.recorrencia === "diaria"
        ? (iso: string) => addDias(iso, 1)
        : evento.recorrencia === "semanal"
          ? (iso: string) => addDias(iso, 7)
          : evento.recorrencia === "mensal"
            ? (iso: string) => addMeses(iso, 1)
            : evento.recorrencia === "bimestral"
              ? (iso: string) => addMeses(iso, 2)
              : (iso: string) => addAnos(iso, 1);

    const limite = evento.recorrencia_fim ? menor(evento.recorrencia_fim, ate) : ate;
    const excecoes = evento.excecoes ?? [];
    let cursor = evento.data;
    // avança até entrar no intervalo pedido, sem gerar ocorrências fora dele
    while (cursor < de && cursor <= limite) cursor = passo(cursor);
    while (cursor <= limite) {
      // dias alterados/excluídos só naquela data não aparecem na série
      if (!excecoes.includes(cursor)) ocorrencias.push({ evento, dataOcorrencia: cursor });
      cursor = passo(cursor);
    }
  }

  return ocorrencias.sort((a, b) => a.dataOcorrencia.localeCompare(b.dataOcorrencia));
}
