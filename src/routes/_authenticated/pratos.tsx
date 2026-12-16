import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  IconAlertTriangle,
  IconArchive,
  IconArrowDown,
  IconArrowUp,
  IconChevronLeft,
  IconChevronRight,
  IconEqual,
  IconPencil,
  IconPlus,
} from "@tabler/icons-react";
import { toast } from "sonner";
import { SectionHeader } from "@/components/ds";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { addDias, fmtData, hoje } from "@/lib/data";
import { useCheckinsAcademia } from "@/features/academia/hooks";
import { useConclusoes, useEventos } from "@/features/agenda/hooks";
import { useMetasAgua } from "@/features/agua/hooks";
import { metaVigenteEm } from "@/features/agua/service";
import { useCartoesKanban } from "@/features/kanban/hooks";
import { useItensRotina, useRegistrosRotina } from "@/features/rotina/hooks";
import { CORES_ROTINA, DIAS_SEMANA_CURTO, corDe, diaDaSemana } from "@/features/rotina/types";
import type { CorRotina } from "@/features/rotina/types";
import {
  useAguaPorDia,
  useAlimentacao,
  useArquivarPrato,
  useCriarPratosIniciais,
  usePratos,
  useSalvarPrato,
} from "@/features/pratos/hooks";
import { calcularPratos, type LinhaPrato, type ResultadoPrato } from "@/features/pratos/calculo";
import { CartaoAlimentacao } from "@/features/pratos/components/cartao-alimentacao";
import { ESTADO_INFO, TIPO_PRATO_LABEL, type Prato, type TipoPrato } from "@/features/pratos/types";

export const Route = createFileRoute("/_authenticated/pratos")({
  component: Pratos,
});

const ORIGEM_LABEL: Record<LinhaPrato["origem"], string> = {
  rotina: "Rotina",
  agenda: "Agenda",
  kanban: "Kanban concluído",
  saude: "Saúde",
};

function Pratos() {
  const { data: pratos = [], isSuccess: pratosCarregados } = usePratos();
  const criarIniciais = useCriarPratosIniciais();
  const iniciou = useRef(false);

  // Primeiro acesso: cria os pratos do modelo (e os itens de Família).
  useEffect(() => {
    if (!pratosCarregados || pratos.length > 0 || iniciou.current) return;
    iniciou.current = true;
    criarIniciais.mutate(undefined, {
      onSuccess: () =>
        toast.success("Pratos criados — e os itens de Família na Rotina e na Agenda"),
      onError: (e: Error) => toast.error(e.message),
    });
  }, [pratosCarregados, pratos.length, criarIniciais]);

  const [ate, setAte] = useState(hoje());
  const de = addDias(ate, -6);
  const deAnterior = addDias(de, -7);

  const { data: itensRotina = [] } = useItensRotina();
  const { data: registrosRotina = [] } = useRegistrosRotina(deAnterior, ate);
  const { data: eventos = [] } = useEventos();
  const { data: conclusoes = [] } = useConclusoes();
  const { data: cartoes = [] } = useCartoesKanban();
  const { data: checkins = [] } = useCheckinsAcademia();
  const { data: metas = [] } = useMetasAgua();
  const { data: aguaPorDia = new Map<string, number>() } = useAguaPorDia(deAnterior, ate);
  const { data: alimentacao = [] } = useAlimentacao(deAnterior, ate);

  const [aberto, setAberto] = useState<string | null>(null);
  const [editando, setEditando] = useState(false);
  const [pratoEdicao, setPratoEdicao] = useState<Prato | "novo" | null>(null);

  const { atual, anterior } = useMemo(() => {
    const base = {
      pratos,
      itensRotina,
      registrosRotina,
      eventos,
      conclusoes,
      cartoes,
      diasAcademia: new Set(checkins.map((c) => c.data)),
      aguaPorDia,
      metaAguaEm: (dia: string) => metaVigenteEm(metas, dia),
      alimentacao,
    };
    return {
      atual: calcularPratos({ ...base, de, ate }),
      anterior: calcularPratos({ ...base, de: deAnterior, ate: addDias(ate, -7) }),
    };
  }, [
    pratos,
    itensRotina,
    registrosRotina,
    eventos,
    conclusoes,
    cartoes,
    checkins,
    aguaPorDia,
    metas,
    alimentacao,
    de,
    ate,
    deAnterior,
  ]);

  // Vidro parando no topo, depois vidros, depois plásticos (cada grupo na ordem).
  const ordenados = useMemo(() => {
    const peso = (r: ResultadoPrato) =>
      r.prato.tipo === "vidro" ? (r.estado === "parando" ? 0 : 1) : 2;
    return [...atual.resultados].sort((a, b) => peso(a) - peso(b) || a.prato.ordem - b.prato.ordem);
  }, [atual]);

  const vidrosCaindo = ordenados.filter((r) => r.prato.tipo === "vidro" && r.estado === "parando");

  return (
    <div className="mx-auto max-w-2xl px-4 py-4">
      <SectionHeader
        overline="Gestão Pessoal"
        title="Pratos da Vida"
        action={
          pratos.length > 0 && (
            <Button
              variant={editando ? "default" : "outline"}
              size="sm"
              onClick={() => setEditando((v) => !v)}
            >
              {editando ? (
                "Concluir"
              ) : (
                <>
                  <IconPencil className="size-4" /> Editar pratos
                </>
              )}
            </Button>
          )
        }
      />
      <p className="-mt-2 mb-4 text-sm text-muted-foreground">
        Quais pratos estão girando e quais estão parando. Vidro não pode cair; plástico cai e
        levanta de novo.
      </p>

      <div className="mb-4 flex items-center justify-between rounded-lg border border-border bg-card px-2 py-1.5 text-sm">
        <button
          type="button"
          aria-label="Semana anterior"
          className="p-1 text-muted-foreground"
          onClick={() => setAte(addDias(ate, -7))}
        >
          <IconChevronLeft className="size-5" />
        </button>
        <span>
          {fmtData(de).slice(0, 5)} a {fmtData(ate).slice(0, 5)}
          {ate === hoje() && <span className="text-muted-foreground"> · últimos 7 dias</span>}
        </span>
        <button
          type="button"
          aria-label="Próxima semana"
          className="p-1 text-muted-foreground disabled:opacity-30"
          disabled={ate >= hoje()}
          onClick={() => setAte(addDias(ate, 7) > hoje() ? hoje() : addDias(ate, 7))}
        >
          <IconChevronRight className="size-5" />
        </button>
      </div>

      {!editando && vidrosCaindo.length > 0 && (
        <div className="mb-3 flex items-start gap-2 rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-sm">
          <IconAlertTriangle className="mt-0.5 size-4 shrink-0 text-rose-600" />
          <span>
            Prato de vidro parando:{" "}
            <strong>{vidrosCaindo.map((r) => r.prato.nome).join(", ")}</strong>. Vale colocar
            atenção nele nesta semana.
          </span>
        </div>
      )}

      <div className="space-y-2">
        {ordenados.map((r) => (
          <CartaoPrato
            key={r.prato.id}
            r={r}
            anterior={anterior.resultados.find((x) => x.prato.id === r.prato.id)}
            aberto={aberto === r.prato.id}
            editando={editando}
            onToggle={() => setAberto(aberto === r.prato.id ? null : r.prato.id)}
            onEditar={() => setPratoEdicao(r.prato)}
          />
        ))}
      </div>

      {editando && (
        <Button variant="outline" className="mt-3 w-full" onClick={() => setPratoEdicao("novo")}>
          <IconPlus className="size-4" /> Novo prato
        </Button>
      )}

      {!editando && atual.semPrato.length > 0 && (
        <div className="mt-6 rounded-xl border border-dashed border-border p-3">
          <h3 className="text-sm font-semibold">Sem prato</h3>
          <p className="mb-2 text-xs text-muted-foreground">
            Não contam em nenhum prato. Para contar, escolha o prato no item da Rotina ou no evento
            da Agenda.
          </p>
          <ul className="space-y-1 text-xs">
            {atual.semPrato.map((l) => (
              <li key={l.chave} className="flex gap-2">
                <span className="text-muted-foreground">{ORIGEM_LABEL[l.origem]}</span>
                <span className="min-w-0 flex-1 truncate">{l.rotulo}</span>
                <span className="tabular-nums text-muted-foreground">
                  {l.feito}/{l.planejado}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {pratoEdicao && (
        <DialogPrato
          prato={pratoEdicao === "novo" ? null : pratoEdicao}
          proximaOrdem={pratos.length}
          onFechar={() => setPratoEdicao(null)}
        />
      )}
    </div>
  );
}

function CartaoPrato({
  r,
  anterior,
  aberto,
  editando,
  onToggle,
  onEditar,
}: {
  r: ResultadoPrato;
  anterior: ResultadoPrato | undefined;
  aberto: boolean;
  editando: boolean;
  onToggle: () => void;
  onEditar: () => void;
}) {
  const info = ESTADO_INFO[r.estado];
  const cor = corDe(r.prato.cor);
  const ehSaude = r.diasLimpos !== undefined;
  const pct = r.pct == null ? null : Math.round(r.pct * 100);
  const pctAnt = anterior?.pct == null ? null : Math.round(anterior.pct * 100);
  const Seta =
    pct == null || pctAnt == null
      ? null
      : pct > pctAnt
        ? IconArrowUp
        : pct < pctAnt
          ? IconArrowDown
          : IconEqual;

  return (
    <div className="rounded-xl border border-border bg-card">
      <button
        type="button"
        className="flex w-full items-center gap-3 p-3 text-left"
        onClick={editando ? onEditar : onToggle}
      >
        <span className={cn("h-10 w-1.5 shrink-0 rounded-full", cor.chip)} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="font-semibold">{r.prato.nome}</span>
            <span className="rounded-full border border-border px-1.5 text-[10px] text-muted-foreground">
              {TIPO_PRATO_LABEL[r.prato.tipo as TipoPrato]}
            </span>
          </div>
          <div className={cn("text-xs", info.cor)}>
            {info.emoji} {info.label}
            {r.planejado === 0 && r.feito === 0 && r.prato.tipo === "vidro" && (
              <span className="text-muted-foreground"> · nada planejado</span>
            )}
          </div>
          {!editando && (
            <div className="mt-1.5 flex gap-1">
              {r.porDia.map((d) => {
                const futuro = d.data > hoje();
                const p = d.planejado > 0 ? d.feito / d.planejado : d.feito > 0 ? 1 : null;
                return (
                  <div key={d.data} className="flex flex-1 flex-col items-center gap-0.5">
                    <div
                      className={cn(
                        "h-1.5 w-full rounded-full",
                        futuro || p == null
                          ? "bg-muted"
                          : p >= 0.7
                            ? "bg-emerald-500"
                            : p >= 0.4
                              ? "bg-amber-400"
                              : "bg-rose-500",
                      )}
                    />
                    <span className="text-[9px] text-muted-foreground">
                      {DIAS_SEMANA_CURTO[diaDaSemana(d.data)][0]}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
        {editando ? (
          <IconPencil className="size-4 text-muted-foreground" />
        ) : (
          <div className="shrink-0 text-right">
            <div className="text-lg font-semibold tabular-nums">
              {pct == null ? "—" : `${pct}%`}
            </div>
            <div className="text-[11px] text-muted-foreground tabular-nums">
              {r.feito}/{r.planejado} feitos
            </div>
            {ehSaude && (
              <div className="text-[11px] text-muted-foreground">
                {r.diasLimpos}/{r.porDia.filter((d) => d.data <= hoje()).length} dias limpos
              </div>
            )}
          </div>
        )}
      </button>

      {aberto && !editando && (
        <div className="space-y-3 border-t border-border p-3 text-xs">
          <p className="flex items-center gap-1 text-muted-foreground">
            Semana anterior: {pctAnt == null ? "sem dados" : `${pctAnt}%`}
            {Seta && <Seta className="size-3.5" />}
          </p>
          {r.linhas.length === 0 ? (
            <p className="text-muted-foreground">
              Nada contou neste prato. Etiquete itens da Rotina, eventos da Agenda ou cartões do
              Kanban com o prato “{r.prato.nome}”.
            </p>
          ) : (
            <ul className="space-y-1">
              {r.linhas.map((l) => (
                <li key={l.chave} className="flex items-center gap-2">
                  <span className="w-20 shrink-0 text-muted-foreground">
                    {ORIGEM_LABEL[l.origem]}
                  </span>
                  <span className="min-w-0 flex-1 truncate">{l.rotulo}</span>
                  <span className="tabular-nums">
                    {l.origem === "kanban" ? "✓" : `${l.feito}/${l.planejado}`}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {ehSaude && <CartaoAlimentacao />}
        </div>
      )}
    </div>
  );
}

function DialogPrato({
  prato,
  proximaOrdem,
  onFechar,
}: {
  prato: Prato | null;
  proximaOrdem: number;
  onFechar: () => void;
}) {
  const salvar = useSalvarPrato();
  const arquivar = useArquivarPrato();
  const [nome, setNome] = useState(prato?.nome ?? "");
  const [tipo, setTipo] = useState<TipoPrato>((prato?.tipo as TipoPrato) ?? "plastico");
  const [cor, setCor] = useState(prato?.cor ?? "cinza");

  function confirmar() {
    if (!nome.trim()) return;
    salvar.mutate(
      {
        id: prato?.id ?? null,
        input: { nome: nome.trim(), tipo, cor, ...(prato ? {} : { ordem: proximaOrdem }) },
      },
      { onSuccess: onFechar, onError: (e: Error) => toast.error(e.message) },
    );
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>{prato ? "Editar prato" : "Novo prato"}</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1">
            <Label htmlFor="pr-nome">Nome</Label>
            <Input id="pr-nome" value={nome} onChange={(e) => setNome(e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label>Tipo</Label>
            <div className="grid grid-cols-2 gap-2">
              {(["vidro", "plastico"] as TipoPrato[]).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTipo(t)}
                  className={cn(
                    "rounded-md border p-2 text-left text-sm",
                    tipo === t ? "border-primary ring-1 ring-primary" : "border-border",
                  )}
                >
                  <div className="font-medium">{TIPO_PRATO_LABEL[t]}</div>
                  <div className="text-[11px] text-muted-foreground">
                    {t === "vidro" ? "Não pode cair" : "Cai e levanta de novo"}
                  </div>
                </button>
              ))}
            </div>
          </div>
          <div className="space-y-1">
            <Label>Cor</Label>
            <div className="flex flex-wrap gap-1.5">
              {(Object.keys(CORES_ROTINA) as CorRotina[]).map((c) => (
                <button
                  key={c}
                  type="button"
                  aria-label={CORES_ROTINA[c].nome}
                  onClick={() => setCor(c)}
                  className={cn(
                    "size-7 rounded-full",
                    CORES_ROTINA[c].chip,
                    cor === c && "ring-2 ring-primary ring-offset-2 ring-offset-background",
                  )}
                />
              ))}
            </div>
          </div>
          {prato &&
            ["saude", "trabalho", "financas"].includes(
              prato.nome
                .normalize("NFD")
                .replace(/\p{Diacritic}/gu, "")
                .toLowerCase(),
            ) && (
              <p className="text-[11px] text-muted-foreground">
                Este nome tem regra automática (Saúde: água, academia e alimentação; Trabalho:
                Agenda e Kanban profissionais; Finanças: 💸 / Contas a Pagar). Se renomear, a regra
                deixa de valer.
              </p>
            )}
        </div>
        <div className="flex gap-2">
          {prato && (
            <Button
              variant="ghost"
              className="text-destructive"
              disabled={arquivar.isPending}
              onClick={() =>
                arquivar.mutate(prato.id, {
                  onSuccess: onFechar,
                  onError: (e: Error) => toast.error(e.message),
                })
              }
            >
              <IconArchive className="size-4" /> Remover
            </Button>
          )}
          <Button
            className="ml-auto"
            disabled={!nome.trim() || salvar.isPending}
            onClick={confirmar}
          >
            Salvar
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
