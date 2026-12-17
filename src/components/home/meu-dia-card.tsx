import { Link } from "@tanstack/react-router";
import { IconChevronRight } from "@tabler/icons-react";
import { useItensRotina, useRegistrosRotina } from "@/features/rotina/hooks";
import { percentualRotina } from "@/features/rotina/percentual";
import { itensDoDia, type ItemRotina, type RegistroRotina } from "@/features/rotina/types";
import { hoje, horaAgora } from "@/lib/data";
import { cn } from "@/lib/utils";
import { Anel } from "./anel";

type Situacao = "feito" | "nao_feito" | "pendente" | "futuro";

function situacao(item: ItemRotina, reg: RegistroRotina | undefined, agora: string): Situacao {
  if (reg) return reg.status === "nao_feito" ? "nao_feito" : "feito";
  if (item.horario && item.horario.slice(0, 5) <= agora) return "pendente";
  return "futuro";
}

const COR_SEGMENTO: Record<Situacao, string> = {
  feito: "bg-sky-300",
  nao_feito: "bg-rose-400",
  pendente: "bg-amber-400",
  futuro: "bg-white/15",
};

function hora(h: string | null): string {
  return h ? h.slice(0, 5) : "";
}

/** Destaque do topo da Home: quanto da Rotina do Dia já foi feito e o que vem agora. */
export function MeuDiaCard() {
  const dia = hoje();
  const agora = horaAgora();
  const { data: itens = [] } = useItensRotina();
  const { data: registros = [] } = useRegistrosRotina(dia, dia);

  const doDia = itensDoDia(itens, dia);
  if (doDia.length === 0) return null;

  const regDe = (id: string) => registros.find((r) => r.item_id === id && r.data === dia);
  const lista = doDia.map((i) => ({ item: i, sit: situacao(i, regDe(i.id), agora) }));
  const p = percentualRotina(itens, registros, dia, agora);
  const pendente = lista.find((l) => l.sit === "pendente");
  const proximo = lista.find((l) => l.sit === "futuro");
  const pct = Math.round((p.doDia ?? 0) * 100);

  return (
    <Link
      to="/rotinas"
      className="mb-4 block rounded-3xl bg-[#132A45] p-5 text-white shadow-sm transition active:scale-[0.99] dark:bg-[#1B2638]"
    >
      <div className="flex items-center gap-4">
        <Anel
          valor={p.doDia ?? 0}
          tamanho={84}
          espessura={9}
          cor="#7DD3FC"
          trilho="rgba(255,255,255,0.15)"
          rotulo={`Rotina: ${pct}% do dia`}
        >
          <span className="text-lg font-bold">{pct}%</span>
        </Anel>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold uppercase tracking-wider text-sky-100/80">Meu dia</p>
          <p className="text-xl font-bold leading-tight">
            {p.cumpridos} de {p.total} da rotina
          </p>
          {p.ateAgora != null && (
            <p className="mt-0.5 text-sm text-sky-100/80">
              {Math.round(p.ateAgora * 100)}% do que já era pra ter feito
            </p>
          )}
        </div>
        <IconChevronRight className="size-5 shrink-0 text-white/50" aria-hidden="true" />
      </div>

      <div
        className="mt-4 grid gap-1"
        style={{ gridTemplateColumns: `repeat(${lista.length}, minmax(0, 1fr))` }}
        aria-hidden="true"
      >
        {lista.map((l) => (
          <div key={l.item.id} className={cn("h-1.5 rounded-full", COR_SEGMENTO[l.sit])} />
        ))}
      </div>

      {(pendente || proximo) && (
        <div className="mt-4 flex flex-col gap-2">
          {pendente && (
            <div className="flex items-center gap-2.5 rounded-2xl bg-white/10 px-3 py-2.5">
              <span className="size-2 shrink-0 rounded-full bg-amber-400" />
              <span className="min-w-0 flex-1 truncate text-sm">
                {pendente.item.titulo} · {hora(pendente.item.horario)}
              </span>
              <span className="text-xs font-semibold text-amber-300">pendente</span>
            </div>
          )}
          {proximo && (
            <div className="flex items-center gap-2.5 rounded-2xl bg-white/10 px-3 py-2.5">
              <span className="size-2 shrink-0 rounded-full bg-sky-300" />
              <span className="min-w-0 flex-1 truncate text-sm">
                {proximo.item.titulo}
                {proximo.item.horario && ` · ${hora(proximo.item.horario)}`}
              </span>
              <span className="text-xs font-semibold text-sky-100/80">a seguir</span>
            </div>
          )}
        </div>
      )}
    </Link>
  );
}
