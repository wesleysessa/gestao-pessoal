import type { Database } from "@/integrations/supabase/types";

export type Prato = Database["public"]["Tables"]["pratos"]["Row"];
export type NovoPrato = Database["public"]["Tables"]["pratos"]["Insert"];
export type AlimentacaoDia = Database["public"]["Tables"]["alimentacao_dias"]["Row"];

export type TipoPrato = "vidro" | "plastico";
export const TIPO_PRATO_LABEL: Record<TipoPrato, string> = {
  vidro: "Vidro",
  plastico: "Plástico",
};

export type Alcool = "nao" | "moderado" | "abusei";
export type Doce = "nao" | "uma" | "ambas";

export const ALCOOL_OPCOES: { valor: Alcool; label: string }[] = [
  { valor: "nao", label: "Não" },
  { valor: "moderado", label: "Moderado" },
  { valor: "abusei", label: "Abusei" },
];
export const DOCE_OPCOES: { valor: Doce; label: string }[] = [
  { valor: "nao", label: "Não" },
  { valor: "uma", label: "Em uma refeição" },
  { valor: "ambas", label: "Em ambas" },
];

/** Dia limpo = álcool não/moderado e doce não/em uma refeição (os dois respondidos). */
export function diaLimpo(a: Pick<AlimentacaoDia, "alcool" | "doce"> | undefined): boolean {
  if (!a?.alcool || !a?.doce) return false;
  return a.alcool !== "abusei" && a.doce !== "ambas";
}

export type EstadoPrato = "girando" | "balancando" | "parando" | "sem_plano";

export const ESTADO_INFO: Record<
  EstadoPrato,
  { label: string; emoji: string; cor: string; barra: string }
> = {
  girando: { label: "girando", emoji: "🟢", cor: "text-emerald-600", barra: "bg-emerald-500" },
  balancando: { label: "balançando", emoji: "🟡", cor: "text-amber-600", barra: "bg-amber-400" },
  parando: { label: "parando", emoji: "🔴", cor: "text-rose-600", barra: "bg-rose-500" },
  sem_plano: {
    label: "sem plano",
    emoji: "⚪",
    cor: "text-muted-foreground",
    barra: "bg-muted-foreground/30",
  },
};
