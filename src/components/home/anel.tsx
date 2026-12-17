import type { ReactNode } from "react";

/**
 * Anel de progresso (estilo relógio): trilho + arco preenchido de 0 a 1.
 * O conteúdo do meio (valor) vem em `children`.
 */
export function Anel({
  valor,
  tamanho = 72,
  espessura = 7,
  cor,
  trilho,
  rotulo,
  children,
}: {
  valor: number;
  tamanho?: number;
  espessura?: number;
  cor: string;
  /** Cor do trilho; sem ela, cinza claro (ou escuro no modo escuro). */
  trilho?: string;
  /** Texto para leitores de tela. */
  rotulo: string;
  children?: ReactNode;
}) {
  const r = (tamanho - espessura) / 2;
  const c = 2 * Math.PI * r;
  const p = Math.max(0, Math.min(1, valor));
  return (
    <div
      className="relative shrink-0"
      style={{ width: tamanho, height: tamanho }}
      role="img"
      aria-label={rotulo}
    >
      <svg width={tamanho} height={tamanho} className="-rotate-90" aria-hidden="true">
        <circle
          cx={tamanho / 2}
          cy={tamanho / 2}
          r={r}
          fill="none"
          stroke={trilho}
          strokeWidth={espessura}
          className={trilho ? undefined : "stroke-slate-200 dark:stroke-slate-700"}
        />
        <circle
          cx={tamanho / 2}
          cy={tamanho / 2}
          r={r}
          fill="none"
          stroke={cor}
          strokeWidth={espessura}
          strokeLinecap="round"
          strokeDasharray={`${c * p} ${c}`}
          className="transition-[stroke-dasharray] duration-500 ease-out"
        />
      </svg>
      <div className="absolute inset-0 flex items-center justify-center" aria-hidden="true">
        {children}
      </div>
    </div>
  );
}
