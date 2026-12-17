import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import {
  IconBooks,
  IconChevronRight,
  IconDroplet,
  IconLanguage,
  IconLayoutKanban,
  IconNotebook,
} from "@tabler/icons-react";
import { toast } from "sonner";
import type { AppIcon } from "@/components/app-icon";
import { MeterBar } from "@/components/ds";
import { useConclusoes, useEventos } from "@/features/agenda/hooks";
import { expandirOcorrencias } from "@/features/agenda/service";
import { useCreateRegistroAgua, useHidratacaoHoje } from "@/features/agua/hooks";
import { useDiario } from "@/features/diario/hooks";
import { useCartoesKanban } from "@/features/kanban/hooks";
import { useLivros } from "@/features/livros/hooks";
import { usePrioridades } from "@/features/prioridades/hooks";
import { hoje, horaAgora } from "@/lib/data";
import { cn } from "@/lib/utils";

const CARTAO = "rounded-3xl border bg-card p-4 shadow-sm";

function CabecalhoCartao({ titulo, acao }: { titulo: string; acao?: ReactNode }) {
  return (
    <div className="mb-3 flex items-center justify-between gap-2">
      <h2 className="text-base font-bold text-foreground">{titulo}</h2>
      {acao}
    </div>
  );
}

/* ------------------------------------------------------------- Agenda de hoje */

export function AgendaHojeCard() {
  const dia = hoje();
  const agora = horaAgora();
  const { data: eventos = [] } = useEventos();
  const { data: conclusoes = [] } = useConclusoes();

  const doDia = expandirOcorrencias(eventos, dia, dia)
    .map((o) => o.evento)
    .sort((a, b) => {
      if (a.dia_inteiro !== b.dia_inteiro) return a.dia_inteiro ? -1 : 1;
      return (a.hora_inicio ?? "").localeCompare(b.hora_inicio ?? "");
    });
  const concluido = (id: string) => conclusoes.some((c) => c.evento_id === id && c.data === dia);
  // O próximo compromisso com horário que ainda não passou ganha destaque.
  const proximoId = doDia.find(
    (e) =>
      !e.dia_inteiro && e.hora_inicio && e.hora_inicio.slice(0, 5) >= agora && !concluido(e.id),
  )?.id;
  const visiveis = doDia.slice(0, 5);

  return (
    <section aria-label="Agenda de hoje" className={cn(CARTAO, "mb-4")}>
      <CabecalhoCartao
        titulo="Agenda de hoje"
        acao={
          <Link to="/agenda" className="py-1 text-sm font-semibold text-primary">
            Ver tudo
          </Link>
        }
      />
      {visiveis.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nada marcado pra hoje.</p>
      ) : (
        <ul className="flex flex-col divide-y">
          {visiveis.map((e) => {
            const feito = concluido(e.id);
            const destaque = e.id === proximoId;
            return (
              <li key={e.id} className="flex items-center gap-3 py-2.5">
                <span
                  className={cn(
                    "w-16 shrink-0 text-[13px] font-semibold",
                    destaque ? "text-primary" : "text-muted-foreground",
                  )}
                >
                  {e.dia_inteiro ? "Dia todo" : (e.hora_inicio ?? "").slice(0, 5)}
                </span>
                <span
                  className={cn(
                    "min-w-0 flex-1 truncate text-[15px] text-foreground",
                    destaque && "font-semibold",
                    feito && "text-muted-foreground line-through",
                  )}
                >
                  {e.titulo}
                </span>
              </li>
            );
          })}
        </ul>
      )}
      {doDia.length > visiveis.length && (
        <p className="mt-1 text-xs text-muted-foreground">
          +{doDia.length - visiveis.length} na agenda
        </p>
      )}
    </section>
  );
}

/* ------------------------------------------------------------------ Urgentes */

export function UrgentesCard() {
  const { data: prioridades = [] } = usePrioridades();
  const vermelhas = prioridades
    .filter((p) => p.cor === "vermelho" && !p.concluida)
    .sort((a, b) => a.ordem - b.ordem);
  if (vermelhas.length === 0) return null;
  const visiveis = vermelhas.slice(0, 4);

  return (
    <Link to="/prioridades" aria-label="Prioridades urgentes" className={cn(CARTAO, "mb-4 block")}>
      <CabecalhoCartao
        titulo="Urgentes"
        acao={
          <span className="rounded-full bg-red-600 px-2.5 py-0.5 text-xs font-bold text-white">
            {vermelhas.length}
          </span>
        }
      />
      <ul className="flex flex-col gap-2">
        {visiveis.map((p) => (
          <li key={p.id} className="flex items-center gap-2.5">
            <span className="size-2 shrink-0 rounded-full bg-red-600" />
            <span className="min-w-0 flex-1 truncate text-[15px] text-foreground">{p.titulo}</span>
          </li>
        ))}
      </ul>
      {vermelhas.length > visiveis.length && (
        <p className="mt-2 text-xs text-muted-foreground">
          +{vermelhas.length - visiveis.length} urgentes
        </p>
      )}
    </Link>
  );
}

/* ------------------------------------------------------- Quadrinhos (2 colunas) */

function Quadro({
  to,
  rotulo,
  icon: Icon,
  cor,
  children,
}: {
  to: string;
  rotulo: string;
  icon: AppIcon;
  cor: string;
  children: ReactNode;
}) {
  return (
    <Link
      to={to}
      className={cn(CARTAO, "flex min-h-[148px] flex-col gap-2 transition active:scale-[0.98]")}
    >
      <div className="flex items-center gap-2">
        <Icon className={cn("size-5", cor)} stroke={1.9} aria-hidden="true" />
        <h2 className="text-sm font-bold text-foreground">{rotulo}</h2>
      </div>
      {children}
    </Link>
  );
}

function litros(ml: number): string {
  return (ml / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 });
}

function AguaQuadro() {
  const { totalHoje, metaHoje, progresso } = useHidratacaoHoje();
  const registrar = useCreateRegistroAgua();
  return (
    <Quadro to="/agua" rotulo="Água" icon={IconDroplet} cor="text-sky-600 dark:text-sky-400">
      <p className="text-[22px] font-bold leading-tight text-foreground">
        {litros(totalHoje)}{" "}
        {metaHoje ? (
          <span className="text-sm font-medium text-muted-foreground">de {litros(metaHoje)} L</span>
        ) : (
          <span className="text-sm font-medium text-muted-foreground">L</span>
        )}
      </p>
      {progresso != null && <MeterBar value={progresso} color="#0284C7" />}
      <button
        type="button"
        disabled={registrar.isPending}
        onClick={(e) => {
          // O quadro todo é um link: o botão registra sem abrir a tela.
          e.preventDefault();
          e.stopPropagation();
          registrar.mutate(250, {
            onSuccess: () => toast.success("+250 ml registrados"),
            onError: (err: Error) => toast.error(err.message),
          });
        }}
        className="mt-auto h-11 rounded-xl border bg-secondary text-sm font-semibold text-foreground transition hover:bg-muted disabled:opacity-60"
      >
        + 250 ml
      </button>
    </Quadro>
  );
}

function DiarioQuadro() {
  const { data: entradas = [] } = useDiario();
  const escrito = entradas.some((e) => e.data === hoje());
  return (
    <Quadro
      to="/diario"
      rotulo="Diário"
      icon={IconNotebook}
      cor="text-amber-600 dark:text-amber-400"
    >
      {escrito ? (
        <p className="text-[22px] font-bold leading-tight text-emerald-700 dark:text-emerald-400">
          Escrito ✓
        </p>
      ) : (
        <p className="text-[22px] font-bold leading-tight text-foreground">Ainda não</p>
      )}
      <p className="text-[13px] leading-snug text-muted-foreground">
        {escrito ? "A reflexão do dia também entra aqui." : "Toque pra escrever o de hoje."}
      </p>
    </Quadro>
  );
}

function KanbanQuadro() {
  const { data: cartoes = [] } = useCartoesKanban();
  const conta = (coluna: string) => cartoes.filter((c) => c.coluna === coluna).length;
  return (
    <Quadro
      to="/kanban"
      rotulo="Kanban"
      icon={IconLayoutKanban}
      cor="text-orange-600 dark:text-orange-400"
    >
      <p className="text-[22px] font-bold leading-tight text-foreground">
        {conta("em_processamento")}{" "}
        <span className="text-sm font-medium text-muted-foreground">em andamento</span>
      </p>
      <p className="text-[13px] leading-snug text-muted-foreground">
        {conta("a_fazer")} a fazer · {conta("backlog")} no backlog
      </p>
    </Quadro>
  );
}

function LivrosQuadro() {
  const { data: livros = [] } = useLivros();
  const ano = hoje().slice(0, 4);
  const doAno = livros.filter((l) => l.data.startsWith(ano)).length;
  const ultimo = livros[0];
  return (
    <Quadro to="/livros" rotulo="Livros" icon={IconBooks} cor="text-rose-600 dark:text-rose-400">
      {ultimo ? (
        <>
          <p className="text-xs text-muted-foreground">Último registrado</p>
          <p className="line-clamp-2 text-[15px] font-semibold leading-snug text-foreground">
            {ultimo.titulo}
          </p>
          <p className="mt-auto text-[13px] text-muted-foreground">
            {doAno} {doAno === 1 ? "livro" : "livros"} em {ano}
          </p>
        </>
      ) : (
        <p className="text-[13px] text-muted-foreground">Nenhum livro registrado ainda.</p>
      )}
    </Quadro>
  );
}

export function QuadrosResumo() {
  return (
    <div className="mb-4 grid grid-cols-2 gap-3">
      <AguaQuadro />
      <DiarioQuadro />
      <KanbanQuadro />
      <LivrosQuadro />
    </div>
  );
}

export function VocabularioAtalho() {
  return (
    <Link
      to="/vocabulario"
      className="mb-5 flex min-h-[52px] items-center gap-3 rounded-2xl border bg-card px-4 py-3 shadow-sm transition active:scale-[0.99]"
    >
      <IconLanguage className="size-5 text-violet-600 dark:text-violet-400" aria-hidden="true" />
      <span className="flex-1 text-[15px] font-semibold text-foreground">
        Vocabulário · revisar palavras
      </span>
      <IconChevronRight className="size-4 text-muted-foreground" aria-hidden="true" />
    </Link>
  );
}
