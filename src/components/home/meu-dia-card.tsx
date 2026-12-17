import { useEffect, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { IconCheck, IconChevronDown, IconX } from "@tabler/icons-react";
import { toast } from "sonner";
import {
  useDesmarcarRotina,
  useItensRotina,
  useMarcarRotina,
  useRegistrosRotina,
} from "@/features/rotina/hooks";
import { fmtRealizado, percentualRotina } from "@/features/rotina/percentual";
import { itensDoDia, type ItemRotina, type RegistroRotina } from "@/features/rotina/types";
import { hoje, horaAgora } from "@/lib/data";
import { cn } from "@/lib/utils";
import { Anel } from "./anel";

type Situacao = "feito" | "diferente" | "nao_feito" | "pendente" | "futuro";

function situacao(item: ItemRotina, reg: RegistroRotina | undefined, agora: string): Situacao {
  if (reg) return reg.status as "feito" | "diferente" | "nao_feito";
  if (item.horario && item.horario.slice(0, 5) <= agora) return "pendente";
  return "futuro";
}

const COR_SEGMENTO: Record<Situacao, string> = {
  feito: "bg-sky-300",
  diferente: "bg-sky-300",
  nao_feito: "bg-rose-400",
  pendente: "bg-amber-400",
  futuro: "bg-white/15",
};

function hora(h: string | null): string {
  return h ? h.slice(0, 5) : "";
}

/** Lista aberta ou fechada: fica lembrado só neste aparelho. */
const ABERTO_KEY = "gp_meu_dia_aberto";

function lerAberto(): boolean {
  try {
    return localStorage.getItem(ABERTO_KEY) === "1";
  } catch {
    return false;
  }
}

/**
 * Destaque do topo da Home: quanto da Rotina do Dia já foi feito, o que vem
 * agora e, aberto, a lista do dia para marcar sem sair da Home.
 */
export function MeuDiaCard() {
  const dia = hoje();
  const agora = horaAgora();
  const navigate = useNavigate();
  const { data: itens = [] } = useItensRotina();
  const { data: registros = [] } = useRegistrosRotina(dia, dia);
  const marcar = useMarcarRotina();
  const desmarcar = useDesmarcarRotina();
  const [aberto, setAberto] = useState(lerAberto);

  useEffect(() => {
    try {
      localStorage.setItem(ABERTO_KEY, aberto ? "1" : "0");
    } catch {
      /* sem armazenamento: só não lembra */
    }
  }, [aberto]);

  const doDia = itensDoDia(itens, dia);
  if (doDia.length === 0) return null;

  const regDe = (id: string) => registros.find((r) => r.item_id === id && r.data === dia);
  const lista = doDia.map((i) => {
    const reg = regDe(i.id);
    return { item: i, reg, sit: situacao(i, reg, agora) };
  });
  const p = percentualRotina(itens, registros, dia, agora);
  const pendente = lista.find((l) => l.sit === "pendente");
  const proximo = lista.find((l) => l.sit === "futuro");
  const pct = Math.round((p.doDia ?? 0) * 100);

  /** Mesmo toque rápido da tela da Rotina: vazio → cumpri; cumpri → vazio. */
  function tocar(l: (typeof lista)[number]) {
    const erro = { onError: (e: Error) => toast.error(e.message) };
    if (!l.reg) {
      marcar.mutate(
        { itemId: l.item.id, data: dia, status: "feito", realizadoEm: horaAgora() },
        erro,
      );
    } else if (l.reg.status === "feito") {
      desmarcar.mutate({ itemId: l.item.id, data: dia }, erro);
    } else {
      // "Diferente" e "não cumpri" têm o porquê: muda na tela da Rotina.
      navigate({ to: "/rotinas" });
    }
  }

  return (
    <section
      aria-label="Meu dia"
      className="mb-4 rounded-3xl bg-[#132A45] p-5 text-white shadow-sm dark:bg-[#1B2638]"
    >
      <Link to="/rotinas" className="flex items-center gap-4 active:opacity-80">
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
          <p className="mt-0.5 text-sm text-sky-100/80">
            {aberto
              ? "Toque no círculo pra marcar"
              : p.ateAgora != null
                ? `${Math.round(p.ateAgora * 100)}% do que já era pra ter feito`
                : "Toque pra abrir a Rotina"}
          </p>
        </div>
      </Link>

      <div
        className="mt-4 grid gap-1"
        style={{ gridTemplateColumns: `repeat(${lista.length}, minmax(0, 1fr))` }}
        aria-hidden="true"
      >
        {lista.map((l) => (
          <div key={l.item.id} className={cn("h-1.5 rounded-full", COR_SEGMENTO[l.sit])} />
        ))}
      </div>

      {aberto ? (
        <ul className="mt-3 flex flex-col">
          {lista.map((l) => {
            const feito = l.sit === "feito" || l.sit === "diferente";
            const info =
              l.sit === "feito"
                ? l.reg?.realizado_em
                  ? `feito ${fmtRealizado(l.reg.realizado_em)}`
                  : "feito"
                : l.sit === "diferente"
                  ? "diferente"
                  : l.sit === "nao_feito"
                    ? "não cumpri"
                    : l.sit === "pendente"
                      ? "pendente"
                      : "";
            return (
              <li
                key={l.item.id}
                className="flex min-h-12 items-center gap-2.5 border-t border-white/10"
              >
                <button
                  type="button"
                  onClick={() => tocar(l)}
                  disabled={marcar.isPending || desmarcar.isPending}
                  aria-label={
                    l.sit === "feito"
                      ? `Desmarcar: ${l.item.titulo}`
                      : l.reg
                        ? `Mudar na Rotina: ${l.item.titulo}`
                        : `Marcar como cumprido: ${l.item.titulo}`
                  }
                  className="-ml-2 flex size-11 shrink-0 items-center justify-center"
                >
                  <span
                    className={cn(
                      "flex size-[26px] items-center justify-center rounded-full",
                      feito && "bg-sky-300 text-[#0B2540]",
                      l.sit === "nao_feito" && "border-2 border-rose-400 text-rose-300",
                      l.sit === "pendente" && "border-2 border-amber-400",
                      l.sit === "futuro" && "border-2 border-white/35",
                    )}
                  >
                    {feito && <IconCheck className="size-3.5" stroke={3.2} />}
                    {l.sit === "nao_feito" && <IconX className="size-3.5" stroke={3} />}
                  </span>
                </button>
                <span className="w-11 shrink-0 text-[13px] font-semibold text-sky-100/80">
                  {hora(l.item.horario)}
                </span>
                <span
                  className={cn(
                    "min-w-0 flex-1 text-sm leading-snug",
                    feito ? "text-sky-100/80" : "text-white",
                  )}
                >
                  {l.item.titulo}
                </span>
                {info && (
                  <span
                    className={cn(
                      "shrink-0 text-xs font-semibold",
                      feito && "text-sky-200",
                      l.sit === "nao_feito" && "text-rose-300",
                      l.sit === "pendente" && "text-amber-300",
                    )}
                  >
                    {info}
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        (pendente || proximo) && (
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
        )
      )}

      <div className="mt-4 flex gap-2">
        <button
          type="button"
          onClick={() => setAberto((a) => !a)}
          aria-expanded={aberto}
          className="flex h-11 flex-1 items-center justify-center gap-1.5 rounded-2xl border border-white/20 bg-white/10 text-sm font-semibold transition active:bg-white/15"
        >
          {aberto ? "Recolher" : "Ver a rotina toda"}
          <IconChevronDown
            className={cn("size-4 transition-transform", aberto && "rotate-180")}
            stroke={2.2}
          />
        </button>
        <Link
          to="/rotinas"
          className="flex h-11 items-center px-3.5 text-sm font-semibold text-sky-100/90"
        >
          Abrir Rotina
        </Link>
      </div>
    </section>
  );
}
