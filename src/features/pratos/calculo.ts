import { addDias, dataLocalDe, hoje } from "@/lib/data";
import { normalizar } from "@/lib/mencao";
import { expandirOcorrencias } from "@/features/agenda/service";
import type { Conclusao, Evento } from "@/features/agenda/types";
import type { CartaoKanban } from "@/features/kanban/types";
import type { ItemRotina, RegistroRotina } from "@/features/rotina/types";
import { itensDoDia } from "@/features/rotina/types";
import type { AlimentacaoDia, EstadoPrato, Prato } from "./types";
import { diaLimpo } from "./types";

export type LinhaPrato = {
  chave: string;
  rotulo: string;
  origem: "rotina" | "agenda" | "kanban" | "saude";
  planejado: number;
  feito: number;
};

export type ResultadoPrato = {
  prato: Prato;
  planejado: number;
  feito: number;
  /** 0–1, ou null quando não há nada planejado nem feito. */
  pct: number | null;
  estado: EstadoPrato;
  linhas: LinhaPrato[];
  /** Um por dia da janela: [planejado, feito]. */
  porDia: { data: string; planejado: number; feito: number }[];
  diasLimpos?: number;
};

export type EntradaCalculo = {
  pratos: Prato[];
  de: string;
  ate: string;
  itensRotina: ItemRotina[];
  registrosRotina: RegistroRotina[];
  eventos: Evento[];
  conclusoes: Conclusao[];
  cartoes: CartaoKanban[];
  diasAcademia: Set<string>;
  aguaPorDia: Map<string, number>;
  metaAguaEm: (dia: string) => number | null;
  alimentacao: AlimentacaoDia[];
};

const chaveNome = (n: string) => normalizar(n).trim();

/** Prato de um evento: etiqueta; senão 💸/"Contas a Pagar" → Finanças; senão Profissional → Trabalho. */
export function pratoDoEvento(e: Evento, porNome: Map<string, Prato>, ativos: Set<string>) {
  if (e.prato_id && ativos.has(e.prato_id)) return e.prato_id;
  const texto = `${e.titulo} ${e.local ?? ""}`;
  if (texto.includes("💸") || normalizar(texto).includes("contas a pagar"))
    return porNome.get("financas")?.id ?? null;
  if (e.escopo === "profissional") return porNome.get("trabalho")?.id ?? null;
  return null;
}

export function pratoDoCartao(c: CartaoKanban, porNome: Map<string, Prato>, ativos: Set<string>) {
  if (c.prato_id && ativos.has(c.prato_id)) return c.prato_id;
  if (c.escopo === "profissional") return porNome.get("trabalho")?.id ?? null;
  return null;
}

function estadoDe(prato: Prato, planejado: number, feito: number): [EstadoPrato, number | null] {
  if (planejado === 0 && feito === 0)
    return [prato.tipo === "vidro" ? "parando" : "sem_plano", null];
  const pct = planejado > 0 ? Math.min(1, feito / planejado) : 1;
  if (feito === 0) return ["parando", 0];
  if (pct >= 0.7) return ["girando", pct];
  if (pct >= 0.4) return ["balancando", pct];
  return ["parando", pct];
}

export function calcularPratos(e: EntradaCalculo) {
  const ativos = e.pratos.filter((p) => p.ativo);
  const idsAtivos = new Set(ativos.map((p) => p.id));
  const porNome = new Map(ativos.map((p) => [chaveNome(p.nome), p]));
  const limite = e.ate < hoje() ? e.ate : hoje();
  const dias: string[] = [];
  for (let d = e.de; d <= limite; d = addDias(d, 1)) dias.push(d);

  // acumuladores: prato → chave da linha → linha; prato → dia → [plan, feito]
  const linhas = new Map<string, Map<string, LinhaPrato>>();
  const porDia = new Map<string, Map<string, [number, number]>>();
  const semPrato = new Map<string, LinhaPrato>();

  function somar(
    pratoId: string | null,
    dia: string,
    chave: string,
    rotulo: string,
    origem: LinhaPrato["origem"],
    planejado: number,
    feito: number,
  ) {
    const destino =
      pratoId == null
        ? semPrato
        : (linhas.get(pratoId) ?? linhas.set(pratoId, new Map()).get(pratoId)!);
    const l = destino.get(chave) ?? { chave, rotulo, origem, planejado: 0, feito: 0 };
    l.planejado += planejado;
    l.feito += feito;
    destino.set(chave, l);
    if (pratoId == null) return;
    const mapa = porDia.get(pratoId) ?? porDia.set(pratoId, new Map()).get(pratoId)!;
    const [p, f] = mapa.get(dia) ?? [0, 0];
    mapa.set(dia, [p + planejado, f + feito]);
  }

  // Rotina do Dia
  for (const dia of dias) {
    for (const item of itensDoDia(e.itensRotina, dia)) {
      const pratoId = item.prato_id && idsAtivos.has(item.prato_id) ? item.prato_id : null;
      const r = e.registrosRotina.find((x) => x.item_id === item.id && x.data === dia);
      const feito = r && r.status !== "nao_feito" ? 1 : 0;
      somar(pratoId, dia, `rotina:${item.id}`, item.titulo, "rotina", 1, feito);
    }
  }

  // Agenda (com repetições)
  if (dias.length) {
    for (const oc of expandirOcorrencias(e.eventos, e.de, limite)) {
      if (oc.evento.aniversario) continue;
      const pratoId = pratoDoEvento(oc.evento, porNome, idsAtivos);
      const feito = e.conclusoes.some(
        (c) => c.evento_id === oc.evento.id && c.data === oc.dataOcorrencia,
      )
        ? 1
        : 0;
      somar(
        pratoId,
        oc.dataOcorrencia,
        `agenda:${oc.evento.id}`,
        oc.evento.titulo,
        "agenda",
        1,
        feito,
      );
    }
  }

  // Kanban concluído na janela: soma no feito, não no planejado
  for (const c of e.cartoes) {
    if (c.coluna !== "concluido" || !c.concluido_em) continue;
    const dia = dataLocalDe(c.concluido_em);
    if (dia < e.de || dia > e.ate) continue;
    const pratoId = pratoDoCartao(c, porNome, idsAtivos);
    if (pratoId) somar(pratoId, dia, `kanban:${c.id}`, c.titulo, "kanban", 0, 1);
  }

  // Saúde: hidratação, academia e alimentação, 1 planejado por dia cada
  const saude = porNome.get("saude");
  let diasLimpos = 0;
  if (saude) {
    for (const dia of dias) {
      const meta = e.metaAguaEm(dia);
      if (meta) {
        const bateu = (e.aguaPorDia.get(dia) ?? 0) >= meta ? 1 : 0;
        somar(saude.id, dia, "saude:agua", "Hidratação (meta batida)", "saude", 1, bateu);
      }
      somar(
        saude.id,
        dia,
        "saude:academia",
        "Academia",
        "saude",
        1,
        e.diasAcademia.has(dia) ? 1 : 0,
      );
      const limpo = diaLimpo(e.alimentacao.find((a) => a.data === dia)) ? 1 : 0;
      diasLimpos += limpo;
      somar(saude.id, dia, "saude:alimentacao", "Alimentação (dia limpo)", "saude", 1, limpo);
    }
  }

  const resultados: ResultadoPrato[] = ativos.map((prato) => {
    const ls = [...(linhas.get(prato.id)?.values() ?? [])];
    const planejado = ls.reduce((s, l) => s + l.planejado, 0);
    const feito = ls.reduce((s, l) => s + l.feito, 0);
    const [estado, pct] = estadoDe(prato, planejado, feito);
    const mapa = porDia.get(prato.id);
    return {
      prato,
      planejado,
      feito,
      pct,
      estado,
      linhas: ls.sort(
        (a, b) => a.origem.localeCompare(b.origem) || a.rotulo.localeCompare(b.rotulo),
      ),
      porDia: Array.from({ length: 7 }, (_, i) => {
        const data = addDias(e.de, i);
        const [p, f] = mapa?.get(data) ?? [0, 0];
        return { data, planejado: p, feito: f };
      }),
      diasLimpos: prato.id === saude?.id ? diasLimpos : undefined,
    };
  });

  return { resultados, semPrato: [...semPrato.values()] };
}
