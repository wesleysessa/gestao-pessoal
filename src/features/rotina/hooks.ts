import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { NovoItemRotina } from "./types";
import {
  arquivarItemRotina,
  carregarModeloRotina,
  desmarcarRotina,
  listItensRotina,
  listRegistrosRotina,
  marcarRotina,
  marcarRotinaPeloDiario,
  salvarItemRotina,
  type MarcacaoRotina,
} from "./service";
import type { ItemRotina } from "./types";

const KEY_ITENS = ["rotina-itens"];
const KEY_REGISTROS = ["rotina-registros"];

export function useItensRotina() {
  return useQuery({ queryKey: KEY_ITENS, queryFn: listItensRotina });
}

export function useRegistrosRotina(de: string, ate: string) {
  return useQuery({
    queryKey: [...KEY_REGISTROS, de, ate],
    queryFn: () => listRegistrosRotina(de, ate),
    enabled: !!de && !!ate,
  });
}

function useInvalidar(key: string[]) {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: key });
}

export function useSalvarItemRotina() {
  const invalidar = useInvalidar(KEY_ITENS);
  return useMutation({
    mutationFn: ({ id, input }: { id: string | null; input: NovoItemRotina }) =>
      salvarItemRotina(id, input),
    onSuccess: invalidar,
  });
}

export function useArquivarItemRotina() {
  const invalidar = useInvalidar(KEY_ITENS);
  return useMutation({ mutationFn: arquivarItemRotina, onSuccess: invalidar });
}

export function useCarregarModeloRotina() {
  const invalidar = useInvalidar(KEY_ITENS);
  return useMutation({ mutationFn: carregarModeloRotina, onSuccess: invalidar });
}

export function useMarcarRotina() {
  const invalidar = useInvalidar(KEY_REGISTROS);
  return useMutation({ mutationFn: (m: MarcacaoRotina) => marcarRotina(m), onSuccess: invalidar });
}

export function useDesmarcarRotina() {
  const invalidar = useInvalidar(KEY_REGISTROS);
  return useMutation({
    mutationFn: ({ itemId, data }: { itemId: string; data: string }) =>
      desmarcarRotina(itemId, data),
    onSuccess: invalidar,
  });
}

export function useMarcarRotinaPeloDiario() {
  const invalidar = useInvalidar(KEY_REGISTROS);
  return useMutation({
    mutationFn: ({ itens, data, texto }: { itens: ItemRotina[]; data: string; texto: string }) =>
      marcarRotinaPeloDiario(itens, data, texto),
    onSuccess: invalidar,
  });
}
