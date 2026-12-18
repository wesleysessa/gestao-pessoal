import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  adicionarExcecao,
  createEvento,
  editarSoUmaOcorrencia,
  deleteEvento,
  deleteFotoEvento,
  desmarcarConcluido,
  limparOrdemDoDia,
  listConclusoes,
  listEventos,
  listFotosEvento,
  listOrdem,
  marcarConcluido,
  salvarOrdemDoDia,
  updateEvento,
  uploadFotoEvento,
} from "./service";
import type { Evento, NovoEvento, OrdemEvento } from "./types";

const KEY = ["agenda-eventos"];
const CONCLUSOES_KEY = ["agenda-conclusoes"];
const ORDEM_KEY = ["agenda-ordem"];
const fotosKey = (eventoId: string) => ["agenda-fotos", eventoId];

export function useEventos() {
  return useQuery({ queryKey: KEY, queryFn: listEventos });
}

export function useCreateEvento() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: NovoEvento & { kanban_cartao_id?: string | null }) => createEvento(input),
    onSuccess: () => qc.invalidateQueries({ queryKey: KEY }),
  });
}

export function useUpdateEvento() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: NovoEvento }) => updateEvento(id, input),
    onSuccess: () => qc.invalidateQueries({ queryKey: KEY }),
  });
}

/** Altera só um dia de um evento recorrente (os demais continuam iguais). */
export function useEditarSoUmaOcorrencia() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { evento: Evento; dataOcorrencia: string; input: NovoEvento }) =>
      editarSoUmaOcorrencia(v.evento, v.dataOcorrencia, v.input),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: KEY });
      qc.invalidateQueries({ queryKey: CONCLUSOES_KEY });
      qc.invalidateQueries({ queryKey: ORDEM_KEY });
    },
  });
}

/** Exclui só um dia de um evento recorrente. */
export function useExcluirSoUmaOcorrencia() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { evento: Evento; dataOcorrencia: string }) =>
      adicionarExcecao(v.evento, v.dataOcorrencia),
    onSuccess: () => qc.invalidateQueries({ queryKey: KEY }),
  });
}

export function useDeleteEvento() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => deleteEvento(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: KEY }),
  });
}

export function useConclusoes() {
  return useQuery({ queryKey: CONCLUSOES_KEY, queryFn: listConclusoes });
}

export function useMarcarConcluido() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ eventoId, data }: { eventoId: string; data: string }) =>
      marcarConcluido(eventoId, data),
    onSuccess: () => qc.invalidateQueries({ queryKey: CONCLUSOES_KEY }),
  });
}

export function useDesmarcarConcluido() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => desmarcarConcluido(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: CONCLUSOES_KEY }),
  });
}

export function useOrdemAgenda() {
  return useQuery({ queryKey: ORDEM_KEY, queryFn: listOrdem });
}

/**
 * Regrava a ordem de um dia (lista vazia = volta à cronológica). Otimista, e em
 * fila (scope) pra toques rápidos seguidos não se atropelarem no servidor.
 */
export function useReordenarDia() {
  const qc = useQueryClient();
  return useMutation({
    mutationKey: ORDEM_KEY,
    scope: { id: "agenda-ordem" },
    mutationFn: ({ data, eventoIds }: { data: string; eventoIds: string[] }) =>
      eventoIds.length > 0 ? salvarOrdemDoDia(data, eventoIds) : limparOrdemDoDia(data),
    onMutate: async ({ data, eventoIds }) => {
      await qc.cancelQueries({ queryKey: ORDEM_KEY });
      qc.setQueryData<OrdemEvento[]>(ORDEM_KEY, (lista = []) => [
        ...lista.filter((o) => o.data !== data),
        ...eventoIds.map((evento_id, posicao) => ({ evento_id, data, posicao })),
      ]);
    },
    // Só relê do servidor depois do último toque da fila (em erro, isso também desfaz).
    onSettled: () => {
      if (qc.isMutating({ mutationKey: ORDEM_KEY }) === 1)
        return qc.invalidateQueries({ queryKey: ORDEM_KEY });
    },
  });
}

export function useFotosEvento(eventoId: string | undefined) {
  return useQuery({
    queryKey: fotosKey(eventoId ?? ""),
    queryFn: () => listFotosEvento(eventoId as string),
    enabled: !!eventoId,
  });
}

export function useUploadFotoEvento() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ eventoId, userId, file }: { eventoId: string; userId: string; file: File }) =>
      uploadFotoEvento(eventoId, userId, file),
    onSuccess: (_data, vars) => qc.invalidateQueries({ queryKey: fotosKey(vars.eventoId) }),
  });
}

export function useDeleteFotoEvento() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, storagePath }: { id: string; storagePath: string; eventoId: string }) =>
      deleteFotoEvento(id, storagePath),
    onSuccess: (_data, vars) => qc.invalidateQueries({ queryKey: fotosKey(vars.eventoId) }),
  });
}
