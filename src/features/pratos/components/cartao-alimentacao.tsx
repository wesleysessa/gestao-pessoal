import { useState } from "react";
import { IconChevronLeft, IconChevronRight } from "@tabler/icons-react";
import { toast } from "sonner";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { addDias, fmtData, hoje } from "@/lib/data";
import { useAlimentacao, useSalvarAlimentacao } from "../hooks";
import { ALCOOL_OPCOES, DOCE_OPCOES, diaLimpo, type Alcool, type Doce } from "../types";

/** Álcool e doce de um dia — salva a cada toque (um registro por dia). */
function useAlimentacaoDoDia(dia: string) {
  const { data: registros = [] } = useAlimentacao(dia, dia);
  const salvar = useSalvarAlimentacao();
  const atual = registros[0];

  function escolher(campos: { alcool?: Alcool; doce?: Doce }) {
    salvar.mutate({ data: dia, campos }, { onError: (e: Error) => toast.error(e.message) });
  }
  return { atual, escolher };
}

function Perguntas({ dia }: { dia: string }) {
  const { atual, escolher } = useAlimentacaoDoDia(dia);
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

  return (
    <div className="space-y-1.5">
      {linha("Álcool?", ALCOOL_OPCOES, atual?.alcool, (v) => escolher({ alcool: v }))}
      {linha("Doce?", DOCE_OPCOES, atual?.doce, (v) => escolher({ doce: v }))}
    </div>
  );
}

function SituacaoDia({ dia }: { dia: string }) {
  const { atual } = useAlimentacaoDoDia(dia);
  if (!atual?.alcool || !atual?.doce) return null;
  return (
    <span className="text-xs text-muted-foreground">
      {diaLimpo(atual) ? "· dia limpo ✓" : "· dia não limpo"}
    </span>
  );
}

/** Dentro do formulário do Diário: usa a data da própria entrada. */
export function AlimentacaoDoDia({ data }: { data: string }) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center gap-1.5">
        <Label>Alimentação (opcional)</Label>
        <SituacaoDia dia={data} />
      </div>
      <Perguntas dia={data} />
      <p className="text-[11px] text-muted-foreground">
        Vale para o dia {data === hoje() ? "de hoje" : fmtData(data)} e já fica salvo ao tocar.
      </p>
    </div>
  );
}

/** Cartão com setas de dia (usado no cartão Saúde dos Pratos da Vida). */
export function CartaoAlimentacao({ className }: { className?: string }) {
  const [dia, setDia] = useState(hoje());
  return (
    <div className={cn("rounded-xl border border-border bg-card p-3", className)}>
      <div className="mb-2 flex items-center gap-1">
        <span className="text-sm font-semibold">🍽️ Alimentação</span>
        <span className="ml-1">
          <SituacaoDia dia={dia} />
        </span>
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
      <Perguntas dia={dia} />
    </div>
  );
}
