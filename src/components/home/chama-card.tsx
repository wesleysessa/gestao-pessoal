import { Link } from "@tanstack/react-router";
import { IconCircle, IconCircleCheckFilled, IconFlame } from "@tabler/icons-react";
import { useStreakResumo } from "@/features/streak/hooks";
import { cn } from "@/lib/utils";

const CARTAO = "mb-4 rounded-3xl border bg-card p-4 shadow-sm";

/**
 * Chama Acesa de hoje: as 5 tarefas, o que já foi feito e quantas faltam
 * para acender (meta: 3). Cada tarefa leva à tela onde se cumpre.
 */
export function ChamaHojeCard() {
  const { tarefas, feitasHoje, META_DIARIA } = useStreakResumo();
  const acesa = feitasHoje >= META_DIARIA;
  const faltam = Math.max(0, META_DIARIA - feitasHoje);

  return (
    <section aria-label="Chama Acesa de hoje" className={CARTAO}>
      <div className="mb-1 flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-1.5 text-base font-bold text-foreground">
          <IconFlame
            className={cn(
              "size-5",
              acesa ? "fill-orange-500 text-orange-500" : "text-muted-foreground",
            )}
          />
          Chama Acesa hoje
        </h2>
        <span
          className={cn(
            "rounded-full px-2.5 py-0.5 text-xs font-bold",
            acesa ? "bg-orange-500 text-white" : "bg-secondary text-foreground",
          )}
        >
          {Math.min(feitasHoje, META_DIARIA)} de {META_DIARIA}
        </span>
      </div>
      <p
        className={cn(
          "mb-3 text-sm",
          acesa ? "font-medium text-orange-600 dark:text-orange-400" : "text-muted-foreground",
        )}
      >
        {acesa
          ? "Chama acesa hoje ✓"
          : faltam === 1
            ? "Falta 1 tarefa para acender a chama"
            : `Faltam ${faltam} tarefas para acender a chama`}
      </p>
      <ul className="flex flex-col gap-1">
        {tarefas.map((t) => (
          <li key={t.rotulo}>
            <Link
              to={t.to}
              className="flex items-center gap-2.5 rounded-xl px-1 py-1.5 transition hover:bg-secondary"
            >
              {t.feita ? (
                <IconCircleCheckFilled className="size-5 shrink-0 text-green-600 dark:text-green-500" />
              ) : (
                <IconCircle className="size-5 shrink-0 text-muted-foreground/50" />
              )}
              <span
                className={cn(
                  "flex-1 text-[15px]",
                  t.feita ? "text-foreground" : "text-muted-foreground",
                )}
              >
                {t.rotulo}
              </span>
              <span className="text-xs text-muted-foreground">{t.feita ? "Feito" : t.acao}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
