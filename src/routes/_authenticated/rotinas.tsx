import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import {
  IconArchive,
  IconCheck,
  IconChevronLeft,
  IconChevronRight,
  IconPencil,
  IconPlus,
  IconRepeat,
  IconTilde,
  IconX,
} from "@tabler/icons-react";
import { toast } from "sonner";
import { MeterBar, SectionHeader } from "@/components/ds";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { SeletorPrato } from "@/features/pratos/components/seletor-prato";
import { addDias, domingoDaSemana, fmtData, hoje, horaAgora } from "@/lib/data";
import {
  atrasoMinutos,
  corPercentual,
  fmtRealizado,
  percentualRotina,
} from "@/features/rotina/percentual";
import {
  useArquivarItemRotina,
  useCarregarModeloRotina,
  useDesmarcarRotina,
  useItensRotina,
  useMarcarRotina,
  useRegistrosRotina,
  useSalvarItemRotina,
} from "@/features/rotina/hooks";
import {
  CORES_ROTINA,
  DIAS_SEMANA_CURTO,
  SKILLS_ROTINA,
  STATUS_LABEL,
  corDe,
  diaDaSemana,
  fmtHorario,
  itensDoDia,
  type CorRotina,
  type ItemRotina,
  type RegistroRotina,
  type StatusRotina,
} from "@/features/rotina/types";

export const Route = createFileRoute("/_authenticated/rotinas")({
  // ?data=AAAA-MM-DD abre o Meu dia naquela data (link do Diário).
  validateSearch: (s: Record<string, unknown>): { data?: string } =>
    typeof s.data === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s.data) ? { data: s.data } : {},
  component: RotinaDoDia,
});

const STATUS_ESTILO: Record<StatusRotina, { botao: string; icone: typeof IconCheck }> = {
  feito: { botao: "border-emerald-600 bg-emerald-600 text-white", icone: IconCheck },
  diferente: { botao: "border-amber-500 bg-amber-500 text-white", icone: IconTilde },
  nao_feito: { botao: "border-rose-600 bg-rose-600 text-white", icone: IconX },
};

function RotinaDoDia() {
  const { data: itens = [], isLoading } = useItensRotina();
  const busca = Route.useSearch();
  const [dataSel, setDataSel] = useState(busca.data ?? hoje());
  const [perguntaHora, setPerguntaHora] = useState<ItemRotina | null>(null);
  const [editando, setEditando] = useState(false);
  const [itemStatus, setItemStatus] = useState<ItemRotina | null>(null);
  const [itemEdicao, setItemEdicao] = useState<ItemRotina | "novo" | null>(null);

  const inicioSemana = useMemo(() => domingoDaSemana(dataSel), [dataSel]);
  const fimSemana = addDias(inicioSemana, 6);
  const { data: registros = [] } = useRegistrosRotina(inicioSemana, fimSemana);

  const marcar = useMarcarRotina();
  const desmarcar = useDesmarcarRotina();
  const carregarModelo = useCarregarModeloRotina();

  const registroDe = (itemId: string, data: string) =>
    registros.find((r) => r.item_id === itemId && r.data === data);

  const doDia = useMemo(
    () => (editando ? itens.filter((i) => i.ativo) : itensDoDia(itens, dataSel)),
    [itens, dataSel, editando],
  );

  // Pendentes em cima; os já marcados (cumprido, diferente ou não feito) descem
  // pro fim da lista, apagadinhos. A ordem por horário se mantém em cada grupo.
  const listaOrdenada = useMemo(() => {
    if (editando) return doDia;
    const marcado = (id: string) => registros.some((r) => r.item_id === id && r.data === dataSel);
    return [...doDia.filter((i) => !marcado(i.id)), ...doDia.filter((i) => marcado(i.id))];
  }, [doDia, registros, dataSel, editando]);

  const pct = useMemo(
    () => percentualRotina(itens, registros, dataSel),
    [itens, registros, dataSel],
  );
  const pctPrincipal = pct.ateAgora ?? pct.doDia;

  const desviosSemana = useMemo(
    () =>
      registros
        .filter((r) => r.status !== "feito")
        .sort((a, b) => a.data.localeCompare(b.data))
        .map((r) => ({ r, item: itens.find((i) => i.id === r.item_id) })),
    [registros, itens],
  );

  /** Toque rápido no círculo: vazio → cumpri; cumpri → limpa; diferente/não → abre. */
  function toqueRapido(item: ItemRotina) {
    const r = registroDe(item.id, dataSel);
    const erro = { onError: (e: Error) => toast.error(e.message) };
    if (!r) {
      // Hoje: marca com a hora atual, sem perguntar. Outro dia: pergunta a hora.
      if (dataSel === hoje())
        marcar.mutate(
          { itemId: item.id, data: dataSel, status: "feito", realizadoEm: horaAgora() },
          erro,
        );
      else setPerguntaHora(item);
    } else if (r.status === "feito") desmarcar.mutate({ itemId: item.id, data: dataSel }, erro);
    else setItemStatus(item);
  }

  return (
    <div className="mx-auto max-w-2xl px-4 py-4">
      <SectionHeader
        overline="Rotina do dia"
        title="Meu dia"
        action={
          itens.length > 0 && (
            <Button
              variant={editando ? "default" : "outline"}
              size="sm"
              onClick={() => setEditando((v) => !v)}
            >
              {editando ? (
                "Concluir edição"
              ) : (
                <>
                  <IconPencil className="size-4" /> Editar rotina
                </>
              )}
            </Button>
          )
        }
      />
      <p className="-mt-2 mb-4 text-sm text-muted-foreground">
        Um pouquinho de cada coisa, sempre no mesmo lugar. Sem ansiedade, tudo no seu tempo.
      </p>

      {!isLoading && itens.length === 0 && (
        <div className="flex flex-col items-center gap-3 rounded-card border border-dashed border-border bg-card p-8 text-center">
          <IconRepeat className="size-8 text-muted-foreground" stroke={1.5} />
          <p className="text-sm text-muted-foreground">
            Sua rotina ainda está vazia. Comece pelo seu modelo (dá pra editar tudo depois) ou monte
            do zero.
          </p>
          <div className="flex flex-wrap justify-center gap-2">
            <Button
              disabled={carregarModelo.isPending}
              onClick={() =>
                carregarModelo.mutate(undefined, {
                  onSuccess: () => toast.success("Rotina carregada"),
                  onError: (e: Error) => toast.error(e.message),
                })
              }
            >
              Carregar meu modelo
            </Button>
            <Button variant="outline" onClick={() => setItemEdicao("novo")}>
              Começar do zero
            </Button>
          </div>
        </div>
      )}

      {itens.length > 0 && !editando && (
        <>
          <SemanaNav
            inicio={inicioSemana}
            dataSel={dataSel}
            onSelecionar={setDataSel}
            progresso={(d) => {
              const p = percentualRotina(itens, registros, d);
              return { feitos: p.cumpridos, total: p.total, cor: corPercentual(p.doDia).texto };
            }}
          />
          <div className="mb-3 rounded-xl border border-border bg-card p-3">
            <div className="flex items-baseline gap-2">
              <span
                className={cn("text-2xl font-bold tabular-nums", corPercentual(pctPrincipal).texto)}
              >
                {pctPrincipal == null ? "—" : `${Math.round(pctPrincipal * 100)}%`}
              </span>
              <span className="text-sm text-muted-foreground">
                {pct.ateAgora != null
                  ? "até agora"
                  : dataSel === hoje()
                    ? "do dia"
                    : `em ${fmtData(dataSel)}`}
              </span>
              {pct.ateAgora != null && pct.doDia != null && (
                <span className="ml-auto text-xs text-muted-foreground">
                  {Math.round(pct.doDia * 100)}% do dia
                </span>
              )}
            </div>
            <MeterBar
              className="my-2"
              value={(pctPrincipal ?? 0) * 100}
              color={corPercentual(pctPrincipal).barra}
            />
            <p className="text-xs text-muted-foreground">
              {pct.feito} cumpridos · {pct.diferente} diferente · {pct.naoFeito} não cumprido
              {pct.naoFeito === 1 ? "" : "s"} · {pct.semMarcacao} sem marcação
            </p>
          </div>
        </>
      )}

      <div className="space-y-2">
        {listaOrdenada.map((item) => {
          const r = editando ? undefined : registroDe(item.id, dataSel);
          const cor = corDe(item.cor);
          const est = r ? STATUS_ESTILO[r.status as StatusRotina] : null;
          const Icone = est?.icone ?? IconCheck;
          return (
            <div
              key={item.id}
              className={cn(
                "flex gap-3 rounded-xl border border-border bg-card p-3 transition-opacity",
                item.destaque && cor.fundo,
                r && "opacity-60",
              )}
            >
              <div className="w-16 shrink-0 pt-0.5">
                <div className="font-semibold tabular-nums">{fmtHorario(item.horario)}</div>
                {item.rotulo_horario && (
                  <div className="text-[11px] leading-tight text-muted-foreground">
                    {item.rotulo_horario}
                  </div>
                )}
                {r && r.status !== "nao_feito" && r.realizado_em && (
                  <button
                    type="button"
                    title="Corrigir a hora"
                    onClick={() => setItemStatus(item)}
                    className={cn(
                      "mt-0.5 text-left text-[11px] font-medium leading-tight underline-offset-2 hover:underline",
                      (atrasoMinutos(item.horario, r.realizado_em) ?? 0) > 30
                        ? "text-amber-600"
                        : "text-foreground",
                    )}
                  >
                    feito {fmtRealizado(r.realizado_em)}
                  </button>
                )}
              </div>
              <button
                type="button"
                className="min-w-0 flex-1 text-left"
                onClick={() => (editando ? setItemEdicao(item) : setItemStatus(item))}
              >
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  {item.categoria && (
                    <span
                      className={cn("rounded-full px-2 py-0.5 text-[10px] font-medium", cor.chip)}
                    >
                      {item.categoria}
                    </span>
                  )}
                  <span
                    className={cn(
                      "font-semibold",
                      r?.status === "feito" && "text-muted-foreground line-through",
                    )}
                  >
                    {item.titulo}
                  </span>
                </div>
                {item.descricao && (
                  <p className="mt-1 whitespace-pre-line text-xs text-muted-foreground">
                    {item.descricao}
                  </p>
                )}
                {editando && item.dias_semana?.length ? (
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    Só {item.dias_semana.map((d) => DIAS_SEMANA_CURTO[d]).join(", ")}
                  </p>
                ) : null}
                {r && r.status !== "feito" && (r.o_que_houve || r.motivo) && (
                  <div
                    className={cn(
                      "mt-2 space-y-0.5 border-l-2 pl-2 text-xs",
                      r.status === "diferente" ? "border-amber-500" : "border-rose-600",
                    )}
                  >
                    {r.o_que_houve && (
                      <p>
                        <span className="text-muted-foreground">O que houve:</span> {r.o_que_houve}
                      </p>
                    )}
                    {r.motivo && (
                      <p>
                        <span className="text-muted-foreground">Por quê:</span> {r.motivo}
                      </p>
                    )}
                  </div>
                )}
                {r?.status === "feito" && r.o_que_houve && (
                  <p className="mt-1 text-xs">{r.o_que_houve}</p>
                )}
                {r && r.origem !== "manual" && (
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    marcado{" "}
                    {r.origem === "diario"
                      ? "pelo Diário"
                      : r.origem === "pulseira"
                        ? "pela pulseira"
                        : "pelo Claude"}
                  </p>
                )}
                {editando && item.skills?.length > 0 && (
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    ✨ Skill:{" "}
                    {item.skills
                      .map((v) => SKILLS_ROTINA.find((s) => s.valor === v)?.label ?? v)
                      .join(", ")}
                  </p>
                )}
                {editando && item.sono_limite && (
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    🌙 Marcado pela pulseira (até {fmtHorario(item.sono_limite)})
                  </p>
                )}
                {editando && item.acordar_limite && (
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    ☀️ Marcado pela pulseira ao acordar (até {fmtHorario(item.acordar_limite)})
                  </p>
                )}
              </button>
              {editando ? (
                <button
                  type="button"
                  aria-label="Editar item"
                  className="flex size-9 shrink-0 items-center justify-center rounded-full border border-border text-muted-foreground"
                  onClick={() => setItemEdicao(item)}
                >
                  <IconPencil className="size-4" />
                </button>
              ) : (
                <button
                  type="button"
                  aria-label={r ? STATUS_LABEL[r.status as StatusRotina] : "Marcar como cumprido"}
                  title={r ? STATUS_LABEL[r.status as StatusRotina] : "Marcar como cumprido"}
                  className={cn(
                    "flex size-9 shrink-0 items-center justify-center rounded-full border-2 transition-colors",
                    est ? est.botao : "border-border text-transparent hover:text-muted-foreground",
                  )}
                  onClick={() => toqueRapido(item)}
                >
                  <Icone className="size-5" stroke={2.5} />
                </button>
              )}
            </div>
          );
        })}
      </div>

      {editando && (
        <Button variant="outline" className="mt-3 w-full" onClick={() => setItemEdicao("novo")}>
          <IconPlus className="size-4" /> Adicionar item
        </Button>
      )}

      {!editando && itens.length > 0 && (
        <p className="mt-3 text-xs text-muted-foreground">
          Toque no círculo pra marcar como cumprido. Toque no item pra registrar que fez diferente
          do planejado ou que não fez — e o porquê. O Diário também marca sozinho quando o texto
          fala do item.
        </p>
      )}

      {!editando && desviosSemana.length > 0 && (
        <div className="mt-6">
          <h3 className="mb-2 text-sm font-semibold">Fora do plano nesta semana</h3>
          <div className="space-y-2">
            {desviosSemana.map(({ r, item }) => (
              <div key={r.id} className="rounded-xl border border-border bg-card p-3 text-xs">
                <div className="flex items-center gap-2">
                  <span
                    className={cn(
                      "size-2 rounded-full",
                      r.status === "diferente" ? "bg-amber-500" : "bg-rose-600",
                    )}
                  />
                  <span className="font-medium">
                    {DIAS_SEMANA_CURTO[diaDaSemana(r.data)]} {fmtData(r.data).slice(0, 5)} ·{" "}
                    {item?.titulo ?? "Item removido"}
                  </span>
                  <span className="ml-auto text-muted-foreground">
                    {STATUS_LABEL[r.status as StatusRotina]}
                  </span>
                </div>
                {r.o_que_houve && <p className="mt-1">O que houve: {r.o_que_houve}</p>}
                {r.motivo && <p className="mt-0.5">Por quê: {r.motivo}</p>}
              </div>
            ))}
          </div>
        </div>
      )}

      {itemStatus && (
        <DialogStatus
          item={itemStatus}
          data={dataSel}
          registro={registroDe(itemStatus.id, dataSel)}
          onFechar={() => setItemStatus(null)}
        />
      )}
      {perguntaHora && (
        <DialogHora item={perguntaHora} data={dataSel} onFechar={() => setPerguntaHora(null)} />
      )}
      {itemEdicao && (
        <DialogItem
          item={itemEdicao === "novo" ? null : itemEdicao}
          proximaOrdem={itens.length}
          onFechar={() => setItemEdicao(null)}
        />
      )}
    </div>
  );
}

function SemanaNav({
  inicio,
  dataSel,
  onSelecionar,
  progresso,
}: {
  inicio: string;
  dataSel: string;
  onSelecionar: (d: string) => void;
  progresso: (d: string) => { feitos: number; total: number; cor: string };
}) {
  const dias = Array.from({ length: 7 }, (_, i) => addDias(inicio, i));
  const hj = hoje();
  return (
    <div className="mb-3 flex items-center gap-1">
      <button
        type="button"
        aria-label="Semana anterior"
        className="p-1 text-muted-foreground"
        onClick={() => onSelecionar(addDias(dataSel, -7))}
      >
        <IconChevronLeft className="size-5" />
      </button>
      <div className="grid flex-1 grid-cols-7 gap-1">
        {dias.map((d) => {
          const { feitos, total, cor } = progresso(d);
          const futuro = d > hj;
          return (
            <button
              key={d}
              type="button"
              onClick={() => onSelecionar(d)}
              className={cn(
                "flex flex-col items-center rounded-lg border py-1.5 text-[11px]",
                d === dataSel
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-card",
                d === hj && d !== dataSel && "border-primary",
              )}
            >
              <span className="opacity-70">{DIAS_SEMANA_CURTO[diaDaSemana(d)]}</span>
              <span className="text-sm font-semibold">{Number(d.slice(8))}</span>
              <span
                className={cn(
                  "tabular-nums",
                  futuro && "opacity-0",
                  d !== dataSel && total > 0 && `font-semibold ${cor}`,
                )}
              >
                {feitos}/{total}
              </span>
            </button>
          );
        })}
      </div>
      <button
        type="button"
        aria-label="Próxima semana"
        className="p-1 text-muted-foreground"
        onClick={() => onSelecionar(addDias(dataSel, 7))}
      >
        <IconChevronRight className="size-5" />
      </button>
    </div>
  );
}

function DialogStatus({
  item,
  data,
  registro,
  onFechar,
}: {
  item: ItemRotina;
  data: string;
  registro: RegistroRotina | undefined;
  onFechar: () => void;
}) {
  const marcar = useMarcarRotina();
  const desmarcar = useDesmarcarRotina();
  const [status, setStatus] = useState<StatusRotina | null>(
    (registro?.status as StatusRotina) ?? null,
  );
  const [motivo, setMotivo] = useState(registro?.motivo ?? "");
  const [feitoAs, setFeitoAs] = useState(
    registro?.realizado_em?.slice(0, 5) ?? (data === hoje() ? horaAgora() : ""),
  );

  function salvar() {
    if (!status) return;
    marcar.mutate(
      {
        itemId: item.id,
        data,
        status,
        oQueHouve: registro?.o_que_houve ?? null,
        motivo: motivo.trim() || null,
        realizadoEm: feitoAs || null,
      },
      { onSuccess: onFechar, onError: (e: Error) => toast.error(e.message) },
    );
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{item.titulo}</DialogTitle>
          <p className="text-xs text-muted-foreground">
            {item.horario ? `${fmtHorario(item.horario)} · ` : ""}
            {data === hoje() ? "hoje" : fmtData(data)}
          </p>
        </DialogHeader>
        <div className="grid gap-2">
          {(Object.keys(STATUS_LABEL) as StatusRotina[]).map((s) => {
            const Icone = STATUS_ESTILO[s].icone;
            return (
              <button
                key={s}
                type="button"
                onClick={() => setStatus(s)}
                className={cn(
                  "flex items-center gap-3 rounded-lg border p-3 text-left text-sm",
                  status === s ? "border-primary ring-1 ring-primary" : "border-border",
                )}
              >
                <span
                  className={cn(
                    "flex size-7 items-center justify-center rounded-full",
                    STATUS_ESTILO[s].botao,
                  )}
                >
                  <Icone className="size-4" stroke={2.5} />
                </span>
                {STATUS_LABEL[s]}
              </button>
            );
          })}
        </div>
        {(status === "feito" || status === "diferente") && (
          <div className="flex items-center gap-2">
            <Label htmlFor="rot-feito-as">Feito às</Label>
            <Input
              id="rot-feito-as"
              type="time"
              className="w-28"
              value={feitoAs}
              onChange={(e) => setFeitoAs(e.target.value)}
            />
            {feitoAs && (
              <button
                type="button"
                className="text-xs text-muted-foreground underline"
                onClick={() => setFeitoAs("")}
              >
                sem horário
              </button>
            )}
          </div>
        )}
        {status && status !== "feito" && (
          <div className="space-y-1">
            <Label htmlFor="rot-motivo">Por quê?</Label>
            <Textarea
              id="rot-motivo"
              rows={3}
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
              placeholder={
                status === "diferente"
                  ? "Ex.: fiz só 15 min, acordei tarde"
                  : "Ex.: dormi tarde ontem e perdi a hora"
              }
            />
          </div>
        )}
        <div className="flex gap-2">
          {registro && (
            <Button
              variant="ghost"
              disabled={desmarcar.isPending}
              onClick={() =>
                desmarcar.mutate(
                  { itemId: item.id, data },
                  { onSuccess: onFechar, onError: (e: Error) => toast.error(e.message) },
                )
              }
            >
              Limpar marcação
            </Button>
          )}
          <Button className="ml-auto" disabled={!status || marcar.isPending} onClick={salvar}>
            Salvar
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function DialogItem({
  item,
  proximaOrdem,
  onFechar,
}: {
  item: ItemRotina | null;
  proximaOrdem: number;
  onFechar: () => void;
}) {
  const salvarItem = useSalvarItemRotina();
  const arquivar = useArquivarItemRotina();
  const [horario, setHorario] = useState(item?.horario?.slice(0, 5) ?? "");
  const [rotulo, setRotulo] = useState(item?.rotulo_horario ?? "");
  const [titulo, setTitulo] = useState(item?.titulo ?? "");
  const [categoria, setCategoria] = useState(item?.categoria ?? "");
  const [cor, setCor] = useState<string>(item?.cor ?? "cinza");
  const [descricao, setDescricao] = useState(item?.descricao ?? "");
  const [dias, setDias] = useState<number[]>(item?.dias_semana ?? []);
  const [palavras, setPalavras] = useState((item?.palavras_chave ?? []).join(", "));
  const [destaque, setDestaque] = useState(item?.destaque ?? false);
  const [pratoId, setPratoId] = useState<string | null>(item?.prato_id ?? null);
  const [pelaPulseira, setPelaPulseira] = useState(!!item?.sono_limite);
  const [skills, setSkills] = useState<string[]>(item?.skills ?? []);
  const [sonoLimite, setSonoLimite] = useState(item?.sono_limite?.slice(0, 5) ?? "22:30");
  const [pelaPulseiraAcordar, setPelaPulseiraAcordar] = useState(!!item?.acordar_limite);
  const [acordarLimite, setAcordarLimite] = useState(item?.acordar_limite?.slice(0, 5) ?? "04:45");

  function salvar() {
    if (!titulo.trim()) return;
    salvarItem.mutate(
      {
        id: item?.id ?? null,
        input: {
          horario: horario || null,
          rotulo_horario: rotulo.trim() || null,
          titulo: titulo.trim(),
          categoria: categoria.trim() || null,
          cor,
          descricao: descricao.trim() || null,
          dias_semana: dias.length && dias.length < 7 ? [...dias].sort() : null,
          palavras_chave: palavras
            .split(",")
            .map((p) => p.trim())
            .filter(Boolean),
          destaque,
          prato_id: pratoId,
          sono_limite: pelaPulseira && sonoLimite ? sonoLimite : null,
          acordar_limite: pelaPulseiraAcordar && acordarLimite ? acordarLimite : null,
          skills,
          ...(item ? {} : { ordem: proximaOrdem }),
        },
      },
      { onSuccess: onFechar, onError: (e: Error) => toast.error(e.message) },
    );
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="max-h-[90dvh] max-w-md overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{item ? "Editar item" : "Novo item da rotina"}</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <div className="grid grid-cols-[7rem_1fr] gap-2">
            <div className="space-y-1">
              <Label htmlFor="it-hora">Horário</Label>
              <Input
                id="it-hora"
                type="time"
                value={horario}
                onChange={(e) => setHorario(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="it-rotulo">Legenda do horário</Label>
              <Input
                id="it-rotulo"
                value={rotulo}
                onChange={(e) => setRotulo(e.target.value)}
                placeholder="ex.: ida ao trabalho"
              />
            </div>
          </div>
          <div className="space-y-1">
            <Label htmlFor="it-titulo">Compromisso</Label>
            <Input id="it-titulo" value={titulo} onChange={(e) => setTitulo(e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="it-cat">Etiqueta</Label>
            <Input
              id="it-cat"
              value={categoria}
              onChange={(e) => setCategoria(e.target.value)}
              placeholder="ex.: Corpo, Inglês, Reflexão"
            />
            <div className="flex flex-wrap gap-1.5 pt-1">
              {(Object.keys(CORES_ROTINA) as CorRotina[]).map((c) => (
                <button
                  key={c}
                  type="button"
                  aria-label={CORES_ROTINA[c].nome}
                  title={CORES_ROTINA[c].nome}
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
          <div className="space-y-1">
            <Label htmlFor="it-desc">Descrição</Label>
            <Textarea
              id="it-desc"
              rows={3}
              value={descricao}
              onChange={(e) => setDescricao(e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label>Dias da semana</Label>
            <div className="flex gap-1">
              {DIAS_SEMANA_CURTO.map((nome, d) => (
                <button
                  key={nome}
                  type="button"
                  onClick={() =>
                    setDias((atual) =>
                      atual.includes(d) ? atual.filter((x) => x !== d) : [...atual, d],
                    )
                  }
                  className={cn(
                    "flex-1 rounded-md border py-1 text-xs",
                    dias.includes(d)
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border",
                  )}
                >
                  {nome}
                </button>
              ))}
            </div>
            <p className="text-[11px] text-muted-foreground">Nenhum marcado = todo dia.</p>
          </div>
          <div className="space-y-1">
            <Label htmlFor="it-palavras">Palavras que o Diário reconhece</Label>
            <Input
              id="it-palavras"
              value={palavras}
              onChange={(e) => setPalavras(e.target.value)}
              placeholder="ex.: inglês, speaking"
            />
            <p className="text-[11px] text-muted-foreground">
              Separe por vírgula. Se o Diário disser que você fez (“fiz o inglês”), o item é marcado
              como cumprido. Frases com “não”, “amanhã”, “vou”… não contam.
            </p>
          </div>
          <SeletorPrato valor={pratoId} onChange={setPratoId} />
          <div className="space-y-1">
            <Label>Marcado quando usar a skill</Label>
            <div className="flex flex-wrap gap-1.5">
              {SKILLS_ROTINA.map((s) => (
                <button
                  key={s.valor}
                  type="button"
                  onClick={() =>
                    setSkills((atual) =>
                      atual.includes(s.valor)
                        ? atual.filter((x) => x !== s.valor)
                        : [...atual, s.valor],
                    )
                  }
                  className={cn(
                    "rounded-full border px-2.5 py-1 text-xs",
                    skills.includes(s.valor)
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border",
                  )}
                >
                  {s.label}
                </button>
              ))}
            </div>
            <p className="text-[11px] text-muted-foreground">
              Ao chamar a skill no Claude, o item de hoje vira “Cumpri” — só se estiver vazio.
            </p>
          </div>
          <div className="space-y-1 rounded-lg border border-border p-2">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="it-pulseira">Marcar pelo sono da pulseira</Label>
              <Switch id="it-pulseira" checked={pelaPulseira} onCheckedChange={setPelaPulseira} />
            </div>
            {pelaPulseira && (
              <div className="flex items-center gap-2 text-sm">
                <span className="text-muted-foreground">até</span>
                <Input
                  type="time"
                  className="w-28"
                  value={sonoLimite}
                  onChange={(e) => setSonoLimite(e.target.value)}
                />
              </div>
            )}
            <p className="text-[11px] text-muted-foreground">
              Ao sincronizar o Google Health, dias sem marcação viram “Cumpri” se pegou no sono até
              esse horário, ou “Não cumpri” se foi depois (no sábado e no domingo não marca). Só um item pode ficar ligado: ligar aqui
              desliga o outro.
            </p>
          </div>
          <div className="space-y-1 rounded-lg border border-border p-2">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="it-pulseira-acordar">Marcar pelo despertar da pulseira</Label>
              <Switch
                id="it-pulseira-acordar"
                checked={pelaPulseiraAcordar}
                onCheckedChange={setPelaPulseiraAcordar}
              />
            </div>
            {pelaPulseiraAcordar && (
              <div className="flex items-center gap-2 text-sm">
                <span className="text-muted-foreground">até</span>
                <Input
                  type="time"
                  className="w-28"
                  value={acordarLimite}
                  onChange={(e) => setAcordarLimite(e.target.value)}
                />
              </div>
            )}
            <p className="text-[11px] text-muted-foreground">
              Ao sincronizar o Google Health, dias sem marcação viram “Cumpri” se acordou até esse
              horário, ou “Não cumpri” se foi depois. Só um item pode ficar ligado: ligar aqui
              desliga o outro.
            </p>
          </div>
          <div className="flex items-center justify-between">
            <Label htmlFor="it-destaque">Destacar o card</Label>
            <Switch id="it-destaque" checked={destaque} onCheckedChange={setDestaque} />
          </div>
        </div>
        <div className="flex gap-2">
          {item && (
            <Button
              variant="ghost"
              className="text-destructive"
              disabled={arquivar.isPending}
              onClick={() =>
                arquivar.mutate(item.id, {
                  onSuccess: () => {
                    toast.success("Item removido da rotina");
                    onFechar();
                  },
                  onError: (e: Error) => toast.error(e.message),
                })
              }
            >
              <IconArchive className="size-4" /> Remover
            </Button>
          )}
          <Button
            className="ml-auto"
            disabled={!titulo.trim() || salvarItem.isPending}
            onClick={salvar}
          >
            Salvar
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Marcar "Cumpri" num dia que não é hoje: pergunta a hora (pode pular). */
function DialogHora({
  item,
  data,
  onFechar,
}: {
  item: ItemRotina;
  data: string;
  onFechar: () => void;
}) {
  const marcar = useMarcarRotina();
  const [hora, setHora] = useState(item.horario?.slice(0, 5) ?? "");

  function salvar(realizadoEm: string | null) {
    marcar.mutate(
      { itemId: item.id, data, status: "feito", realizadoEm },
      { onSuccess: onFechar, onError: (e: Error) => toast.error(e.message) },
    );
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="max-w-xs">
        <DialogHeader>
          <DialogTitle>Que horas?</DialogTitle>
          <p className="text-xs text-muted-foreground">
            {item.titulo} · {fmtData(data)}
          </p>
        </DialogHeader>
        <Input type="time" value={hora} onChange={(e) => setHora(e.target.value)} />
        <div className="flex gap-2">
          <Button variant="ghost" disabled={marcar.isPending} onClick={() => salvar(null)}>
            Pular
          </Button>
          <Button
            className="ml-auto"
            disabled={marcar.isPending || !hora}
            onClick={() => salvar(hora)}
          >
            Salvar
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
