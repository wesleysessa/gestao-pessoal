import { useState } from "react";
import { IconChevronLeft, IconChevronRight } from "@tabler/icons-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { addDias, fmtData, hoje } from "@/lib/data";
import { useAlimentacao, useSalvarAlimentacao } from "../hooks";
import { ALCOOL_OPCOES, DOCE_OPCOES, diaLimpo, type Alcool, type Doce } from "../types";

/** Dois toques por dia: álcool e doce. Dá pra voltar e corrigir dias passados. */
export function CartaoAlimentacao({ className }: { className?: string }) {
  const [dia, setDia] = useState(hoje());
  const { data: registros = [] } = useAlimentacao(dia, dia);
  const salvar = useSalvarAlimentacao();
  const atual = registros[0];

  function escolher(campos: { alcool?: Alcool; doce?: Doce }) {
    salvar.mutate({ data: dia, campos }, { onError: (e: Error) => toast.error(e.message) });
  }

  const linha = <T extends string>(
    rotulo: string,
    opcoes: { valor: T; label: string }[],
    marcado: string | null | undefined,
    aoEscolher: (v: T) => void,
  ) => (
    <div className="flex items-center gap-2">
      <span className="w-12 shrink-0 text-xs text-muted-foreground">{rotulo}</span>
      <div className="grid flex-1 grid-cols-3 gap-1">
        {opcoes.map((o) => (
          <button
            key={o.valor}
            type="button"
            onClick={() => aoEscolher(o.valor)}
            className={cn(
              "rounded-md border px-1 py-1 text-xs leading-tight",
              marcado === o.valor
                ? "border-primary bg-primary text-primary-foreground"
                : "border-border bg-background",
            )}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );

  const completo = atual?.alcool && atual?.doce;
  return (
    <div className={cn("rounded-xl border border-border bg-card p-3", className)}>
      <div className="mb-2 flex items-center gap-1">
        <span className="text-sm font-semibold">🍽️ Alimentação</span>
        {completo && (
          <span className="ml-1 text-xs text-muted-foreground">
            {diaLimpo(atual) ? "· dia limpo ✓" : "· dia não limpo"}
          </span>
        )}
        <div className="ml-auto flex items-center text-xs text-muted-foreground">
          <button
            type="button"
            aria-label="Dia anterior"
            className="p-1"
            onClick={() => setDia(addDias(dia, -1))}
          >
            <IconChevronLeft className="size-4" />
          </button>
          <span className="w-16 text-center">
            {dia === hoje() ? "hoje" : fmtData(dia).slice(0, 5)}
          </span>
          <button
            type="button"
            aria-label="Próximo dia"
            className="p-1 disabled:opacity-30"
            disabled={dia >= hoje()}
            onClick={() => setDia(addDias(dia, 1))}
          >
            <IconChevronRight className="size-4" />
          </button>
        </div>
      </div>
      <div className="space-y-1.5">
        {linha("Álcool?", ALCOOL_OPCOES, atual?.alcool, (v) => escolher({ alcool: v }))}
        {linha("Doce?", DOCE_OPCOES, atual?.doce, (v) => escolher({ doce: v }))}
      </div>
    </div>
  );
}
