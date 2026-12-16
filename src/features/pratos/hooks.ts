import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  aguaPorDiaEntre,
  arquivarPrato,
  criarPratosIniciais,
  listAlimentacao,
  listPratos,
  salvarAlimentacao,
  salvarPrato,
} from "./service";
import type { Alcool, Doce, NovoPrato } from "./types";

const KEY = ["pratos"];
const KEY_ALIM = ["alimentacao"];

export function usePratos() {
  return useQuery({ queryKey: KEY, queryFn: listPratos });
}

export function useSalvarPrato() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string | null; input: NovoPrato }) => salvarPrato(id, input),
    onSuccess: () => qc.invalidateQueries({ queryKey: KEY }),
  });
}

export function useArquivarPrato() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: arquivarPrato,
    onSuccess: () => qc.invalidateQueries({ queryKey: KEY }),
  });
}

export function useCriarPratosIniciais() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: criarPratosIniciais,
    onSuccess: () => {
      for (const k of [KEY, ["rotina-itens"], ["agenda-eventos"]])
        qc.invalidateQueries({ queryKey: k });
    },
  });
}

export function useAlimentacao(de: string, ate: string) {
  return useQuery({
    queryKey: [...KEY_ALIM, de, ate],
    queryFn: () => listAlimentacao(de, ate),
  });
}

export function useSalvarAlimentacao() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ data, campos }: { data: string; campos: { alcool?: Alcool; doce?: Doce } }) =>
      salvarAlimentacao(data, campos),
    onSuccess: () => qc.invalidateQueries({ queryKey: KEY_ALIM }),
  });
}

export function useAguaPorDia(de: string, ate: string) {
  return useQuery({
    queryKey: ["agua-por-dia", de, ate],
    queryFn: () => aguaPorDiaEntre(de, ate),
  });
}
