import {
  IconChevronLeft,
  IconChevronRight,
  IconFootsteps,
  IconHeartbeat,
  IconMoon,
  IconRefresh,
} from "@tabler/icons-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import type { AppIcon } from "@/components/app-icon";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { addDias, fmtData, hoje } from "@/lib/data";
import {
  useDadosGoogleHealth,
  useSincronizarGoogleHealth,
  useStatusGoogleHealth,
} from "@/features/google-health/hooks";
import { faixaSono, montarUrlAutorizacaoGoogleHealth } from "@/features/google-health/service";
import { Anel } from "@/components/home/anel";
import { GoogleHealthHistorico, type MetricaSaude } from "@/components/google-health-historico";

function fmtMinutos(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h}h${String(m).padStart(2, "0")}` : `${h}h`;
}

const TOM_ANEL = {
  teal: { cor: "#EA580C" },
  rose: { cor: "#E11D48" },
  violet: { cor: "#7C3AED" },
} as const;

function TileMetrica({
  valor,
  rotulo,
  tom,
  onClick,
  comparacao,
  detalhe,
  preenchimento,
}: {
  icon?: AppIcon;
  valor: string;
  rotulo: string;
  detalhe?: string | null;
  tom: keyof typeof TOM_ANEL;
  onClick: () => void;
  comparacao: Comparacao | null;
  /** 0–1: quanto do anel fica preenchido (comparação com a média). */
  preenchimento: number;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title="Ver evolução"
      className="flex flex-col items-center gap-1.5 rounded-2xl px-1 py-2 text-center transition hover:bg-muted"
    >
      <Anel
        valor={preenchimento}
        cor={TOM_ANEL[tom].cor}
        rotulo={`${rotulo}: ${valor}${comparacao ? `, ${comparacao.texto}` : ""}`}
      >
        <span className="text-[13px] font-bold text-foreground">{valor}</span>
      </Anel>
      <span className="text-[13px] font-semibold leading-tight text-foreground">{rotulo}</span>
      {detalhe && (
        <span className="text-[11px] leading-tight text-muted-foreground">{detalhe}</span>
      )}
      {comparacao && (
        <span
          className={cn(
            "text-[12px] font-medium leading-tight",
            comparacao.bom === null
              ? "text-muted-foreground"
              : comparacao.bom
                ? "text-green-700 dark:text-green-400"
                : "text-red-700 dark:text-red-400",
          )}
        >
          {comparacao.texto}
        </span>
      )}
    </button>
  );
}

/** Preenchimento do anel: valor ÷ média (ou média ÷ valor quando menos é melhor). */
function preencher(comparacao: Comparacao | null, valor: number, maiorEhMelhor: boolean): number {
  if (!comparacao || !valor) return 1;
  const r = maiorEhMelhor ? valor / comparacao.mediaNum : comparacao.mediaNum / valor;
  return Math.max(0, Math.min(1, r));
}

type Comparacao = { media: string; mediaNum: number; texto: string; bom: boolean | null };

/**
 * Compara o valor do dia com a média dos 30 dias anteriores (o próprio dia
 * fica fora da média). `maiorEhMelhor` define a cor: passos e sono, quanto
 * mais melhor; frequência de repouso, quanto menos melhor.
 */
function comparar(
  dados: { data: string; valor: number | null }[],
  dia: string,
  valorDia: number,
  maiorEhMelhor: boolean,
  fmt: (v: number) => string,
  diaEmAndamento = false,
): Comparacao | null {
  const inicio = addDias(dia, -30);
  const valores = dados
    .filter((d) => d.data < dia && d.data >= inicio && d.valor != null)
    .map((d) => d.valor as number);
  if (valores.length < 3) return null;
  const media = valores.reduce((a, b) => a + b, 0) / valores.length;
  // Dia ainda em andamento (passos de hoje): mostra o progresso, sem julgar.
  if (diaEmAndamento) {
    return {
      media: fmt(media),
      mediaNum: media,
      texto: `${Math.round((valorDia / media) * 100)}% da média`,
      bom: null,
    };
  }
  const pct = ((valorDia - media) / media) * 100;
  if (Math.abs(pct) < 3)
    return { media: fmt(media), mediaNum: media, texto: "na média", bom: null };
  const acima = pct > 0;
  return {
    media: fmt(media),
    mediaNum: media,
    texto: `${acima ? "▲" : "▼"} ${Math.abs(pct).toFixed(0)}% ${acima ? "acima" : "abaixo"}`,
    bom: acima === maiorEhMelhor,
  };
}

const DIAS_SEMANA = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];

/** "Hoje", "Ontem", "Anteontem" ou o dia da semana — sempre com a data. */
function rotuloDia(iso: string): string {
  const [a, m, d] = iso.split("-").map(Number);
  const relativo =
    iso === hoje()
      ? "Hoje"
      : iso === addDias(hoje(), -1)
        ? "Ontem"
        : iso === addDias(hoje(), -2)
          ? "Anteontem"
          : DIAS_SEMANA[new Date(a, m - 1, d).getDay()];
  return `${relativo.charAt(0).toUpperCase()}${relativo.slice(1)} · ${fmtData(iso)}`;
}

/** Card de status/conexão do Google Health — usado na Home (topo). */
export function GoogleHealthCard() {
  const { data: status, isLoading } = useStatusGoogleHealth();
  // 90 dias: mesmo cache do gráfico de evolução, e cobre a média de 30 dias.
  const { data: dados = [] } = useDadosGoogleHealth(90);
  const sincronizar = useSincronizarGoogleHealth();
  const [historico, setHistorico] = useState<MetricaSaude | null>(null);
  // `dados` vem do mais recente pro mais antigo: 0 = último dia sincronizado
  // (hoje, normalmente); avançar o índice = voltar no tempo.
  const [indice, setIndice] = useState(0);
  const indiceValido = Math.min(indice, Math.max(dados.length - 1, 0));
  const hojeDados = dados[indiceValido];
  const podeVoltar = indiceValido < dados.length - 1;
  const podeAvancar = indiceValido > 0;
  const toqueInicioX = useRef<number | null>(null);

  function conectar() {
    try {
      window.location.href = montarUrlAutorizacaoGoogleHealth();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível iniciar a conexão.");
    }
  }

  if (isLoading) return null;

  return (
    <Card className="mb-4 rounded-3xl">
      <CardContent className="pt-5">
        <div className="mb-2 flex items-center gap-2">
          <h2 className="text-base font-bold text-foreground">Saúde</h2>
          {status?.conectado && status.ultima_sincronizacao && (
            <span className="text-xs text-muted-foreground">
              Google Health ·{" "}
              {new Date(status.ultima_sincronizacao).toLocaleString("pt-BR", {
                day: "2-digit",
                month: "2-digit",
                hour: "2-digit",
                minute: "2-digit",
              })}
            </span>
          )}
          <div className="ml-auto flex items-center gap-2">
            {status?.conectado ? (
              <Button
                variant="outline"
                size="icon"
                className="size-11 rounded-full"
                aria-label={sincronizar.isPending ? "Sincronizando" : "Sincronizar agora"}
                title="Sincronizar agora"
                onClick={() =>
                  sincronizar.mutate(undefined, {
                    onSuccess: ({ pulseira, erroPulseira }) => {
                      if (erroPulseira) toast.error(`Rotina pela pulseira: ${erroPulseira}`);
                      else
                        for (const p of pulseira.filter((p) => p.marcados))
                          toast.success(
                            `${p.titulo}: ${p.marcados} ${
                              p.marcados === 1 ? "dia marcado" : "dias marcados"
                            } pela pulseira`,
                          );
                    },
                    onError: (e: Error) => toast.error(e.message),
                  })
                }
                disabled={sincronizar.isPending}
              >
                <IconRefresh className={cn("size-4", sincronizar.isPending && "animate-spin")} />
              </Button>
            ) : (
              <Button variant="outline" size="sm" onClick={conectar}>
                {status ? "Reconectar" : "Conectar Google Health"}
              </Button>
            )}
          </div>
        </div>

        {status?.conectado === false && status.ultima_sincronizacao && (
          <p className="mb-2 text-xs text-muted-foreground">
            Sua conexão expirou — reconecte pra continuar sincronizando.
          </p>
        )}

        {status?.conectado && hojeDados && (
          <div>
            <div className="mb-2 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setIndice(indiceValido + 1)}
                disabled={!podeVoltar}
                aria-label="Dia anterior"
                className="rounded-md p-1 text-muted-foreground transition hover:bg-muted hover:text-foreground disabled:opacity-25"
              >
                <IconChevronLeft className="size-4" />
              </button>
              <button
                type="button"
                onClick={() => setIndice(0)}
                disabled={!podeAvancar}
                title={podeAvancar ? "Voltar pro dia mais recente" : undefined}
                className="text-xs font-semibold text-foreground disabled:cursor-default"
              >
                {rotuloDia(hojeDados.data)}
              </button>
              <button
                type="button"
                onClick={() => setIndice(indiceValido - 1)}
                disabled={!podeAvancar}
                aria-label="Dia seguinte"
                className="rounded-md p-1 text-muted-foreground transition hover:bg-muted hover:text-foreground disabled:opacity-25"
              >
                <IconChevronRight className="size-4" />
              </button>
            </div>
            <div
              className="grid grid-cols-3 gap-2"
              // Deslizar o dedo pros lados também troca o dia.
              onTouchStart={(e) => (toqueInicioX.current = e.touches[0].clientX)}
              onTouchEnd={(e) => {
                if (toqueInicioX.current == null) return;
                const dx = e.changedTouches[0].clientX - toqueInicioX.current;
                toqueInicioX.current = null;
                if (dx > 50 && podeVoltar) setIndice(indiceValido + 1);
                else if (dx < -50 && podeAvancar) setIndice(indiceValido - 1);
              }}
            >
              {hojeDados.passos != null && (
                <TileMetrica
                  icon={IconFootsteps}
                  valor={hojeDados.passos.toLocaleString("pt-BR")}
                  rotulo="Passos"
                  tom="teal"
                  preenchimento={preencher(
                    comparar(
                      dados.map((d) => ({ data: d.data, valor: d.passos })),
                      hojeDados.data,
                      hojeDados.passos,
                      true,
                      (v) => String(v),
                    ),
                    hojeDados.passos,
                    true,
                  )}
                  onClick={() => setHistorico("passos")}
                  comparacao={comparar(
                    dados.map((d) => ({ data: d.data, valor: d.passos })),
                    hojeDados.data,
                    hojeDados.passos,
                    true,
                    (v) => Math.round(v).toLocaleString("pt-BR"),
                    hojeDados.data === hoje(),
                  )}
                />
              )}
              {hojeDados.frequencia_repouso != null && (
                <TileMetrica
                  icon={IconHeartbeat}
                  valor={String(hojeDados.frequencia_repouso)}
                  rotulo="Repouso"
                  detalhe="bpm"
                  tom="rose"
                  preenchimento={preencher(
                    comparar(
                      dados.map((d) => ({ data: d.data, valor: d.frequencia_repouso })),
                      hojeDados.data,
                      hojeDados.frequencia_repouso,
                      false,
                      (v) => String(v),
                    ),
                    hojeDados.frequencia_repouso,
                    false,
                  )}
                  onClick={() => setHistorico("frequencia_repouso")}
                  comparacao={comparar(
                    dados.map((d) => ({ data: d.data, valor: d.frequencia_repouso })),
                    hojeDados.data,
                    hojeDados.frequencia_repouso,
                    false,
                    (v) => `${v.toFixed(0)} bpm`,
                  )}
                />
              )}
              {hojeDados.sono_minutos != null && (
                <TileMetrica
                  icon={IconMoon}
                  valor={fmtMinutos(hojeDados.sono_minutos)}
                  rotulo="Sono"
                  detalhe={(() => {
                    const faixa = faixaSono(hojeDados.sono_inicio, hojeDados.sono_fim);
                    return faixa ?? null;
                  })()}
                  tom="violet"
                  preenchimento={preencher(
                    comparar(
                      dados.map((d) => ({ data: d.data, valor: d.sono_minutos })),
                      hojeDados.data,
                      hojeDados.sono_minutos,
                      true,
                      (v) => String(v),
                    ),
                    hojeDados.sono_minutos,
                    true,
                  )}
                  onClick={() => setHistorico("sono_minutos")}
                  comparacao={comparar(
                    dados.map((d) => ({ data: d.data, valor: d.sono_minutos })),
                    hojeDados.data,
                    hojeDados.sono_minutos,
                    true,
                    (v) => fmtMinutos(Math.round(v)),
                  )}
                />
              )}
            </div>
            <p className="mt-1 text-center text-[11px] text-muted-foreground">
              Deslize pra ver outros dias · toque num anel pra ver a evolução
            </p>
          </div>
        )}
        {historico && (
          <GoogleHealthHistorico metrica={historico} onFechar={() => setHistorico(null)} />
        )}
      </CardContent>
    </Card>
  );
}
