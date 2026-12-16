import { hoje, horaAgora } from "@/lib/data";
import type { ItemRotina, RegistroRotina } from "./types";
import { itensDoDia } from "./types";

export type PercentualRotina = {
  /** Itens que valem no dia. */
  total: number;
  /** Cumpri + Cumpri, mas diferente. */
  cumpridos: number;
  feito: number;
  diferente: number;
  naoFeito: number;
  semMarcacao: number;
  /** 0–1 sobre todos os itens do dia (null se o dia não tem itens). */
  doDia: number | null;
  /**
   * Só hoje: 0–1 sobre os itens com horário até agora + itens sem horário já
   * marcados + itens cumpridos antes da hora. null em outros dias.
   */
  ateAgora: number | null;
};

/** Conta única do percentual da Rotina — usada no Meu dia e no Diário. */
export function percentualRotina(
  itens: ItemRotina[],
  registros: RegistroRotina[],
  data: string,
  agora: string = horaAgora(),
): PercentualRotina {
  const doDia = itensDoDia(itens, data);
  const reg = (id: string) => registros.find((r) => r.item_id === id && r.data === data);
  const cumprido = (i: ItemRotina) => {
    const r = reg(i.id);
    return !!r && r.status !== "nao_feito";
  };
  const contar = (s: string) => doDia.filter((i) => reg(i.id)?.status === s).length;
  const cumpridos = doDia.filter(cumprido).length;
  const total = doDia.length;

  let ateAgora: number | null = null;
  if (data === hoje()) {
    const base = doDia.filter(
      (i) => cumprido(i) || (i.horario ? i.horario.slice(0, 5) <= agora : !!reg(i.id)),
    );
    ateAgora = base.length ? cumpridos / base.length : null;
  }

  return {
    total,
    cumpridos,
    feito: contar("feito"),
    diferente: contar("diferente"),
    naoFeito: contar("nao_feito"),
    semMarcacao: doDia.filter((i) => !reg(i.id)).length,
    doDia: total ? cumpridos / total : null,
    ateAgora,
  };
}

/** Mesmas faixas dos Pratos: ≥70% verde, 40–69% âmbar, <40% vermelho. */
export function corPercentual(p: number | null): { texto: string; barra: string } {
  if (p == null) return { texto: "text-muted-foreground", barra: "var(--color-muted-foreground)" };
  if (p >= 0.7) return { texto: "text-emerald-600", barra: "#10b981" };
  if (p >= 0.4) return { texto: "text-amber-600", barra: "#f59e0b" };
  return { texto: "text-rose-600", barra: "#f43f5e" };
}

/** "07:12:00" → "7h12". */
export function fmtRealizado(h: string | null): string {
  if (!h) return "";
  const [hh, mm] = h.split(":");
  return `${Number(hh)}h${mm}`;
}

/** Diferença em minutos entre o previsto e o realizado (null se faltar um). */
export function atrasoMinutos(previsto: string | null, realizado: string | null): number | null {
  if (!previsto || !realizado) return null;
  const m = (h: string) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5));
  return Math.abs(m(realizado) - m(previsto));
}
