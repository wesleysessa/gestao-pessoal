import { Link } from "@tanstack/react-router";
import { IconCircle, IconCircleCheckFilled, IconFlame } from "@tabler/icons-react";
import { useStreakResumo } from "@/features/streak/hooks";
import { cn } from "@/lib/utils";

const CARTAO = "mb-4 rounded-3xl border bg-card p-4 shadow-sm";

/**
 * Chama Acesa de hoje: as 5 tarefas, o que já foi feito e quantas faltam
 * (meta: 3). Com a sequência viva, a chama já aparece acesa e o texto diz o
 * que falta para mantê-la; zerada, o que falta para acender.
 * Cada tarefa leva à tela onde se cumpre.
 */
export function ChamaHojeCard() {
  const { tarefas, feitasHoje, streakExibido, META_DIARIA } = useStreakResumo();
  const metaBatida = feitasHoje >= META_DIARIA;
  // Acesa enquanto a sequência estiver viva, mesmo antes de cumprir o dia.
  const acesa = streakExibido > 0;
  const faltam = Math.max(0, META_DIARIA - feitasHoje);
  const textoFaltam = faltam === 1 ? "Falta 1 tarefa" : `Faltam ${faltam} tarefas`;
  const dias = streakExibido === 1 ? "1 dia" : `${streakExibido} dias`;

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
            metaBatida ? "bg-orange-500 text-white" : "bg-secondary text-foreground",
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
        {metaBatida
          ? `Chama acesa: ${dias}. Hoje está garantido ✓`
          : acesa
            ? `Chama acesa: ${dias}. ${textoFaltam} hoje para mantê-la acesa`
            : `${textoFaltam} para acender a chama`}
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
