import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  getStatusGoogleHealth,
  listDadosGoogleHealth,
  sincronizarGoogleHealth,
  trocarCodigoPorTokenGoogleHealth,
} from "./service";
import { marcarRotinaPelaPulseira } from "@/features/rotina/service";

const STATUS_KEY = ["google-health-status"];
const DADOS_KEY = ["google-health-dados"];

export function useStatusGoogleHealth() {
  return useQuery({ queryKey: STATUS_KEY, queryFn: getStatusGoogleHealth });
}

export function useDadosGoogleHealth(limite = 14) {
  return useQuery({
    queryKey: [...DADOS_KEY, limite],
    queryFn: () => listDadosGoogleHealth(limite),
  });
}

export function useTrocarCodigoPorTokenGoogleHealth() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (code: string) => trocarCodigoPorTokenGoogleHealth(code),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: STATUS_KEY });
      qc.invalidateQueries({ queryKey: DADOS_KEY });
    },
  });
}

/**
 * Sincroniza e, em seguida, marca na Rotina do Dia os itens ligados à pulseira
 * (deitar e acordar).
 * Se a marcação falhar, a sincronização continua valendo (só avisa).
 */
export function useSincronizarGoogleHealth() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const resultado = await sincronizarGoogleHealth();
      let pulseira: Awaited<ReturnType<typeof marcarRotinaPelaPulseira>> = [];
      let erroPulseira: string | null = null;
      try {
        pulseira = await marcarRotinaPelaPulseira();
      } catch (e) {
        erroPulseira = e instanceof Error ? e.message : String(e);
      }
      return { ...resultado, pulseira, erroPulseira };
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: STATUS_KEY });
      qc.invalidateQueries({ queryKey: DADOS_KEY });
      qc.invalidateQueries({ queryKey: ["rotina-registros"] });
    },
  });
}
