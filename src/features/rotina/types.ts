import type { Database } from "@/integrations/supabase/types";

export type ItemRotina = Database["public"]["Tables"]["rotina_itens"]["Row"];
export type NovoItemRotina = Database["public"]["Tables"]["rotina_itens"]["Insert"];
export type RegistroRotina = Database["public"]["Tables"]["rotina_registros"]["Row"];

export type StatusRotina = "feito" | "diferente" | "nao_feito";

export const STATUS_LABEL: Record<StatusRotina, string> = {
  feito: "Cumpri",
  diferente: "Cumpri, mas diferente",
  nao_feito: "Não cumpri",
};

/** Paleta fixa das etiquetas (chave salva no banco → classes). */
export const CORES_ROTINA = {
  cinza: { nome: "Cinza", chip: "bg-zinc-700 text-white", fundo: "bg-zinc-500/10" },
  verde: { nome: "Verde", chip: "bg-emerald-700 text-white", fundo: "bg-emerald-500/10" },
  azul: { nome: "Azul", chip: "bg-blue-700 text-white", fundo: "bg-blue-500/10" },
  laranja: { nome: "Laranja", chip: "bg-orange-600 text-white", fundo: "bg-orange-500/10" },
  roxo: { nome: "Roxo", chip: "bg-violet-700 text-white", fundo: "bg-violet-500/10" },
  rosa: { nome: "Rosa", chip: "bg-rose-700 text-white", fundo: "bg-rose-500/10" },
  amarelo: { nome: "Amarelo", chip: "bg-amber-600 text-white", fundo: "bg-amber-500/10" },
  teal: { nome: "Verde-água", chip: "bg-teal-700 text-white", fundo: "bg-teal-500/10" },
  indigo: { nome: "Anil", chip: "bg-indigo-700 text-white", fundo: "bg-indigo-500/10" },
} as const;
export type CorRotina = keyof typeof CORES_ROTINA;

export function corDe(cor: string) {
  return CORES_ROTINA[cor as CorRotina] ?? CORES_ROTINA.cinza;
}

/** Skills do Claude que marcam um item como "Cumpri" ao serem chamadas. */
export const SKILLS_ROTINA = [
  { valor: "noticias", label: "Notícias" },
  { valor: "ingles", label: "Inglês" },
  { valor: "comunicacao", label: "Comunicação" },
  { valor: "ancord", label: "Ancord" },
  { valor: "livros", label: "Livros" },
  { valor: "espiritismo", label: "Espiritismo" },
  { valor: "neurociencia", label: "Neurociência" },
  { valor: "reflexao", label: "Reflexão" },
] as const;

export const DIAS_SEMANA_CURTO = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

/** 0 = domingo … 6 = sábado, no calendário local. */
export function diaDaSemana(dataISO: string): number {
  const [a, m, d] = dataISO.split("-").map(Number);
  return new Date(a, m - 1, d).getDay();
}

/** Itens que valem numa data (ativos e no dia da semana certo), em ordem. */
export function itensDoDia(itens: ItemRotina[], dataISO: string): ItemRotina[] {
  const dia = diaDaSemana(dataISO);
  return itens.filter((i) => i.ativo && (!i.dias_semana?.length || i.dias_semana.includes(dia)));
}

/** "04:15:00" → "4h15". */
export function fmtHorario(h: string | null): string {
  if (!h) return "";
  const [hh, mm] = h.split(":");
  return `${Number(hh)}h${mm}`;
}
