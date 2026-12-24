// Edge Function: servidor MCP (Model Context Protocol) do Gestão Pessoal — o
// "conector personalizado" que o Claude usa pra consultar e mexer na Agenda,
// Diário, Kanban, Prioridades, Linha do Tempo, Vocabulário, Livros, Hidratação e
// Rotina do Dia, Pratos da Vida e Saúde (passos, batimento e sono) — e
// panoramas do dia/semana que cruzam todos eles — por
// conversa (inclusive ditada no celular).
//
// Login: o Supabase Auth funciona como servidor OAuth 2.1 (o Claude se
// registra sozinho e o usuário autoriza uma vez em /oauth/consent no app).
// Cada pedido chega com o token do usuário; todas as consultas usam esse token,
// então valem as mesmas regras (RLS) do app — o Claude só enxerga o que é seu.
//
// Transporte: "Streamable HTTP" sem sessão — cada POST é uma mensagem JSON-RPC
// respondida em JSON. Publicada com --no-verify-jwt: a própria função valida
// o token, porque a descoberta do OAuth chega sem token.
//
// De propósito NÃO há ferramenta de apagar nada.
import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;
const RESOURCE = `${SUPABASE_URL}/functions/v1/mcp`;
const METADATA_URL = `${RESOURCE}/.well-known/oauth-protected-resource`;
const FUSO = "America/Sao_Paulo";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, content-type, accept, mcp-protocol-version, mcp-session-id",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Expose-Headers": "www-authenticate",
};

function json(body: unknown, status = 200, extra: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json", ...extra },
  });
}

function naoAutorizado(descricao?: string) {
  const erro = descricao ? `, error="invalid_token", error_description="${descricao}"` : "";
  return json({ error: "unauthorized" }, 401, {
    "WWW-Authenticate": `Bearer resource_metadata="${METADATA_URL}"${erro}`,
  });
}

// ---------------------------------------------------------------- datas

function hoje(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: FUSO }).format(new Date());
}

const DIAS = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];

function diaDaSemana(iso: string): string {
  const [a, m, d] = iso.split("-").map(Number);
  return DIAS[new Date(Date.UTC(a, m - 1, d)).getUTCDay()];
}

function addDias(iso: string, n: number): string {
  const [a, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(a, m - 1, d + n)).toISOString().slice(0, 10);
}

function addMeses(iso: string, n: number): string {
  const [a, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(a, m - 1 + n, d)).toISOString().slice(0, 10);
}

function diasEntre(de: string, ate: string): number {
  return Math.round((Date.parse(ate) - Date.parse(de)) / 86400000);
}

const RE_DATA = /^\d{4}-\d{2}-\d{2}$/;
const RE_HORA = /^([01]\d|2[0-3]):[0-5]\d$/;

function data(v: unknown, campo: string): string {
  if (typeof v !== "string" || !RE_DATA.test(v) || Number.isNaN(Date.parse(v)))
    throw new Erro(`"${campo}" precisa ser uma data AAAA-MM-DD.`);
  return v;
}

function hora(v: unknown, campo: string): string {
  if (typeof v !== "string" || !RE_HORA.test(v))
    throw new Erro(`"${campo}" precisa ser um horário HH:MM (24h).`);
  return v;
}

function texto(v: unknown, campo: string, obrigatorio = false): string | null {
  if (v == null || v === "") {
    if (obrigatorio) throw new Erro(`"${campo}" é obrigatório.`);
    return null;
  }
  if (typeof v !== "string") throw new Erro(`"${campo}" precisa ser texto.`);
  return v.trim() || null;
}

function umDe<T extends string>(v: unknown, campo: string, opcoes: readonly T[]): T {
  if (typeof v !== "string" || !opcoes.includes(v as T))
    throw new Erro(`"${campo}" precisa ser um destes: ${opcoes.join(", ")}.`);
  return v as T;
}

function escala(v: unknown, campo: string): number | null {
  if (v == null) return null;
  if (typeof v !== "number" || !Number.isInteger(v) || v < 1 || v > 5)
    throw new Erro(`"${campo}" precisa ser um número inteiro de 1 a 5.`);
  return v;
}

/** Erro "de uso" — volta pro Claude como resultado com isError, pra ele corrigir. */
class Erro extends Error {}

// ---------------------------------------------------------------- agenda

const RECORRENCIAS = ["nenhuma", "diaria", "semanal", "mensal", "bimestral", "anual"] as const;
const ESCOPOS = ["pessoal", "profissional"] as const;
const CORES = [
  "tomato",
  "flamingo",
  "tangerine",
  "banana",
  "sage",
  "basil",
  "peacock",
  "blueberry",
  "lavender",
  "grape",
  "graphite",
] as const;

type Evento = {
  id: string;
  titulo: string;
  descricao: string | null;
  local: string | null;
  dia_inteiro: boolean;
  data: string;
  data_fim: string | null;
  hora_inicio: string | null;
  hora_fim: string | null;
  cor: string;
  recorrencia: string;
  recorrencia_fim: string | null;
  /** Datas em que a série não aparece (alteradas/excluídas só naquele dia). */
  excecoes: string[] | null;
  aniversario: boolean;
  destaque: boolean;
  radar: boolean;
  escopo: string;
  compromisso_ht_id: string | null;
};

/** Mesma regra de src/features/agenda/service.ts (expandirOcorrencias). */
function expandir(eventos: Evento[], de: string, ate: string) {
  const saida: { evento: Evento; data: string }[] = [];
  for (const evento of eventos) {
    if (evento.recorrencia === "nenhuma") {
      const fim = (evento.data_fim ?? evento.data) < ate ? (evento.data_fim ?? evento.data) : ate;
      let cursor = evento.data > de ? evento.data : de;
      while (cursor <= fim) {
        saida.push({ evento, data: cursor });
        cursor = addDias(cursor, 1);
      }
      continue;
    }
    const passo = (iso: string) =>
      evento.recorrencia === "diaria"
        ? addDias(iso, 1)
        : evento.recorrencia === "semanal"
          ? addDias(iso, 7)
          : evento.recorrencia === "mensal"
            ? addMeses(iso, 1)
            : evento.recorrencia === "bimestral"
              ? addMeses(iso, 2)
              : addMeses(iso, 12);
    const limite =
      evento.recorrencia_fim && evento.recorrencia_fim < ate ? evento.recorrencia_fim : ate;
    let cursor = evento.data;
    while (cursor < de && cursor <= limite) cursor = passo(cursor);
    while (cursor <= limite) {
      if (!(evento.excecoes ?? []).includes(cursor)) saida.push({ evento, data: cursor });
      cursor = passo(cursor);
    }
  }
  return saida.sort(
    (a, b) =>
      a.data.localeCompare(b.data) ||
      Number(b.evento.dia_inteiro) - Number(a.evento.dia_inteiro) ||
      (a.evento.hora_inicio ?? "").localeCompare(b.evento.hora_inicio ?? ""),
  );
}

function hhmm(v: string | null) {
  return v ? v.slice(0, 5) : null;
}

function resumoEvento(e: Evento) {
  return {
    evento_id: e.id,
    titulo: e.titulo,
    data_inicial: e.data,
    horario: e.aniversario
      ? "aniversário"
      : e.dia_inteiro
        ? "dia inteiro"
        : [hhmm(e.hora_inicio), hhmm(e.hora_fim)].filter(Boolean).join("–"),
    local: e.local,
    descricao: e.descricao,
    escopo: e.escopo,
    repete: e.recorrencia,
    repete_ate: e.recorrencia_fim,
    destaque: e.destaque || undefined,
  };
}

/** Replica no Home & Tech, como o app faz (sincronizarComHT). Nunca derruba a ação principal. */
async function sincronizarHT(
  token: string,
  body: { acao: string; eventoId?: string; compromissoHtId?: string | null },
): Promise<string> {
  try {
    const resp = await fetch(`${SUPABASE_URL}/functions/v1/sync-compromisso-ht`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        apikey: ANON_KEY,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });
    if (resp.ok) return "Replicado na Agenda Comercial do Home & Tech.";
    return `Atenção: não consegui replicar no Home & Tech (HTTP ${resp.status}). Abra o evento no app e salve de novo.`;
  } catch (e) {
    return `Atenção: não consegui replicar no Home & Tech (${(e as Error).message}).`;
  }
}

// ---------------------------------------------------------------- academia pelo diário

/** Mesma regra de src/lib/mencao.ts e src/features/academia/detectar.ts — manter iguais. */
const PADROES_ACADEMIA = [
  /\bacademia\b/,
  /\btreinei\b/,
  /\bmalhei\b/,
  /\bmusculacao\b/,
  /\bcrossfit\b/,
  /\bfui (treinar|malhar)\b/,
  /\bfiz (o |um |meu )?treino\b/,
  /\btreino (de|do|da) (perna|pernas|costas|peito|braco|bracos|ombro|ombros|biceps|triceps|gluteo|gluteos|abdomen|superiores|inferiores|cardio|funcional|personal)\b/,
];
const CANCELA_ACADEMIA =
  /\b(nao|nem|sem|faltei|pulei|perdi|vou|irei|iremos|vamos|pretendo|quero|queria|preciso|devo|deveria)\b/;

function normalizarMencao(t: string): string {
  return t
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "");
}

/** Menção afirmativa: ignora frases com "amanhã" e negação/intenção logo antes. */
function mencionaPadroes(textoEntrada: string, padroes: RegExp[]): boolean {
  if (!textoEntrada || padroes.length === 0) return false;
  for (const frase of normalizarMencao(textoEntrada).split(/[.!?;\n]+/)) {
    if (/\bamanha\b/.test(frase)) continue;
    for (const padrao of padroes) {
      const achou = padrao.exec(frase);
      if (!achou) continue;
      const antes = frase.slice(0, achou.index).trim().split(/\s+/).slice(-4).join(" ");
      if (!CANCELA_ACADEMIA.test(antes)) return true;
    }
  }
  return false;
}

function mencionaAcademia(textoEntrada: string): boolean {
  return mencionaPadroes(textoEntrada, PADROES_ACADEMIA);
}

function mencionaTermos(textoEntrada: string, termos: string[]): boolean {
  const padroes = termos
    .map((t) => normalizarMencao(t).trim().replace(/\s+/g, " "))
    .filter((t) => t.length >= 2)
    .map((t) => new RegExp(`\\b${t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`));
  return mencionaPadroes(textoEntrada, padroes);
}

/** Texto do diário falando de treino marca o bonequinho do dia (só marca, nunca desmarca). */
async function marcarAcademiaSeTreinou(
  db: SupabaseClient,
  dia: string,
  textoEntrada: string,
): Promise<string | undefined> {
  if (!mencionaAcademia(textoEntrada)) return undefined;
  const { error } = await db
    .from("academia_checkins")
    .upsert({ data: dia }, { onConflict: "user_id,data", ignoreDuplicates: true });
  if (error) return `Não consegui marcar a academia: ${error.message}`;
  return "Check-in de academia marcado neste dia.";
}

// ---------------------------------------------------------------- rotina do dia

const STATUS_ROTINA = ["feito", "diferente", "nao_feito"] as const;
const SKILLS_ROTINA = [
  "noticias",
  "ingles",
  "comunicacao",
  "ancord",
  "livros",
  "espiritismo",
  "neurociencia",
  "reflexao",
] as const;
const SKILLS_ROTINA_LABEL: Record<string, string> = {
  noticias: "Notícias",
  ingles: "Inglês",
  comunicacao: "Comunicação",
  ancord: "Ancord",
  livros: "Livros",
  espiritismo: "Espiritismo",
  neurociencia: "Neurociência",
  reflexao: "Reflexão",
};

// ---------------------------------------------------------------- tempo nas skills

/**
 * Teto de cada skill, em minutos: uma sessão esquecida aberta (o usuário fechou
 * o app sem se despedir, comum por voz) conta no máximo isso. Fica um pouco
 * acima do tempo planejado na Rotina do Dia, para o erro ser pequeno.
 */
const TETO_SKILL_MIN: Record<string, number> = {
  noticias: 15,
  ingles: 45,
  comunicacao: 20,
  ancord: 45,
  livros: 45,
  espiritismo: 45,
  neurociencia: 45,
  reflexao: 20,
};
const TETO_PADRAO_MIN = 45;

function tetoSkill(skill: string): number {
  return TETO_SKILL_MIN[skill] ?? TETO_PADRAO_MIN;
}

function fimLimitado(inicio: string, skill: string, agora = new Date()): string {
  const teto = new Date(new Date(inicio).getTime() + tetoSkill(skill) * 60_000);
  return (agora < teto ? agora : teto).toISOString();
}

function minutosEntre(inicio: string, fim: string): number {
  return Math.max(0, Math.round((Date.parse(fim) - Date.parse(inicio)) / 60_000));
}

/**
 * Fecha as sessões abertas (de uma skill ou de todas). Devolve as fechadas.
 * Com `minutos` (duração real dita pelo usuário), o fim vira início + minutos.
 * Se nada estiver aberto e vierem skill e minutos, corrige a última sessão
 * daquela skill de hoje.
 */
async function fecharSessoesSkill(db: SupabaseClient, skill?: string, minutos?: number) {
  const fimDe = (s: { skill: string; inicio: string }) =>
    minutos !== undefined
      ? new Date(Date.parse(s.inicio) + minutos * 60_000).toISOString()
      : fimLimitado(s.inicio, s.skill);
  let q = db.from("skill_sessoes").select("id, skill, inicio").is("fim", null);
  if (skill) q = q.eq("skill", skill);
  const { data: abertas, error } = await q;
  if (error) throw error;
  let alvo = abertas ?? [];
  let corrigida = false;
  if (alvo.length === 0 && skill && minutos !== undefined) {
    const { data: ultima, error: e1 } = await db
      .from("skill_sessoes")
      .select("id, skill, inicio")
      .eq("skill", skill)
      .order("inicio", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (e1) throw e1;
    if (ultima && diaLocal(ultima.inicio) === hoje()) {
      alvo = [ultima];
      corrigida = true;
    }
  }
  const fechadas: { skill: string; inicio: string; fim: string; minutos: number }[] = [];
  for (const s of alvo) {
    const fim = fimDe(s);
    const { error: e2 } = await db.from("skill_sessoes").update({ fim }).eq("id", s.id);
    if (e2) throw e2;
    fechadas.push({ skill: s.skill, inicio: s.inicio, fim, minutos: minutosEntre(s.inicio, fim) });
  }
  return { fechadas, corrigida };
}

/**
 * Abre uma sessão da skill. Se a mesma skill já está aberta há menos que o
 * teto (chamada repetida na mesma conversa), mantém a que existe. Outras
 * sessões abertas são fechadas agora.
 */
async function abrirSessaoSkill(db: SupabaseClient, skill: string) {
  const { data: aberta, error } = await db
    .from("skill_sessoes")
    .select("id, inicio")
    .is("fim", null)
    .eq("skill", skill)
    .order("inicio", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  const recente = aberta && Date.now() - Date.parse(aberta.inicio) < tetoSkill(skill) * 60_000;
  const { data: outras, error: e1 } = await db
    .from("skill_sessoes")
    .select("id, skill, inicio")
    .is("fim", null)
    .neq("id", recente ? aberta!.id : "00000000-0000-0000-0000-000000000000");
  if (e1) throw e1;
  for (const s of outras ?? []) {
    const { error: e2 } = await db
      .from("skill_sessoes")
      .update({ fim: fimLimitado(s.inicio, s.skill) })
      .eq("id", s.id);
    if (e2) throw e2;
  }
  if (recente) return;
  const { error: e3 } = await db.from("skill_sessoes").insert({ skill });
  if (e3) throw e3;
}

const STATUS_ROTINA_LABEL: Record<string, string> = {
  feito: "cumprido",
  diferente: "cumprido, mas diferente do planejado",
  nao_feito: "não cumprido",
};

type ItemRotinaDia = {
  id: string;
  horario: string | null;
  rotulo_horario: string | null;
  titulo: string;
  categoria: string | null;
  descricao: string | null;
  palavras_chave: string[];
  skills: string[];
  registro?: {
    status: string;
    o_que_houve: string | null;
    motivo: string | null;
    origem: string;
    realizado_em: string | null;
  };
};

/** Itens da rotina que valem no dia (ativos, no dia da semana certo), com o registro do dia. */
async function rotinaDoDia(db: SupabaseClient, dia: string): Promise<ItemRotinaDia[]> {
  const [a, m, d] = dia.split("-").map(Number);
  const dow = new Date(Date.UTC(a, m - 1, d)).getUTCDay();
  const [{ data: itens, error: e1 }, { data: regs, error: e2 }] = await Promise.all([
    db
      .from("rotina_itens")
      .select(
        "id, horario, rotulo_horario, titulo, categoria, descricao, dias_semana, palavras_chave, skills",
      )
      .eq("ativo", true)
      .order("horario", { ascending: true, nullsFirst: false })
      .order("ordem", { ascending: true }),
    db
      .from("rotina_registros")
      .select("item_id, status, o_que_houve, motivo, origem, realizado_em")
      .eq("data", dia),
  ]);
  if (e1) throw e1;
  if (e2) throw e2;
  return (itens ?? [])
    .filter((i) => !i.dias_semana?.length || i.dias_semana.includes(dow))
    .map(({ dias_semana: _d, ...i }) => ({
      ...i,
      registro: (regs ?? []).find((r) => r.item_id === i.id),
    }));
}

function resumoItemRotina(i: ItemRotinaDia) {
  return {
    item_id: i.id,
    horario: i.horario?.slice(0, 5) ?? null,
    legenda_horario: i.rotulo_horario ?? undefined,
    titulo: i.titulo,
    etiqueta: i.categoria ?? undefined,
    marcado_pelas_skills: i.skills?.length ? i.skills : undefined,
    descricao: i.descricao ?? undefined,
    status: i.registro ? STATUS_ROTINA_LABEL[i.registro.status] : "sem marcação",
    o_que_houve: i.registro?.o_que_houve ?? undefined,
    por_que: i.registro?.motivo ?? undefined,
    feito_as:
      i.registro && i.registro.status !== "nao_feito" && i.registro.realizado_em
        ? i.registro.realizado_em.slice(0, 5)
        : undefined,
    marcado_por:
      i.registro?.origem === "pulseira"
        ? "marcado pela pulseira"
        : i.registro?.origem === "diario"
          ? "marcado pelo diário"
          : undefined,
  };
}

/**
 * Percentual da Rotina (mesma conta da tela): cumpridos = feito + diferente.
 * do_dia = cumpridos ÷ todos os itens; ate_agora (só hoje) = cumpridos ÷ itens com
 * horário até agora + itens sem horário já marcados + cumpridos antes da hora.
 */
function percentualRotina(itens: ItemRotinaDia[], dia: string) {
  const cumprido = (i: ItemRotinaDia) => !!i.registro && i.registro.status !== "nao_feito";
  const cumpridos = itens.filter(cumprido).length;
  const pct = (n: number, d: number) => (d ? `${Math.round((n / d) * 100)}%` : undefined);
  let ateAgora: string | undefined;
  if (dia === hoje()) {
    const agora = horaLocal(new Date().toISOString());
    const base = itens.filter(
      (i) => cumprido(i) || (i.horario ? i.horario.slice(0, 5) <= agora : !!i.registro),
    );
    ateAgora = pct(cumpridos, base.length);
  }
  return { ate_agora: ateAgora, do_dia: pct(cumpridos, itens.length) };
}

/** Texto do diário que fala de um item da rotina marca como cumprido (nunca sobrescreve). */
async function marcarRotinaPeloDiario(
  db: SupabaseClient,
  dia: string,
  textoEntrada: string,
): Promise<string | undefined> {
  try {
    const alvo = (await rotinaDoDia(db, dia)).filter(
      (i) => !i.registro && mencionaTermos(textoEntrada, i.palavras_chave ?? []),
    );
    if (alvo.length === 0) return undefined;
    const { data: criados, error } = await db
      .from("rotina_registros")
      .upsert(
        alvo.map((i) => ({ item_id: i.id, data: dia, status: "feito", origem: "diario" })),
        { onConflict: "item_id,data", ignoreDuplicates: true },
      )
      .select("item_id");
    if (error) return `Não consegui marcar a rotina: ${error.message}`;
    const ids = new Set((criados ?? []).map((c) => c.item_id));
    const titulos = alvo.filter((i) => ids.has(i.id)).map((i) => i.titulo);
    return titulos.length
      ? `Rotina do dia marcada como cumprida: ${titulos.join(", ")}.`
      : undefined;
  } catch (e) {
    return `Não consegui marcar a rotina: ${(e as Error).message}`;
  }
}

// ---------------------------------------------------------------- fase 2: utilitários

const COLUNAS_KANBAN = ["backlog", "a_fazer", "em_processamento", "concluido"] as const;
const COLUNA_LABEL: Record<string, string> = {
  backlog: "Backlog",
  a_fazer: "A Fazer",
  em_processamento: "Em Processamento",
  concluido: "Concluído",
};
const PRIORIDADES_KANBAN = ["alta", "media", "baixa"] as const;
const CORES_PRIORIDADE = ["vermelho", "amarelo", "verde"] as const;
const CLASSES = ["adjetivo", "substantivo", "verbo", "outro", "phrasal_verb"] as const;
const DIFICULDADES = ["verde", "amarelo", "vermelho"] as const;
const UNIDADES = ["milhoes", "mil", "ac", "dc"] as const;
type Unidade = (typeof UNIDADES)[number];

function inteiro(v: unknown, campo: string, min: number, max: number): number {
  if (typeof v !== "number" || !Number.isInteger(v) || v < min || v > max)
    throw new Erro(`"${campo}" precisa ser um número inteiro de ${min} a ${max}.`);
  return v;
}

function tem(busca: string | null, ...campos: (string | null | undefined)[]) {
  return !busca || campos.some((c) => c?.toLowerCase().includes(busca));
}

/** Mesma conta de src/features/linha-do-tempo/util.ts (ano astronômico; negativo = a.C.). */
const anoAtual = () => Number(hoje().slice(0, 4));

function paraAno(valor: unknown, unidade: Unidade, campo: string): number {
  if (typeof valor !== "number" || !Number.isFinite(valor) || valor < 0)
    throw new Erro(`"${campo}" precisa ser um número positivo.`);
  switch (unidade) {
    case "milhoes":
      return Math.round(anoAtual() - valor * 1_000_000);
    case "mil":
      return Math.round(anoAtual() - valor * 1_000);
    case "ac":
      return -Math.round(valor);
    case "dc":
      return Math.round(valor);
  }
}

const milhar = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
const num = (n: number) => n.toLocaleString("pt-BR", { maximumFractionDigits: 2 });

function fmtAno(ano: number, unidade: string | null): string {
  const atras = anoAtual() - ano;
  const u =
    (unidade as Unidade | null) ??
    (atras >= 1_000_000 ? "milhoes" : atras >= 100_000 ? "mil" : ano < 0 ? "ac" : "dc");
  const arred = (n: number) => Math.round(n * 1000) / 1000;
  switch (u) {
    case "milhoes": {
      const v = arred(atras / 1_000_000);
      return `${num(v)} ${v === 1 ? "milhão" : "milhões"} de anos atrás`;
    }
    case "mil":
      return `${num(arred(atras / 1_000))} mil anos atrás`;
    case "ac":
      return `${milhar(Math.abs(ano))} a.C.`;
    default:
      return ano < 1000 ? `${ano} d.C.` : ano >= 10_000 ? milhar(ano) : String(ano);
  }
}

type Fato = {
  id: string;
  titulo: string;
  descricao: string | null;
  ano: number;
  unidade: string | null;
  ano_fim: number | null;
  unidade_fim: string | null;
  ate_hoje: boolean;
};
type Fase = {
  id: string;
  nome: string;
  descricao: string | null;
  pai_id: string | null;
  inicio: number | null;
  fim: number | null;
};

function quandoFato(f: Fato) {
  const ini = fmtAno(f.ano, f.unidade);
  if (f.ate_hoje) return `${ini} → hoje`;
  return f.ano_fim == null ? ini : `${ini} → ${fmtAno(f.ano_fim, f.unidade_fim)}`;
}

function caminhoFase(fase: Fase, porId: Record<string, Fase>): string[] {
  const nomes: string[] = [];
  const vistos = new Set<string>();
  let atual: Fase | undefined = fase;
  while (atual && !vistos.has(atual.id)) {
    vistos.add(atual.id);
    nomes.unshift(atual.nome);
    atual = atual.pai_id ? porId[atual.pai_id] : undefined;
  }
  return nomes;
}

/** Fase mais profunda que contém o ano (empate → intervalo mais curto), como no app. */
function faseDoAno(ano: number, fases: Fase[]): string {
  const porId = Object.fromEntries(fases.map((p) => [p.id, p]));
  let melhor: string[] = [];
  let melhorSpan = Infinity;
  for (const p of fases) {
    if (!((p.inicio == null || p.inicio <= ano) && (p.fim == null || ano < p.fim))) continue;
    const caminho = caminhoFase(p, porId);
    const span = p.inicio == null || p.fim == null ? Infinity : p.fim - p.inicio;
    if (caminho.length > melhor.length || (caminho.length === melhor.length && span < melhorSpan)) {
      melhor = caminho;
      melhorSpan = span;
    }
  }
  return melhor.join(" › ");
}

/** Datas início/fim de um fato a partir dos argumentos (só o que veio). */
function camposFato(a: Args): Record<string, unknown> {
  const c: Record<string, unknown> = {};
  if ("titulo" in a) c.titulo = texto(a.titulo, "titulo", true);
  if ("descricao" in a) c.descricao = texto(a.descricao, "descricao");
  if ("valor" in a || "unidade" in a) {
    const u = umDe(a.unidade, "unidade", UNIDADES);
    c.ano = paraAno(a.valor, u, "valor");
    c.unidade = u;
  }
  if ("valor_fim" in a || "unidade_fim" in a) {
    if (a.valor_fim == null) {
      c.ano_fim = null;
      c.unidade_fim = null;
    } else {
      const u = umDe(a.unidade_fim, "unidade_fim", UNIDADES);
      c.ano_fim = paraAno(a.valor_fim, u, "valor_fim");
      c.unidade_fim = u;
    }
  }
  if ("ate_hoje" in a) {
    c.ate_hoje = a.ate_hoje === true;
    if (c.ate_hoje) {
      c.ano_fim = null;
      c.unidade_fim = null;
    }
  }
  return c;
}

/** Limites de um dia no fuso do Brasil (sem horário de verão desde 2019). */
function limitesDoDia(dia: string) {
  return { de: `${dia}T00:00:00-03:00`, ate: `${addDias(dia, 1)}T00:00:00-03:00` };
}

function diaLocal(iso: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: FUSO }).format(new Date(iso));
}

function horaLocal(iso: string): string {
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: FUSO,
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));
}

async function metaAguaEm(db: SupabaseClient, dia: string): Promise<number | null> {
  const { data: metas, error } = await db
    .from("agua_metas")
    .select("quantidade_ml")
    .lte("vigente_desde", dia)
    .order("vigente_desde", { ascending: false })
    .limit(1);
  if (error) throw error;
  return metas?.[0]?.quantidade_ml ?? null;
}

async function proximaOrdemKanban(db: SupabaseClient, coluna: string): Promise<number> {
  const { data: ultimos, error } = await db
    .from("kanban_cartoes")
    .select("ordem")
    .eq("coluna", coluna)
    .order("ordem", { ascending: false })
    .limit(1);
  if (error) throw error;
  return ultimos?.length ? ultimos[0].ordem + 1 : 0;
}

/** Cartão novo entra no topo da coluna (a ordem pode ficar negativa). */
async function primeiraOrdemKanban(db: SupabaseClient, coluna: string): Promise<number> {
  const { data: primeiros, error } = await db
    .from("kanban_cartoes")
    .select("ordem")
    .eq("coluna", coluna)
    .order("ordem", { ascending: true })
    .limit(1);
  if (error) throw error;
  return primeiros?.length ? primeiros[0].ordem - 1 : 0;
}

async function proximaOrdemPrioridade(db: SupabaseClient, cor: string): Promise<number> {
  const { count, error } = await db
    .from("prioridades")
    .select("id", { count: "exact", head: true })
    .eq("cor", cor);
  if (error) throw error;
  return count ?? 0;
}

function resumoCartao(c: Record<string, any>) {
  return {
    cartao_id: c.id,
    titulo: c.titulo,
    descricao: c.descricao,
    coluna: COLUNA_LABEL[c.coluna] ?? c.coluna,
    prioridade: c.prioridade,
    prazo: c.prazo,
    escopo: c.escopo,
    concluido_em: c.concluido_em ? diaLocal(c.concluido_em) : undefined,
  };
}

function resumoPrioridade(p: Record<string, any>) {
  return {
    prioridade_id: p.id,
    titulo: p.titulo,
    descricao: p.descricao,
    cor: p.cor,
    escopo: p.escopo,
    concluida: p.concluida,
  };
}

function resumoPalavra(v: Record<string, any>) {
  return {
    palavra_id: v.id,
    termo: v.termo,
    traducao: v.traducao,
    idioma: v.idioma,
    classe: v.classe_gramatical,
    exemplo: v.exemplo,
    antonimo: v.antonimo,
    dificuldade: v.dificuldade,
    data: v.data,
  };
}

// ---------------------------------------------------------------- fase 3: panorama

/** Ocorrências da agenda num intervalo, cada uma com a marca de concluída. */
async function compromissosEntre(db: SupabaseClient, de: string, ate: string) {
  const [{ data: eventos, error: e1 }, { data: conclusoes, error: e2 }] = await Promise.all([
    db.from("agenda_eventos").select("*").lte("data", ate),
    db.from("agenda_conclusoes").select("evento_id, data").gte("data", de).lte("data", ate),
  ]);
  if (e1) throw e1;
  if (e2) throw e2;
  const feitos = new Set((conclusoes ?? []).map((c) => `${c.evento_id}|${c.data}`));
  return expandir((eventos ?? []) as Evento[], de, ate).map((o) => ({
    ...o,
    concluido: feitos.has(`${o.evento.id}|${o.data}`),
  }));
}

function itemAgenda(o: { evento: Evento; data: string; concluido: boolean }) {
  const r = resumoEvento(o.evento);
  return {
    evento_id: r.evento_id,
    data: o.data,
    horario: r.horario,
    titulo: r.titulo,
    local: r.local ?? undefined,
    escopo: r.escopo,
    concluido: o.concluido,
    tarefa_do_kanban: (o.evento as Evento & { kanban_cartao_id?: string }).kanban_cartao_id
      ? true
      : undefined,
  };
}

async function aguaPorDia(db: SupabaseClient, de: string, ate: string) {
  const [{ data: registros, error: e1 }, { data: metas, error: e2 }] = await Promise.all([
    db
      .from("agua_registros")
      .select("quantidade_ml, registrado_em")
      .gte("registrado_em", limitesDoDia(de).de)
      .lt("registrado_em", limitesDoDia(ate).ate),
    db
      .from("agua_metas")
      .select("quantidade_ml, vigente_desde")
      .lte("vigente_desde", ate)
      .order("vigente_desde", { ascending: true }),
  ]);
  if (e1) throw e1;
  if (e2) throw e2;
  const dias: { data: string; total_ml: number; meta_ml: number | null }[] = [];
  for (let d = de; d <= ate; d = addDias(d, 1)) {
    let meta: number | null = null;
    for (const m of metas ?? []) if (m.vigente_desde <= d) meta = m.quantidade_ml;
    const total = (registros ?? [])
      .filter((r) => diaLocal(r.registrado_em) === d)
      .reduce((s, r) => s + r.quantidade_ml, 0);
    dias.push({ data: d, total_ml: total, meta_ml: meta });
  }
  return dias;
}

async function abertosKanbanEPrioridades(db: SupabaseClient) {
  const [{ data: cartoes, error: e1 }, { data: prioridades, error: e2 }] = await Promise.all([
    db
      .from("kanban_cartoes")
      .select("*")
      .neq("coluna", "concluido")
      .order("ordem", { ascending: true }),
    db.from("prioridades").select("*").eq("concluida", false).order("ordem", { ascending: true }),
  ]);
  if (e1) throw e1;
  if (e2) throw e2;
  return { cartoes: cartoes ?? [], prioridades: prioridades ?? [] };
}

const contarPorCor = (lista: Record<string, any>[]) =>
  Object.fromEntries(CORES_PRIORIDADE.map((c) => [c, lista.filter((p) => p.cor === c).length]));

// ---------------------------------------------------------------- pratos da vida

/** Mesma regra de src/features/pratos/calculo.ts — manter as duas iguais. */
const ALCOOL = ["nao", "moderado", "abusei"] as const;
const DOCE = ["nao", "uma", "ambas"] as const;
const ESTADO_PRATO: Record<string, string> = {
  girando: "🟢 girando",
  balancando: "🟡 balançando",
  parando: "🔴 parando",
  sem_plano: "⚪ sem plano",
};

type PratoDb = { id: string; nome: string; tipo: string; ordem: number };

async function listarPratos(db: SupabaseClient): Promise<PratoDb[]> {
  const { data: pratos, error } = await db
    .from("pratos")
    .select("id, nome, tipo, ordem")
    .eq("ativo", true)
    .order("ordem", { ascending: true });
  if (error) throw error;
  return pratos ?? [];
}

const PRATO_PROP = {
  type: "string",
  description:
    "Prato da vida (nome, ex.: Saúde, Espiritualidade, Família, Conhecimento, Trabalho, Finanças, Amizades — veja pratos_balanco). Vazio tira o prato.",
};

/** Nome do prato → id (aceita sem acento e começo do nome). Vazio = sem prato. */
async function resolverPrato(db: SupabaseClient, v: unknown): Promise<string | null> {
  const nome = texto(v, "prato");
  if (!nome) return null;
  const pratos = await listarPratos(db);
  const alvo = normalizarMencao(nome).trim();
  const achado =
    pratos.find((p) => normalizarMencao(p.nome) === alvo) ??
    pratos.find((p) => normalizarMencao(p.nome).startsWith(alvo));
  if (!achado)
    throw new Erro(
      `Prato "${nome}" não existe. Pratos: ${
        pratos.map((p) => p.nome).join(", ") ||
        "nenhum ainda (abra a tela Pratos da Vida no app uma vez)"
      }.`,
    );
  return achado.id;
}

function diaLimpo(a?: { alcool: string | null; doce: string | null }): boolean {
  return !!a?.alcool && !!a?.doce && a.alcool !== "abusei" && a.doce !== "ambas";
}

type LinhaPratoMcp = { origem: string; item: string; feitos: number; planejados: number };

/** Balanço dos pratos na janela [de, ate] (planejado só até hoje). */
async function balancoPratos(db: SupabaseClient, de: string, ate: string) {
  const limite = ate < hoje() ? ate : hoje();
  const pratos = await listarPratos(db);
  if (pratos.length === 0) return null;
  const [itensR, regsR, agenda, cartoesR, academiaR, agua, alimR] = await Promise.all([
    db.from("rotina_itens").select("id, titulo, dias_semana, prato_id").eq("ativo", true),
    db.from("rotina_registros").select("item_id, data, status").gte("data", de).lte("data", limite),
    compromissosEntre(db, de, limite),
    db
      .from("kanban_cartoes")
      .select("id, titulo, escopo, prato_id, concluido_em")
      .eq("coluna", "concluido")
      .gte("concluido_em", limitesDoDia(de).de)
      .lt("concluido_em", limitesDoDia(ate).ate),
    db.from("academia_checkins").select("data").gte("data", de).lte("data", limite),
    aguaPorDia(db, de, limite),
    db.from("alimentacao_dias").select("data, alcool, doce").gte("data", de).lte("data", limite),
  ]);
  for (const r of [itensR, regsR, cartoesR, academiaR, alimR]) if (r.error) throw r.error;

  const ids = new Set(pratos.map((p) => p.id));
  const porNome = new Map(pratos.map((p) => [normalizarMencao(p.nome).trim(), p.id]));
  const linhas = new Map<string | null, Map<string, LinhaPratoMcp>>();
  function somar(
    prato: string | null,
    chave: string,
    origem: string,
    item: string,
    p: number,
    f: number,
  ) {
    const m = linhas.get(prato) ?? linhas.set(prato, new Map()).get(prato)!;
    const l = m.get(chave) ?? { origem, item, feitos: 0, planejados: 0 };
    l.planejados += p;
    l.feitos += f;
    m.set(chave, l);
  }
  const dias: string[] = [];
  for (let d = de; d <= limite; d = addDias(d, 1)) dias.push(d);

  for (const dia of dias) {
    const [a, m, d] = dia.split("-").map(Number);
    const dow = new Date(Date.UTC(a, m - 1, d)).getUTCDay();
    for (const item of itensR.data ?? []) {
      if (item.dias_semana?.length && !item.dias_semana.includes(dow)) continue;
      const prato = item.prato_id && ids.has(item.prato_id) ? item.prato_id : null;
      const r = (regsR.data ?? []).find((x) => x.item_id === item.id && x.data === dia);
      somar(prato, `r:${item.id}`, "rotina", item.titulo, 1, r && r.status !== "nao_feito" ? 1 : 0);
    }
  }
  for (const o of agenda) {
    if (o.evento.aniversario) continue;
    const ev = o.evento as Evento & { prato_id?: string | null };
    const txt = `${ev.titulo} ${ev.local ?? ""}`;
    const prato =
      ev.prato_id && ids.has(ev.prato_id)
        ? ev.prato_id
        : txt.includes("💸") || normalizarMencao(txt).includes("contas a pagar")
          ? (porNome.get("financas") ?? null)
          : ev.escopo === "profissional"
            ? (porNome.get("trabalho") ?? null)
            : null;
    somar(prato, `a:${ev.id}`, "agenda", ev.titulo, 1, o.concluido ? 1 : 0);
  }
  for (const c of cartoesR.data ?? []) {
    const prato =
      c.prato_id && ids.has(c.prato_id)
        ? c.prato_id
        : c.escopo === "profissional"
          ? (porNome.get("trabalho") ?? null)
          : null;
    if (prato) somar(prato, `k:${c.id}`, "kanban concluído", c.titulo, 0, 1);
  }
  const saude = porNome.get("saude");
  let diasLimpos = 0;
  if (saude) {
    const academia = new Set((academiaR.data ?? []).map((x) => x.data));
    for (const dia of dias) {
      const ag = agua.find((x) => x.data === dia);
      if (ag?.meta_ml)
        somar(
          saude,
          "s:agua",
          "saúde",
          "Hidratação (meta batida)",
          1,
          ag.total_ml >= ag.meta_ml ? 1 : 0,
        );
      somar(saude, "s:academia", "saúde", "Academia", 1, academia.has(dia) ? 1 : 0);
      const limpo = diaLimpo((alimR.data ?? []).find((x) => x.data === dia)) ? 1 : 0;
      diasLimpos += limpo;
      somar(saude, "s:alim", "saúde", "Alimentação (dia limpo)", 1, limpo);
    }
  }

  const resultado = pratos.map((p) => {
    const ls = [...(linhas.get(p.id)?.values() ?? [])];
    const planejados = ls.reduce((s, l) => s + l.planejados, 0);
    const feitos = ls.reduce((s, l) => s + l.feitos, 0);
    let estado: string;
    let pct: number | null;
    if (planejados === 0 && feitos === 0) {
      estado = p.tipo === "vidro" ? "parando" : "sem_plano";
      pct = null;
    } else {
      pct = planejados > 0 ? Math.min(1, feitos / planejados) : 1;
      estado = feitos === 0 || pct < 0.4 ? "parando" : pct >= 0.7 ? "girando" : "balancando";
    }
    return {
      prato: p.nome,
      tipo: p.tipo,
      estado,
      percentual: pct == null ? null : Math.round(pct * 100),
      feitos,
      planejados,
      dias_limpos: p.id === saude ? diasLimpos : undefined,
      detalhes: ls,
      _ordem: (p.tipo === "vidro" ? (estado === "parando" ? 0 : 1) : 2) * 1000 + p.ordem,
    };
  });
  resultado.sort((x, y) => x._ordem - y._ordem);
  return {
    pratos: resultado.map(({ _ordem, ...r }) => r),
    sem_prato: [...(linhas.get(null)?.values() ?? [])],
  };
}

// ---------------------------------------------------------------- ferramentas

type Ctx = { db: SupabaseClient; token: string };
type Args = Record<string, unknown>;

const CAMPOS_EVENTO = {
  titulo: { type: "string", description: "Título do compromisso." },
  data: { type: "string", description: "Data AAAA-MM-DD (primeira ocorrência, se repetir)." },
  hora_inicio: {
    type: "string",
    description: "HH:MM (24h). Sem horário = evento de dia inteiro.",
  },
  hora_fim: { type: "string", description: "HH:MM (24h), opcional." },
  data_fim: {
    type: "string",
    description: "Só para evento de dia inteiro que dura vários dias: último dia (AAAA-MM-DD).",
  },
  local: { type: "string" },
  descricao: { type: "string", description: "Observações." },
  escopo: {
    type: "string",
    enum: ESCOPOS,
    description:
      "pessoal (padrão) ou profissional. Profissional é replicado automaticamente na Agenda Comercial do Home & Tech — use quando for trabalho/cliente.",
  },
  recorrencia: { type: "string", enum: RECORRENCIAS, description: "Padrão: nenhuma." },
  recorrencia_fim: { type: "string", description: "Até quando repete (AAAA-MM-DD), opcional." },
  cor: { type: "string", enum: CORES, description: "Cor do ponto no app (padrão blueberry)." },
  destaque: { type: "boolean", description: "Marca com 🔝 e põe no topo do dia." },
  prato: PRATO_PROP,
};

/** Monta as colunas a gravar a partir dos argumentos (só os que vieram). */
function camposEvento(a: Args): Record<string, unknown> {
  const c: Record<string, unknown> = {};
  if ("titulo" in a) c.titulo = texto(a.titulo, "titulo", true);
  if ("data" in a) c.data = data(a.data, "data");
  if ("local" in a) c.local = texto(a.local, "local");
  if ("descricao" in a) c.descricao = texto(a.descricao, "descricao");
  if ("escopo" in a) c.escopo = umDe(a.escopo, "escopo", ESCOPOS);
  if ("recorrencia" in a) c.recorrencia = umDe(a.recorrencia, "recorrencia", RECORRENCIAS);
  if ("recorrencia_fim" in a)
    c.recorrencia_fim = a.recorrencia_fim ? data(a.recorrencia_fim, "recorrencia_fim") : null;
  if ("data_fim" in a) c.data_fim = a.data_fim ? data(a.data_fim, "data_fim") : null;
  if ("cor" in a) c.cor = umDe(a.cor, "cor", CORES);
  if ("destaque" in a) c.destaque = a.destaque === true;
  if ("hora_inicio" in a) {
    if (a.hora_inicio) {
      c.hora_inicio = hora(a.hora_inicio, "hora_inicio");
      c.dia_inteiro = false;
    } else {
      c.hora_inicio = null;
      c.hora_fim = null;
      c.dia_inteiro = true;
    }
  }
  if ("hora_fim" in a) c.hora_fim = a.hora_fim ? hora(a.hora_fim, "hora_fim") : null;
  if (c.dia_inteiro === false) c.data_fim = null;
  return c;
}

const FERRAMENTAS: {
  name: string;
  title: string;
  description: string;
  inputSchema: Record<string, unknown>;
  annotations: Record<string, boolean>;
  run: (a: Args, ctx: Ctx) => Promise<unknown>;
}[] = [
  {
    name: "data_atual",
    title: "Data de hoje",
    description:
      "Data e dia da semana de hoje no fuso do usuário (Brasil). Use antes de interpretar 'hoje', 'amanhã', 'sexta que vem' etc.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true },
    run: async () => {
      const h = hoje();
      return { hoje: h, dia_da_semana: diaDaSemana(h), fuso: FUSO };
    },
  },
  {
    name: "agenda_consultar",
    title: "Consultar agenda",
    description:
      "Lista os compromissos da Agenda Pessoal num intervalo de datas (eventos que repetem já vêm expandidos, um item por dia), dizendo quais já foram concluídos. Sem datas = hoje. Com 'busca' e sem datas, procura de 30 dias atrás até 6 meses à frente.",
    inputSchema: {
      type: "object",
      properties: {
        de: { type: "string", description: "AAAA-MM-DD" },
        ate: { type: "string", description: "AAAA-MM-DD (máx. 120 dias depois de 'de')" },
        busca: { type: "string", description: "Trecho do título, local ou descrição." },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
    run: async (a, { db }) => {
      const busca = texto(a.busca, "busca")?.toLowerCase() ?? null;
      const h = hoje();
      const de = a.de ? data(a.de, "de") : busca ? addDias(h, -30) : h;
      const ate = a.ate ? data(a.ate, "ate") : busca && !a.de ? addDias(h, 180) : de;
      if (ate < de) throw new Erro('"ate" vem antes de "de".');
      if (diasEntre(de, ate) > (busca ? 220 : 120)) throw new Erro("Intervalo grande demais.");
      const { data: eventos, error } = await db.from("agenda_eventos").select("*").lte("data", ate);
      if (error) throw error;
      let lista = expandir(eventos as Evento[], de, ate);
      if (busca)
        lista = lista.filter((o) =>
          [o.evento.titulo, o.evento.local, o.evento.descricao].some((c) =>
            c?.toLowerCase().includes(busca),
          ),
        );
      const { data: conclusoes, error: e2 } = await db
        .from("agenda_conclusoes")
        .select("evento_id, data")
        .gte("data", de)
        .lte("data", ate);
      if (e2) throw e2;
      const feitos = new Set(conclusoes!.map((c) => `${c.evento_id}|${c.data}`));
      return {
        hoje: h,
        de,
        ate,
        total: lista.length,
        compromissos: lista.map((o) => ({
          data: o.data,
          dia_da_semana: diaDaSemana(o.data),
          ...resumoEvento(o.evento),
          concluido: feitos.has(`${o.evento.id}|${o.data}`),
        })),
      };
    },
  },
  {
    name: "agenda_criar",
    title: "Criar compromisso",
    description:
      "Cria um compromisso na Agenda Pessoal. Confirme com o usuário data e horário quando houver qualquer dúvida. Compromissos de trabalho devem usar escopo 'profissional'. Para reservar um horário para uma tarefa do Kanban, passe kanban_cartao_id — o cartão passa a mostrar esse agendamento no app.",
    inputSchema: {
      type: "object",
      properties: {
        ...CAMPOS_EVENTO,
        kanban_cartao_id: {
          type: "string",
          description: "cartao_id (de kanban_consultar) da tarefa que este horário atende.",
        },
      },
      required: ["titulo", "data"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false },
    run: async (a, { db, token }) => {
      const { kanban_cartao_id: cartaoId, prato, ...resto } = a;
      const campos = camposEvento(resto);
      if ("prato" in a) campos.prato_id = await resolverPrato(db, prato);
      if (!("hora_inicio" in campos)) campos.dia_inteiro = true;
      if (cartaoId) {
        const id = texto(cartaoId, "kanban_cartao_id", true)!;
        const { data: cartao, error: e0 } = await db
          .from("kanban_cartoes")
          .select("id")
          .eq("id", id)
          .maybeSingle();
        if (e0) throw e0;
        if (!cartao) throw new Erro("Cartão do Kanban não encontrado.");
        campos.kanban_cartao_id = id;
      }
      const { data: criado, error } = await db
        .from("agenda_eventos")
        .insert(campos)
        .select("*")
        .single();
      if (error) throw error;
      const evento = criado as Evento;
      const resp: Record<string, unknown> = { criado: resumoEvento(evento) };
      if (evento.escopo === "profissional")
        resp.home_tech = await sincronizarHT(token, { acao: "upsert", eventoId: evento.id });
      return resp;
    },
  },
  {
    name: "agenda_editar",
    title: "Editar compromisso",
    description:
      "Altera um compromisso existente (use o evento_id de agenda_consultar). Mande só os campos que mudam; para virar dia inteiro, mande hora_inicio vazio. Num evento que repete, a mudança vale para todas as ocorrências — avise o usuário.",
    inputSchema: {
      type: "object",
      properties: { evento_id: { type: "string" }, ...CAMPOS_EVENTO },
      required: ["evento_id"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    run: async (a, { db, token }) => {
      const id = texto(a.evento_id, "evento_id", true)!;
      const { evento_id: _, prato, ...resto } = a;
      const campos = camposEvento(resto);
      if ("prato" in a) campos.prato_id = await resolverPrato(db, prato);
      if (Object.keys(campos).length === 0) throw new Erro("Nada para alterar.");
      const { data: antes, error: e1 } = await db
        .from("agenda_eventos")
        .select("*")
        .eq("id", id)
        .maybeSingle();
      if (e1) throw e1;
      if (!antes) throw new Erro("Compromisso não encontrado.");
      const { data: depois, error } = await db
        .from("agenda_eventos")
        .update({ ...campos, updated_at: new Date().toISOString() })
        .eq("id", id)
        .select("*")
        .single();
      if (error) throw error;
      const evento = depois as Evento;
      const resp: Record<string, unknown> = { atualizado: resumoEvento(evento) };
      // upsert também cancela lá quando deixou de ser profissional
      if (evento.escopo === "profissional" || (antes as Evento).compromisso_ht_id)
        resp.home_tech = await sincronizarHT(token, { acao: "upsert", eventoId: evento.id });
      return resp;
    },
  },
  {
    name: "agenda_concluir",
    title: "Concluir compromisso",
    description:
      "Marca (ou desmarca, com desfazer=true) um compromisso como concluído numa data. Para eventos que repetem, informe a data da ocorrência.",
    inputSchema: {
      type: "object",
      properties: {
        evento_id: { type: "string" },
        data: { type: "string", description: "Data da ocorrência AAAA-MM-DD (padrão: hoje)." },
        desfazer: { type: "boolean" },
      },
      required: ["evento_id"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    run: async (a, { db, token }) => {
      const id = texto(a.evento_id, "evento_id", true)!;
      const dia = a.data ? data(a.data, "data") : hoje();
      const { data: ev, error: e1 } = await db
        .from("agenda_eventos")
        .select("*")
        .eq("id", id)
        .maybeSingle();
      if (e1) throw e1;
      if (!ev) throw new Erro("Compromisso não encontrado.");
      const evento = ev as Evento;
      if (expandir([evento], dia, dia).length === 0)
        throw new Erro(`Esse compromisso não acontece em ${dia}.`);
      const resp: Record<string, unknown> = { titulo: evento.titulo, data: dia };
      if (a.desfazer === true) {
        const { error } = await db
          .from("agenda_conclusoes")
          .delete()
          .eq("evento_id", id)
          .eq("data", dia);
        if (error) throw error;
        resp.situacao = "pendente";
      } else {
        const { error } = await db
          .from("agenda_conclusoes")
          .upsert({ evento_id: id, data: dia }, { onConflict: "evento_id,data" });
        if (error) throw error;
        resp.situacao = "concluído";
      }
      if (evento.compromisso_ht_id)
        resp.home_tech = await sincronizarHT(token, {
          acao: a.desfazer === true ? "desconcluir" : "concluir",
          compromissoHtId: evento.compromisso_ht_id,
        });
      return resp;
    },
  },
  {
    name: "diario_consultar",
    title: "Ler o diário",
    description:
      "Lista entradas do Diário num intervalo (padrão: últimos 7 dias), opcionalmente filtrando por um trecho de texto. Traz também a alimentação de cada dia (álcool e doce), que no app fica dentro do Diário.",
    inputSchema: {
      type: "object",
      properties: {
        de: { type: "string", description: "AAAA-MM-DD" },
        ate: { type: "string", description: "AAAA-MM-DD" },
        busca: { type: "string" },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
    run: async (a, { db }) => {
      const h = hoje();
      const ate = a.ate ? data(a.ate, "ate") : h;
      const de = a.de ? data(a.de, "de") : addDias(ate, -6);
      const busca = texto(a.busca, "busca")?.toLowerCase() ?? null;
      const { data: linhas, error } = await db
        .from("diario")
        .select("id, data, titulo, texto, aprendizado, humor, energia, nota")
        .gte("data", de)
        .lte("data", ate)
        .order("data", { ascending: true })
        .order("created_at", { ascending: true })
        .limit(200);
      if (error) throw error;
      const entradas = (linhas ?? []).filter(
        (e) =>
          !busca ||
          [e.titulo, e.texto, e.aprendizado].some((c) => c?.toLowerCase().includes(busca)),
      );
      // Alimentação (álcool/doce) fica em outra tabela, mas aparece no Diário.
      const { data: comida, error: e2 } = await db
        .from("alimentacao_dias")
        .select("data, alcool, doce")
        .gte("data", de)
        .lte("data", ate)
        .order("data", { ascending: true });
      if (e2) throw e2;
      return {
        de,
        ate,
        escalas:
          "humor 1-5 (Péssimo, Ruim, Neutro, Bom, Ótimo); energia 1-5; nota 1-5 estrelas; álcool nao/moderado/abusei; doce nao/uma (em uma refeição)/ambas",
        entradas: entradas.map(({ id, ...e }) => ({ entrada_id: id, ...e })),
        alimentacao: (comida ?? []).map((c) => ({
          ...c,
          dia_limpo: c.alcool && c.doce ? diaLimpo(c) : "falta responder",
        })),
        sem_alimentacao: comida?.length ? undefined : "Nenhum dia com álcool/doce registrado.",
      };
    },
  },
  {
    name: "diario_escrever",
    title: "Escrever no diário",
    description:
      "Cria uma entrada no Diário (padrão: hoje; pode ser um dia passado). Escreva o texto em primeira pessoa, fiel ao que o usuário disse — não invente nem enfeite. Humor/energia/nota só se o usuário disser.",
    inputSchema: {
      type: "object",
      properties: {
        texto: { type: "string", description: "O relato do dia." },
        titulo: { type: "string" },
        data: { type: "string", description: "AAAA-MM-DD (não pode ser no futuro)." },
        aprendizado: {
          type: "string",
          description: "Algo aprendido / curiosidade (aparece no card da Home).",
        },
        humor: {
          type: "integer",
          minimum: 1,
          maximum: 5,
          description: "1 Péssimo, 2 Ruim, 3 Neutro, 4 Bom, 5 Ótimo",
        },
        energia: { type: "integer", minimum: 1, maximum: 5 },
        nota: { type: "integer", minimum: 1, maximum: 5, description: "Nota do dia em estrelas." },
      },
      required: ["texto"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false },
    run: async (a, { db }) => {
      const dia = a.data ? data(a.data, "data") : hoje();
      if (dia > hoje()) throw new Erro("Não dá para escrever no diário de um dia futuro.");
      const { data: criada, error } = await db
        .from("diario")
        .insert({
          data: dia,
          texto: texto(a.texto, "texto", true),
          titulo: texto(a.titulo, "titulo"),
          aprendizado: texto(a.aprendizado, "aprendizado"),
          humor: escala(a.humor, "humor"),
          energia: escala(a.energia, "energia"),
          nota: escala(a.nota, "nota"),
        })
        .select("id, data, titulo")
        .single();
      if (error) throw error;
      return {
        criada: { entrada_id: criada.id, data: criada.data, titulo: criada.titulo },
        academia: await marcarAcademiaSeTreinou(db, criada.data, String(a.texto)),
        rotina: await marcarRotinaPeloDiario(
          db,
          criada.data,
          [criada.titulo, String(a.texto)].filter(Boolean).join("\n"),
        ),
      };
    },
  },
  {
    name: "diario_complementar",
    title: "Complementar entrada do diário",
    description:
      "Acrescenta texto ao fim de uma entrada existente do Diário (use entrada_id de diario_consultar). Também pode preencher aprendizado, humor, energia ou nota. Nunca apaga o que já estava escrito.",
    inputSchema: {
      type: "object",
      properties: {
        entrada_id: { type: "string" },
        acrescentar: { type: "string", description: "Texto a juntar no fim do relato." },
        aprendizado: { type: "string", description: "Substitui o aprendizado da entrada." },
        humor: { type: "integer", minimum: 1, maximum: 5 },
        energia: { type: "integer", minimum: 1, maximum: 5 },
        nota: { type: "integer", minimum: 1, maximum: 5 },
      },
      required: ["entrada_id"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false },
    run: async (a, { db }) => {
      const id = texto(a.entrada_id, "entrada_id", true)!;
      const { data: atual, error: e1 } = await db
        .from("diario")
        .select("id, data, texto, titulo")
        .eq("id", id)
        .maybeSingle();
      if (e1) throw e1;
      if (!atual) throw new Erro("Entrada não encontrada.");
      const campos: Record<string, unknown> = {};
      const extra = texto(a.acrescentar, "acrescentar");
      if (extra) campos.texto = `${atual.texto.trimEnd()}\n\n${extra}`;
      if ("aprendizado" in a) campos.aprendizado = texto(a.aprendizado, "aprendizado");
      for (const c of ["humor", "energia", "nota"] as const)
        if (c in a) campos[c] = escala(a[c], c);
      if (Object.keys(campos).length === 0) throw new Erro("Nada para alterar.");
      const { error } = await db.from("diario").update(campos).eq("id", id);
      if (error) throw error;
      return {
        atualizada: { entrada_id: id, data: atual.data, campos: Object.keys(campos) },
        academia: extra ? await marcarAcademiaSeTreinou(db, atual.data, extra) : undefined,
        rotina: extra
          ? await marcarRotinaPeloDiario(
              db,
              atual.data,
              [atual.titulo, extra].filter(Boolean).join("\n"),
            )
          : undefined,
      };
    },
  },

  // ------------------------------------------------------------ Kanban
  {
    name: "kanban_consultar",
    title: "Consultar Kanban",
    description:
      "Lista os cartões do Kanban (colunas Backlog, A Fazer, Em Processamento, Concluído), na ordem do quadro. Por padrão não traz os concluídos.",
    inputSchema: {
      type: "object",
      properties: {
        coluna: { type: "string", enum: COLUNAS_KANBAN },
        escopo: { type: "string", enum: ESCOPOS },
        busca: { type: "string", description: "Trecho do título ou da descrição." },
        incluir_concluidos: {
          type: "boolean",
          description: "Traz também os concluídos (os 30 mais recentes).",
        },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
    run: async (a, { db }) => {
      const busca = texto(a.busca, "busca")?.toLowerCase() ?? null;
      let q = db.from("kanban_cartoes").select("*");
      if (a.coluna) q = q.eq("coluna", umDe(a.coluna, "coluna", COLUNAS_KANBAN));
      if (a.escopo) q = q.eq("escopo", umDe(a.escopo, "escopo", ESCOPOS));
      const { data: linhas, error } = await q
        .order("ordem", { ascending: true })
        .order("created_at", { ascending: true });
      if (error) throw error;
      const querConcluidos = a.incluir_concluidos === true || a.coluna === "concluido";
      const filtrados = (linhas ?? []).filter((c) => tem(busca, c.titulo, c.descricao));
      const abertos = filtrados.filter((c) => c.coluna !== "concluido");
      const concluidos = querConcluidos
        ? filtrados
            .filter((c) => c.coluna === "concluido")
            .sort((x, y) => String(y.concluido_em).localeCompare(String(x.concluido_em)))
            .slice(0, 30)
        : [];
      const ordenados = [...abertos, ...concluidos].sort(
        (x, y) => COLUNAS_KANBAN.indexOf(x.coluna) - COLUNAS_KANBAN.indexOf(y.coluna),
      );
      return { total: ordenados.length, cartoes: ordenados.map(resumoCartao) };
    },
  },
  {
    name: "kanban_criar",
    title: "Criar cartão no Kanban",
    description:
      "Cria um cartão no Kanban (entra no topo da coluna). Padrão: coluna Backlog, prioridade média, escopo pessoal.",
    inputSchema: {
      type: "object",
      properties: {
        titulo: { type: "string" },
        descricao: { type: "string" },
        coluna: { type: "string", enum: COLUNAS_KANBAN },
        prioridade: { type: "string", enum: PRIORIDADES_KANBAN },
        prazo: { type: "string", description: "AAAA-MM-DD, opcional." },
        escopo: { type: "string", enum: ESCOPOS },
        prato: PRATO_PROP,
      },
      required: ["titulo"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false },
    run: async (a, { db }) => {
      const coluna = a.coluna ? umDe(a.coluna, "coluna", COLUNAS_KANBAN) : "backlog";
      const agora = new Date().toISOString();
      const { data: criado, error } = await db
        .from("kanban_cartoes")
        .insert({
          titulo: texto(a.titulo, "titulo", true),
          descricao: texto(a.descricao, "descricao"),
          coluna,
          prioridade: a.prioridade ? umDe(a.prioridade, "prioridade", PRIORIDADES_KANBAN) : "media",
          prazo: a.prazo ? data(a.prazo, "prazo") : null,
          escopo: a.escopo ? umDe(a.escopo, "escopo", ESCOPOS) : "pessoal",
          prato_id: "prato" in a ? await resolverPrato(db, a.prato) : null,
          ordem: await primeiraOrdemKanban(db, coluna),
          movido_em: agora,
          concluido_em: coluna === "concluido" ? agora : null,
        })
        .select("*")
        .single();
      if (error) throw error;
      return { criado: resumoCartao(criado) };
    },
  },
  {
    name: "kanban_editar",
    title: "Editar ou mover cartão",
    description:
      "Altera um cartão do Kanban (use cartao_id de kanban_consultar). Mande só o que muda. Para mover de coluna (ex.: concluir), mande 'coluna' — ele vai para o fim da coluna nova.",
    inputSchema: {
      type: "object",
      properties: {
        cartao_id: { type: "string" },
        titulo: { type: "string" },
        descricao: { type: "string" },
        coluna: { type: "string", enum: COLUNAS_KANBAN },
        prioridade: { type: "string", enum: PRIORIDADES_KANBAN },
        prazo: { type: "string", description: "AAAA-MM-DD; vazio tira o prazo." },
        escopo: { type: "string", enum: ESCOPOS },
        prato: PRATO_PROP,
      },
      required: ["cartao_id"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false },
    run: async (a, { db }) => {
      const id = texto(a.cartao_id, "cartao_id", true)!;
      const { data: antes, error: e1 } = await db
        .from("kanban_cartoes")
        .select("*")
        .eq("id", id)
        .maybeSingle();
      if (e1) throw e1;
      if (!antes) throw new Erro("Cartão não encontrado.");
      const agora = new Date().toISOString();
      const c: Record<string, unknown> = {};
      if ("titulo" in a) c.titulo = texto(a.titulo, "titulo", true);
      if ("descricao" in a) c.descricao = texto(a.descricao, "descricao");
      if ("prioridade" in a) c.prioridade = umDe(a.prioridade, "prioridade", PRIORIDADES_KANBAN);
      if ("prazo" in a) c.prazo = a.prazo ? data(a.prazo, "prazo") : null;
      if ("escopo" in a) c.escopo = umDe(a.escopo, "escopo", ESCOPOS);
      if ("prato" in a) c.prato_id = await resolverPrato(db, a.prato);
      if ("coluna" in a) {
        const coluna = umDe(a.coluna, "coluna", COLUNAS_KANBAN);
        if (coluna !== antes.coluna) {
          c.coluna = coluna;
          c.ordem = await proximaOrdemKanban(db, coluna);
          c.movido_em = agora;
          c.concluido_em = coluna === "concluido" ? agora : null;
        }
      }
      if (Object.keys(c).length === 0) throw new Erro("Nada para alterar.");
      const { data: depois, error } = await db
        .from("kanban_cartoes")
        .update({ ...c, updated_at: agora })
        .eq("id", id)
        .select("*")
        .single();
      if (error) throw error;
      return { atualizado: resumoCartao(depois) };
    },
  },

  // ------------------------------------------------------------ Prioridades
  {
    name: "prioridades_consultar",
    title: "Consultar prioridades",
    description:
      "Lista as Prioridades (vermelho = urgente, amarelo = médio, verde = tranquilo), na ordem do app. Por padrão só as em aberto.",
    inputSchema: {
      type: "object",
      properties: {
        escopo: { type: "string", enum: ESCOPOS },
        incluir_concluidas: { type: "boolean" },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
    run: async (a, { db }) => {
      let q = db.from("prioridades").select("*");
      if (a.escopo) q = q.eq("escopo", umDe(a.escopo, "escopo", ESCOPOS));
      if (a.incluir_concluidas !== true) q = q.eq("concluida", false);
      const { data: linhas, error } = await q.order("ordem", { ascending: true });
      if (error) throw error;
      const lista = (linhas ?? []).sort(
        (x, y) =>
          Number(x.concluida) - Number(y.concluida) ||
          CORES_PRIORIDADE.indexOf(x.cor) - CORES_PRIORIDADE.indexOf(y.cor) ||
          x.ordem - y.ordem,
      );
      return { total: lista.length, prioridades: lista.map(resumoPrioridade) };
    },
  },
  {
    name: "prioridades_criar",
    title: "Criar prioridade",
    description:
      "Cria um item em Prioridades. Cor: vermelho (urgente), amarelo (médio, padrão) ou verde (tranquilo). Escopo padrão: profissional.",
    inputSchema: {
      type: "object",
      properties: {
        titulo: { type: "string" },
        descricao: { type: "string" },
        cor: { type: "string", enum: CORES_PRIORIDADE },
        escopo: { type: "string", enum: ESCOPOS },
        prato: PRATO_PROP,
      },
      required: ["titulo"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false },
    run: async (a, { db }) => {
      const cor = a.cor ? umDe(a.cor, "cor", CORES_PRIORIDADE) : "amarelo";
      const { data: criada, error } = await db
        .from("prioridades")
        .insert({
          titulo: texto(a.titulo, "titulo", true),
          descricao: texto(a.descricao, "descricao"),
          cor,
          escopo: a.escopo ? umDe(a.escopo, "escopo", ESCOPOS) : "profissional",
          prato_id: "prato" in a ? await resolverPrato(db, a.prato) : null,
          concluida: false,
          ordem: await proximaOrdemPrioridade(db, cor),
        })
        .select("*")
        .single();
      if (error) throw error;
      return { criada: resumoPrioridade(criada) };
    },
  },
  {
    name: "prioridades_editar",
    title: "Editar ou concluir prioridade",
    description:
      "Altera uma prioridade (use prioridade_id de prioridades_consultar): título, descrição, cor, escopo ou concluida (true conclui, false reabre). Mande só o que muda.",
    inputSchema: {
      type: "object",
      properties: {
        prioridade_id: { type: "string" },
        titulo: { type: "string" },
        descricao: { type: "string" },
        cor: { type: "string", enum: CORES_PRIORIDADE },
        escopo: { type: "string", enum: ESCOPOS },
        prato: PRATO_PROP,
        concluida: { type: "boolean" },
      },
      required: ["prioridade_id"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    run: async (a, { db }) => {
      const id = texto(a.prioridade_id, "prioridade_id", true)!;
      const { data: antes, error: e1 } = await db
        .from("prioridades")
        .select("*")
        .eq("id", id)
        .maybeSingle();
      if (e1) throw e1;
      if (!antes) throw new Erro("Prioridade não encontrada.");
      const c: Record<string, unknown> = {};
      if ("titulo" in a) c.titulo = texto(a.titulo, "titulo", true);
      if ("descricao" in a) c.descricao = texto(a.descricao, "descricao");
      if ("escopo" in a) c.escopo = umDe(a.escopo, "escopo", ESCOPOS);
      if ("concluida" in a) c.concluida = a.concluida === true;
      if ("prato" in a) c.prato_id = await resolverPrato(db, a.prato);
      if ("cor" in a) {
        const cor = umDe(a.cor, "cor", CORES_PRIORIDADE);
        if (cor !== antes.cor) {
          c.cor = cor;
          c.ordem = await proximaOrdemPrioridade(db, cor);
        }
      }
      if (Object.keys(c).length === 0) throw new Erro("Nada para alterar.");
      const { data: depois, error } = await db
        .from("prioridades")
        .update({ ...c, updated_at: new Date().toISOString() })
        .eq("id", id)
        .select("*")
        .single();
      if (error) throw error;
      return { atualizada: resumoPrioridade(depois) };
    },
  },

  // ------------------------------------------------------------ Linha do Tempo
  {
    name: "linha_consultar",
    title: "Consultar Linha do Tempo",
    description:
      "Lista as fases (divisões da história, com subfases) e os fatos da Linha do Tempo em ordem cronológica, cada fato com a fase em que cai. Filtre por trecho de texto e/ou por fase.",
    inputSchema: {
      type: "object",
      properties: {
        busca: { type: "string", description: "Trecho do título ou da descrição do fato." },
        fase: { type: "string", description: "Nome (ou parte) de uma fase, ex.: Idade Média." },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
    run: async (a, { db }) => {
      const busca = texto(a.busca, "busca")?.toLowerCase() ?? null;
      const filtroFase = texto(a.fase, "fase")?.toLowerCase() ?? null;
      const [{ data: f1, error: e1 }, { data: f2, error: e2 }] = await Promise.all([
        db.from("linha_periodos").select("*"),
        db.from("linha_eventos").select("*").order("ano", { ascending: true }),
      ]);
      if (e1) throw e1;
      if (e2) throw e2;
      const fases = (f1 ?? []) as Fase[];
      const porId = Object.fromEntries(fases.map((p) => [p.id, p]));
      const fatos = ((f2 ?? []) as Fato[])
        .map((f) => ({ f, fase: faseDoAno(f.ano, fases) }))
        .filter(
          ({ f, fase }) =>
            tem(busca, f.titulo, f.descricao) &&
            (!filtroFase || fase.toLowerCase().includes(filtroFase)),
        );
      return {
        fases: fases
          .map((p) => ({
            caminho: caminhoFase(p, porId).join(" › "),
            de: p.inicio == null ? "início dos tempos" : fmtAno(p.inicio, null),
            ate: p.fim == null ? "hoje" : fmtAno(p.fim, null),
            observacoes: p.descricao ?? undefined,
            inicio: p.inicio,
          }))
          .sort((x, y) => (x.inicio ?? -Infinity) - (y.inicio ?? -Infinity))
          .map(({ inicio: _, ...p }) => p),
        total_fatos: fatos.length,
        fatos: fatos.slice(0, 200).map(({ f, fase }) => ({
          fato_id: f.id,
          titulo: f.titulo,
          quando: quandoFato(f),
          fase,
          descricao: f.descricao ?? undefined,
        })),
      };
    },
  },
  {
    name: "linha_adicionar_fato",
    title: "Adicionar fato à Linha do Tempo",
    description:
      "Registra um fato histórico. A data é 'valor' + 'unidade': milhoes (milhões de anos atrás, ex.: 66), mil (mil anos atrás, ex.: 300), ac (antes de Cristo, ex.: 3500) ou dc (depois de Cristo, ex.: 1789). Para um período com duração, mande também valor_fim/unidade_fim; para algo que continua até hoje, ate_hoje=true. A fase é deduzida da data.",
    inputSchema: {
      type: "object",
      properties: {
        titulo: { type: "string" },
        descricao: { type: "string" },
        valor: { type: "number" },
        unidade: { type: "string", enum: UNIDADES },
        valor_fim: { type: "number" },
        unidade_fim: { type: "string", enum: UNIDADES },
        ate_hoje: { type: "boolean" },
      },
      required: ["titulo", "valor", "unidade"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false },
    run: async (a, { db }) => {
      const c = camposFato(a);
      if (c.ano_fim != null && (c.ano_fim as number) <= (c.ano as number))
        throw new Erro("O fim precisa ser depois do início.");
      const { data: criado, error } = await db.from("linha_eventos").insert(c).select("*").single();
      if (error) throw error;
      const { data: fases } = await db.from("linha_periodos").select("*");
      const f = criado as Fato;
      return {
        criado: {
          fato_id: f.id,
          titulo: f.titulo,
          quando: quandoFato(f),
          fase: faseDoAno(f.ano, (fases ?? []) as Fase[]),
        },
      };
    },
  },
  {
    name: "linha_editar_fato",
    title: "Editar fato da Linha do Tempo",
    description:
      "Altera um fato (use fato_id de linha_consultar). Mande só o que muda; datas vão sempre em par valor+unidade (ou valor_fim+unidade_fim; valor_fim nulo tira o fim).",
    inputSchema: {
      type: "object",
      properties: {
        fato_id: { type: "string" },
        titulo: { type: "string" },
        descricao: { type: "string" },
        valor: { type: "number" },
        unidade: { type: "string", enum: UNIDADES },
        valor_fim: { type: ["number", "null"] },
        unidade_fim: { type: "string", enum: UNIDADES },
        ate_hoje: { type: "boolean" },
      },
      required: ["fato_id"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    run: async (a, { db }) => {
      const id = texto(a.fato_id, "fato_id", true)!;
      const { data: antes, error: e1 } = await db
        .from("linha_eventos")
        .select("*")
        .eq("id", id)
        .maybeSingle();
      if (e1) throw e1;
      if (!antes) throw new Erro("Fato não encontrado.");
      const { fato_id: _, ...resto } = a;
      const c = camposFato(resto);
      if (Object.keys(c).length === 0) throw new Erro("Nada para alterar.");
      const final = { ...(antes as Fato), ...c } as Fato;
      if (c.ano_fim != null && final.ate_hoje && !("ate_hoje" in c)) c.ate_hoje = false;
      if (final.ano_fim != null && final.ano_fim <= final.ano && !c.ate_hoje)
        throw new Erro("O fim precisa ser depois do início.");
      const { data: depois, error } = await db
        .from("linha_eventos")
        .update({ ...c, updated_at: new Date().toISOString() })
        .eq("id", id)
        .select("*")
        .single();
      if (error) throw error;
      const f = depois as Fato;
      return { atualizado: { fato_id: f.id, titulo: f.titulo, quando: quandoFato(f) } };
    },
  },

  // ------------------------------------------------------------ Vocabulário
  {
    name: "vocabulario_consultar",
    title: "Consultar vocabulário",
    description:
      "Lista palavras do Vocabulário (mais recentes primeiro), com filtro por trecho e por idioma. Use também para saber o nome exato dos idiomas já usados.",
    inputSchema: {
      type: "object",
      properties: {
        busca: { type: "string", description: "Trecho do termo, tradução, exemplo ou antônimo." },
        idioma: { type: "string" },
        limite: { type: "integer", minimum: 1, maximum: 200, description: "Padrão 30." },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
    run: async (a, { db }) => {
      const busca = texto(a.busca, "busca")?.toLowerCase() ?? null;
      const idioma = texto(a.idioma, "idioma")?.toLowerCase() ?? null;
      const limite = a.limite == null ? 30 : inteiro(a.limite, "limite", 1, 200);
      const { data: linhas, error } = await db
        .from("vocabulario")
        .select("*")
        .order("data", { ascending: false })
        .order("created_at", { ascending: false });
      if (error) throw error;
      const todas = linhas ?? [];
      const lista = todas.filter(
        (v) =>
          (!idioma || v.idioma.toLowerCase() === idioma) &&
          tem(busca, v.termo, v.traducao, v.exemplo, v.antonimo),
      );
      return {
        idiomas: [...new Set(todas.map((v) => v.idioma))],
        total_no_vocabulario: todas.length,
        encontradas: lista.length,
        palavras: lista.slice(0, limite).map(resumoPalavra),
      };
    },
  },
  {
    name: "vocabulario_adicionar",
    title: "Adicionar palavra ao vocabulário",
    description:
      "Adiciona uma palavra/expressão ao Vocabulário (data de hoje). Use o mesmo nome de idioma já cadastrado (veja vocabulario_consultar). Se a palavra já existir, não duplica — avisa e devolve a existente.",
    inputSchema: {
      type: "object",
      properties: {
        termo: { type: "string" },
        traducao: { type: "string" },
        idioma: { type: "string", description: "Ex.: Inglês. Padrão: Geral." },
        classe: { type: "string", enum: CLASSES, description: "Classe gramatical." },
        exemplo: {
          type: "string",
          description: "Frase(s) de exemplo — mais de uma, separe por quebra de linha (\\n).",
        },
        antonimo: { type: "string" },
        dificuldade: {
          type: "string",
          enum: DIFICULDADES,
          description: "verde fácil, amarelo médio (padrão), vermelho difícil.",
        },
      },
      required: ["termo", "traducao"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false },
    run: async (a, { db }) => {
      const termo = texto(a.termo, "termo", true)!;
      const idioma = texto(a.idioma, "idioma") ?? "Geral";
      const { data: iguais, error: e1 } = await db
        .from("vocabulario")
        .select("*")
        .ilike("termo", termo.replace(/[%_\\]/g, "\\$&"))
        .ilike("idioma", idioma.replace(/[%_\\]/g, "\\$&"))
        .limit(1);
      if (e1) throw e1;
      if (iguais?.length)
        return {
          aviso: "Essa palavra já está no vocabulário.",
          existente: resumoPalavra(iguais[0]),
        };
      const { data: criada, error } = await db
        .from("vocabulario")
        .insert({
          termo,
          traducao: texto(a.traducao, "traducao", true),
          idioma,
          classe_gramatical: a.classe ? umDe(a.classe, "classe", CLASSES) : null,
          exemplo: texto(a.exemplo, "exemplo"),
          antonimo: texto(a.antonimo, "antonimo"),
          dificuldade: a.dificuldade ? umDe(a.dificuldade, "dificuldade", DIFICULDADES) : "amarelo",
          data: hoje(),
        })
        .select("*")
        .single();
      if (error) throw error;
      return { criada: resumoPalavra(criada) };
    },
  },
  {
    name: "vocabulario_editar",
    title: "Editar palavra do vocabulário",
    description:
      "Altera uma palavra (use palavra_id de vocabulario_consultar): tradução, exemplo, antônimo, classe, idioma, dificuldade ou o próprio termo. Mande só o que muda.",
    inputSchema: {
      type: "object",
      properties: {
        palavra_id: { type: "string" },
        termo: { type: "string" },
        traducao: { type: "string" },
        idioma: { type: "string" },
        classe: { type: "string", enum: CLASSES },
        exemplo: { type: "string" },
        antonimo: { type: "string" },
        dificuldade: { type: "string", enum: DIFICULDADES },
      },
      required: ["palavra_id"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    run: async (a, { db }) => {
      const id = texto(a.palavra_id, "palavra_id", true)!;
      const c: Record<string, unknown> = {};
      if ("termo" in a) c.termo = texto(a.termo, "termo", true);
      if ("traducao" in a) c.traducao = texto(a.traducao, "traducao", true);
      if ("idioma" in a) c.idioma = texto(a.idioma, "idioma") ?? "Geral";
      if ("classe" in a) c.classe_gramatical = a.classe ? umDe(a.classe, "classe", CLASSES) : null;
      if ("exemplo" in a) c.exemplo = texto(a.exemplo, "exemplo");
      if ("antonimo" in a) c.antonimo = texto(a.antonimo, "antonimo");
      if ("dificuldade" in a) c.dificuldade = umDe(a.dificuldade, "dificuldade", DIFICULDADES);
      if (Object.keys(c).length === 0) throw new Erro("Nada para alterar.");
      const { data: depois, error } = await db
        .from("vocabulario")
        .update(c)
        .eq("id", id)
        .select("*")
        .maybeSingle();
      if (error) throw error;
      if (!depois) throw new Erro("Palavra não encontrada.");
      return { atualizada: resumoPalavra(depois) };
    },
  },

  // ------------------------------------------------------------ Hidratação
  {
    name: "agua_consultar",
    title: "Consultar hidratação",
    description:
      "Quanto de água o usuário bebeu, comparado com a meta. Sem argumentos = hoje, com cada registro e horário. Com 'dias' (até 30), um resumo por dia terminando hoje.",
    inputSchema: {
      type: "object",
      properties: {
        data: { type: "string", description: "AAAA-MM-DD (padrão: hoje)." },
        dias: { type: "integer", minimum: 1, maximum: 30 },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
    run: async (a, { db }) => {
      const ate = a.data ? data(a.data, "data") : hoje();
      const dias = a.dias == null ? 1 : inteiro(a.dias, "dias", 1, 30);
      const de = addDias(ate, -(dias - 1));
      const { data: registros, error } = await db
        .from("agua_registros")
        .select("quantidade_ml, registrado_em")
        .gte("registrado_em", limitesDoDia(de).de)
        .lt("registrado_em", limitesDoDia(ate).ate)
        .order("registrado_em", { ascending: true });
      if (error) throw error;
      const { data: metas, error: e2 } = await db
        .from("agua_metas")
        .select("quantidade_ml, vigente_desde")
        .lte("vigente_desde", ate)
        .order("vigente_desde", { ascending: true });
      if (e2) throw e2;
      const metaEm = (dia: string) => {
        let m: number | null = null;
        for (const x of metas ?? []) if (x.vigente_desde <= dia) m = x.quantidade_ml;
        return m;
      };
      const porDia: {
        data: string;
        dia_da_semana: string;
        total_ml: number;
        meta_ml: number | null;
      }[] = [];
      for (let d = de; d <= ate; d = addDias(d, 1)) {
        const total = (registros ?? [])
          .filter((r) => diaLocal(r.registrado_em) === d)
          .reduce((s, r) => s + r.quantidade_ml, 0);
        porDia.push({
          data: d,
          dia_da_semana: diaDaSemana(d),
          total_ml: total,
          meta_ml: metaEm(d),
        });
      }
      if (dias === 1)
        return {
          ...porDia[0],
          falta_ml: porDia[0].meta_ml
            ? Math.max(0, porDia[0].meta_ml - porDia[0].total_ml)
            : undefined,
          registros: (registros ?? []).map((r) => ({
            hora: horaLocal(r.registrado_em),
            ml: r.quantidade_ml,
          })),
        };
      return {
        dias: porDia,
        dias_que_bateram_a_meta: porDia.filter((d) => d.meta_ml && d.total_ml >= d.meta_ml).length,
      };
    },
  },
  {
    name: "agua_registrar",
    title: "Registrar água",
    description:
      "Registra água bebida agora (em ml; ex.: um copo = 250, uma garrafa = 500). Devolve o total do dia e quanto falta para a meta.",
    inputSchema: {
      type: "object",
      properties: { quantidade_ml: { type: "integer", minimum: 1, maximum: 3000 } },
      required: ["quantidade_ml"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false },
    run: async (a, { db }) => {
      const ml = inteiro(a.quantidade_ml, "quantidade_ml", 1, 3000);
      const { error } = await db.from("agua_registros").insert({ quantidade_ml: ml });
      if (error) throw error;
      const dia = hoje();
      const { data: registros, error: e2 } = await db
        .from("agua_registros")
        .select("quantidade_ml")
        .gte("registrado_em", limitesDoDia(dia).de)
        .lt("registrado_em", limitesDoDia(dia).ate);
      if (e2) throw e2;
      const total = (registros ?? []).reduce((s, r) => s + r.quantidade_ml, 0);
      const meta = await metaAguaEm(db, dia);
      return {
        registrado_ml: ml,
        total_hoje_ml: total,
        meta_ml: meta,
        falta_ml: meta ? Math.max(0, meta - total) : undefined,
        bateu_a_meta: meta ? total >= meta : undefined,
      };
    },
  },

  // ------------------------------------------------------------ Saúde (pulseira)
  {
    name: "saude_consultar",
    title: "Consultar saúde (passos, batimento e sono)",
    description:
      "Dados do Saúde, vindos da pulseira: passos, batimento em repouso e sono (horas dormidas, que horas pegou no sono e acordou). O sono é do dia em que ACORDOU. 'origem' do sono: 'pulseira' ou 'manual' (anotado pelo Claude numa noite sem pulseira). Sem argumentos = hoje; com 'dias' (até 30), um resumo por dia terminando na data, com a média de sono das noites que têm dado.",
    inputSchema: {
      type: "object",
      properties: {
        data: { type: "string", description: "AAAA-MM-DD (padrão: hoje)." },
        dias: { type: "integer", minimum: 1, maximum: 30 },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
    run: async (a, { db }) => {
      const ate = a.data ? data(a.data, "data") : hoje();
      const dias = a.dias == null ? 1 : inteiro(a.dias, "dias", 1, 30);
      const de = addDias(ate, -(dias - 1));
      const { data: linhas, error } = await db
        .from("google_health_dados")
        .select(
          "data, passos, frequencia_repouso, sono_minutos, sono_inicio, sono_fim, sono_origem",
        )
        .gte("data", de)
        .lte("data", ate)
        .order("data", { ascending: true });
      if (error) throw error;
      const porData = new Map((linhas ?? []).map((l) => [l.data, l]));
      const resumo: Record<string, unknown>[] = [];
      for (let d = de; d <= ate; d = addDias(d, 1)) {
        const l = porData.get(d);
        resumo.push({
          data: d,
          dia_da_semana: diaDaSemana(d),
          passos: l?.passos ?? null,
          batimento_repouso: l?.frequencia_repouso ?? null,
          sono:
            l?.sono_minutos != null
              ? {
                  horas: `${Math.floor(l.sono_minutos / 60)}h${String(l.sono_minutos % 60).padStart(2, "0")}`,
                  minutos: l.sono_minutos,
                  pegou_no_sono: l.sono_inicio ? horaLocal(l.sono_inicio) : null,
                  acordou: l.sono_fim ? horaLocal(l.sono_fim) : null,
                  origem: l.sono_origem ?? "pulseira",
                }
              : null,
        });
      }
      if (dias === 1) return resumo[0];
      const noites = (linhas ?? []).filter((l) => l.sono_minutos != null);
      const media = noites.length
        ? Math.round(noites.reduce((s, l) => s + l.sono_minutos!, 0) / noites.length)
        : null;
      return {
        dias: resumo,
        noites_com_sono: noites.length,
        noites_sem_sono: dias - noites.length,
        media_sono_minutos: media,
      };
    },
  },
  {
    name: "sono_registrar",
    title: "Anotar sono (noite sem pulseira)",
    description:
      "Anota no Saúde o sono de uma noite em que o usuário dormiu SEM a pulseira, a partir do que ele contou: horário em que dormiu e em que acordou (HH:MM). 'data' é o dia em que ACORDOU (padrão: hoje); se 'dormiu' for depois de 'acordou', entende que dormiu na véspera. Não mexe em noite que a pulseira já gravou; uma noite anotada à mão pode ser corrigida chamando de novo. Se a pulseira trouxer essa noite depois, ela vale.",
    inputSchema: {
      type: "object",
      properties: {
        dormiu: { type: "string", description: "HH:MM em que pegou no sono." },
        acordou: { type: "string", description: "HH:MM em que acordou." },
        data: { type: "string", description: "AAAA-MM-DD do dia em que acordou (padrão: hoje)." },
      },
      required: ["dormiu", "acordou"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false },
    run: async (a, { db }) => {
      const dia = a.data ? data(a.data, "data") : hoje();
      const dormiu = hora(a.dormiu, "dormiu");
      const acordou = hora(a.acordou, "acordou");
      if (dia > hoje()) throw new Erro("Não dá pra anotar sono de um dia que ainda não chegou.");
      const diaDormiu = dormiu > acordou ? addDias(dia, -1) : dia;
      const inicio = new Date(`${diaDormiu}T${dormiu}:00-03:00`);
      const fim = new Date(`${dia}T${acordou}:00-03:00`);
      const minutos = Math.round((fim.getTime() - inicio.getTime()) / 60000);
      if (minutos <= 0 || minutos > 16 * 60)
        throw new Erro(
          "Os horários não fecham uma noite de sono (precisa ficar entre 0 e 16 horas).",
        );
      if (fim.getTime() > Date.now()) throw new Erro("O horário de acordar ainda não chegou.");

      const { data: existente, error: e1 } = await db
        .from("google_health_dados")
        .select("sono_minutos, sono_inicio, sono_fim, sono_origem")
        .eq("data", dia)
        .maybeSingle();
      if (e1) throw e1;
      if (existente?.sono_minutos != null && existente.sono_origem !== "manual")
        return {
          gravado: false,
          motivo: "A pulseira já gravou o sono dessa noite; ela vale e não foi alterada.",
          sono_da_pulseira: {
            minutos: existente.sono_minutos,
            pegou_no_sono: existente.sono_inicio ? horaLocal(existente.sono_inicio) : null,
            acordou: existente.sono_fim ? horaLocal(existente.sono_fim) : null,
          },
        };

      // Upsert só com as colunas do sono: passos e batimento do dia ficam como estão.
      const { error } = await db.from("google_health_dados").upsert(
        {
          data: dia,
          sono_minutos: minutos,
          sono_inicio: inicio.toISOString(),
          sono_fim: fim.toISOString(),
          sono_fases: null,
          sono_origem: "manual",
        },
        { onConflict: "user_id,data" },
      );
      if (error) throw error;
      return {
        gravado: true,
        corrigiu_anotacao_anterior: existente?.sono_origem === "manual",
        data: dia,
        dormiu: `${diaDormiu} ${dormiu}`,
        acordou: `${dia} ${acordou}`,
        horas: `${Math.floor(minutos / 60)}h${String(minutos % 60).padStart(2, "0")}`,
        minutos,
      };
    },
  },

  // ------------------------------------------------------------ Livros
  {
    name: "livros_consultar",
    title: "Consultar livros",
    description:
      "Lista os livros (título, autor, páginas lidas no total, nota média, última leitura). Com 'busca' ou 'livro_id' de um livro só, traz também as leituras registradas dele (anotações, páginas, nota).",
    inputSchema: {
      type: "object",
      properties: {
        busca: { type: "string", description: "Trecho do título ou do autor." },
        livro_id: { type: "string" },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
    run: async (a, { db }) => {
      const busca = texto(a.busca, "busca")?.toLowerCase() ?? null;
      const id = texto(a.livro_id, "livro_id");
      const [{ data: livros, error: e1 }, { data: entradas, error: e2 }] = await Promise.all([
        db
          .from("livros")
          .select("id, titulo, autor, data")
          .order("data", { ascending: false })
          .order("created_at", { ascending: false }),
        db
          .from("livros_entradas")
          .select("id, livro_id, data, anotacoes, nota, paginas")
          .order("data", { ascending: false })
          .order("created_at", { ascending: false }),
      ]);
      if (e1) throw e1;
      if (e2) throw e2;
      const lista = (livros ?? []).filter(
        (l) => (!id || l.id === id) && tem(busca, l.titulo, l.autor),
      );
      const detalhar = lista.length === 1 && (busca || id);
      // Resumo só no detalhe, em consulta à parte: se a coluna ainda não
      // existir no banco, a consulta de livros segue funcionando.
      let resumo: string | null | undefined;
      if (detalhar) {
        const { data: r } = await db
          .from("livros")
          .select("resumo")
          .eq("id", lista[0].id)
          .maybeSingle();
        resumo = (r as { resumo?: string | null } | null)?.resumo ?? null;
      }
      return {
        total: lista.length,
        livros: lista.map((l) => {
          const leituras = (entradas ?? []).filter((e) => e.livro_id === l.id);
          const notas = leituras.map((e) => e.nota).filter((n) => n != null) as number[];
          return {
            livro_id: l.id,
            titulo: l.titulo,
            autor: l.autor,
            cadastrado_em: l.data,
            leituras_registradas: leituras.length,
            paginas_lidas: leituras.reduce((s, e) => s + (e.paginas ?? 0), 0),
            nota_media: notas.length
              ? Math.round((notas.reduce((s, n) => s + n, 0) / notas.length) * 10) / 10
              : null,
            ultima_leitura: leituras[0]?.data ?? null,
            resumo: detalhar ? resumo : undefined,
            leituras: detalhar
              ? leituras.slice(0, 30).map(({ id: entradaId, livro_id: _, ...e }) => ({
                  leitura_id: entradaId,
                  ...e,
                }))
              : undefined,
          };
        }),
      };
    },
  },
  {
    name: "livros_adicionar",
    title: "Adicionar livro",
    description:
      "Cadastra um livro novo (título e autor). Se já existir um com o mesmo título, não duplica — devolve o existente.",
    inputSchema: {
      type: "object",
      properties: { titulo: { type: "string" }, autor: { type: "string" } },
      required: ["titulo"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false },
    run: async (a, { db }) => {
      const titulo = texto(a.titulo, "titulo", true)!;
      const { data: iguais, error: e1 } = await db
        .from("livros")
        .select("id, titulo, autor")
        .ilike("titulo", titulo.replace(/[%_\\]/g, "\\$&"))
        .limit(1);
      if (e1) throw e1;
      if (iguais?.length)
        return {
          aviso: "Esse livro já está cadastrado.",
          existente: { livro_id: iguais[0].id, titulo: iguais[0].titulo, autor: iguais[0].autor },
        };
      const { data: criado, error } = await db
        .from("livros")
        .insert({ titulo, autor: texto(a.autor, "autor"), data: hoje() })
        .select("id, titulo, autor")
        .single();
      if (error) throw error;
      return { criado: { livro_id: criado.id, titulo: criado.titulo, autor: criado.autor } };
    },
  },
  {
    name: "livros_editar",
    title: "Editar livro",
    description: "Corrige título ou autor de um livro (use livro_id de livros_consultar).",
    inputSchema: {
      type: "object",
      properties: {
        livro_id: { type: "string" },
        titulo: { type: "string" },
        autor: { type: "string" },
      },
      required: ["livro_id"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    run: async (a, { db }) => {
      const id = texto(a.livro_id, "livro_id", true)!;
      const c: Record<string, unknown> = {};
      if ("titulo" in a) c.titulo = texto(a.titulo, "titulo", true);
      if ("autor" in a) c.autor = texto(a.autor, "autor");
      if (Object.keys(c).length === 0) throw new Erro("Nada para alterar.");
      const { data: depois, error } = await db
        .from("livros")
        .update(c)
        .eq("id", id)
        .select("id, titulo, autor")
        .maybeSingle();
      if (error) throw error;
      if (!depois) throw new Erro("Livro não encontrado.");
      return { atualizado: { livro_id: depois.id, titulo: depois.titulo, autor: depois.autor } };
    },
  },
  {
    name: "livros_atualizar_resumo",
    title: "Atualizar resumo do livro",
    description:
      "Grava o 'Resumo do livro', um texto só por livro, aberto no app para o usuário reler os conceitos: ideias principais, exemplos e as ações que ele decidiu tomar. É diferente das leituras do dia (livros_registrar_leitura). Mande o texto COMPLETO e atualizado: ele substitui o anterior, que volta na resposta. Antes, leia o atual em livros_consultar com livro_id e mantenha o que continua valendo. Texto organizado por partes/capítulos, em tópicos curtos e linguagem simples.",
    inputSchema: {
      type: "object",
      properties: {
        livro_id: { type: "string" },
        resumo: { type: "string", description: "Texto completo do resumo." },
      },
      required: ["livro_id", "resumo"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    run: async (a, { db }) => {
      const id = texto(a.livro_id, "livro_id", true)!;
      const resumo = texto(a.resumo, "resumo", true)!;
      const { data: antes, error: e1 } = await db
        .from("livros")
        .select("id, titulo, resumo")
        .eq("id", id)
        .maybeSingle();
      if (e1) throw e1;
      if (!antes) throw new Erro("Livro não encontrado.");
      const { error } = await db.from("livros").update({ resumo }).eq("id", id);
      if (error) throw error;
      return {
        atualizado: true,
        livro: antes.titulo,
        caracteres: resumo.length,
        resumo_anterior: antes.resumo ?? null,
      };
    },
  },
  {
    name: "livros_registrar_leitura",
    title: "Registrar leitura",
    description:
      "Registra uma sessão de leitura de um livro (padrão: hoje): anotações/resumo do que leu, páginas lidas e nota de 1 a 5. Escreva as anotações fiéis ao que o usuário disse. Se o livro ainda não existir, cadastre antes com livros_adicionar.",
    inputSchema: {
      type: "object",
      properties: {
        livro_id: { type: "string" },
        anotacoes: { type: "string" },
        paginas: { type: "integer", minimum: 0, maximum: 5000, description: "Páginas lidas." },
        nota: { type: "integer", minimum: 1, maximum: 5, description: "Só se o usuário disser." },
        data: { type: "string", description: "AAAA-MM-DD (não pode ser no futuro)." },
      },
      required: ["livro_id"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false },
    run: async (a, { db }) => {
      const id = texto(a.livro_id, "livro_id", true)!;
      const dia = a.data ? data(a.data, "data") : hoje();
      if (dia > hoje()) throw new Erro("Não dá para registrar leitura num dia futuro.");
      const anotacoes = texto(a.anotacoes, "anotacoes");
      const paginas = a.paginas == null ? null : inteiro(a.paginas, "paginas", 0, 5000);
      const nota = escala(a.nota, "nota");
      if (!anotacoes && paginas == null && nota == null)
        throw new Erro("Informe ao menos anotações, páginas ou nota.");
      const { data: livro, error: e1 } = await db
        .from("livros")
        .select("id, titulo")
        .eq("id", id)
        .maybeSingle();
      if (e1) throw e1;
      if (!livro) throw new Erro("Livro não encontrado.");
      const { data: criada, error } = await db
        .from("livros_entradas")
        .insert({ livro_id: id, data: dia, anotacoes, paginas, nota })
        .select("id, data")
        .single();
      if (error) throw error;
      return { registrada: { leitura_id: criada.id, livro: livro.titulo, data: criada.data } };
    },
  },
  {
    name: "livros_complementar_leitura",
    title: "Complementar leitura",
    description:
      "Acrescenta texto às anotações de uma leitura já registrada (use leitura_id de livros_consultar) e/ou ajusta páginas e nota. Nunca apaga o que já estava escrito.",
    inputSchema: {
      type: "object",
      properties: {
        leitura_id: { type: "string" },
        acrescentar: { type: "string" },
        paginas: { type: "integer", minimum: 0, maximum: 5000 },
        nota: { type: "integer", minimum: 1, maximum: 5 },
      },
      required: ["leitura_id"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false },
    run: async (a, { db }) => {
      const id = texto(a.leitura_id, "leitura_id", true)!;
      const { data: atual, error: e1 } = await db
        .from("livros_entradas")
        .select("id, data, anotacoes")
        .eq("id", id)
        .maybeSingle();
      if (e1) throw e1;
      if (!atual) throw new Erro("Leitura não encontrada.");
      const c: Record<string, unknown> = {};
      const extra = texto(a.acrescentar, "acrescentar");
      if (extra) c.anotacoes = atual.anotacoes ? `${atual.anotacoes.trimEnd()}\n\n${extra}` : extra;
      if ("paginas" in a) c.paginas = inteiro(a.paginas, "paginas", 0, 5000);
      if ("nota" in a) c.nota = escala(a.nota, "nota");
      if (Object.keys(c).length === 0) throw new Erro("Nada para alterar.");
      const { error } = await db.from("livros_entradas").update(c).eq("id", id);
      if (error) throw error;
      return { atualizada: { leitura_id: id, data: atual.data, campos: Object.keys(c) } };
    },
  },

  // ------------------------------------------------------------ Rotina do Dia
  {
    name: "rotina_consultar",
    title: "Consultar a rotina do dia",
    description:
      "Mostra a Rotina do Dia (o roteiro fixo: horário, compromisso, etiqueta, descrição) com o status de cada item na data: cumprido, cumprido mas diferente do planejado (com o que houve e por quê), não cumprido ou sem marcação. Use para 'como está minha rotina hoje', 'o que falta da rotina', 'o que fiz diferente essa semana' (consulte dia a dia).",
    inputSchema: {
      type: "object",
      properties: { data: { type: "string", description: "AAAA-MM-DD (padrão: hoje)." } },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
    run: async (a, { db }) => {
      const dia = a.data ? data(a.data, "data") : hoje();
      const itens = await rotinaDoDia(db, dia);
      const contar = (s: string) => itens.filter((i) => i.registro?.status === s).length;
      return {
        data: dia,
        dia_da_semana: diaDaSemana(dia),
        resumo: {
          itens: itens.length,
          cumpridos: contar("feito"),
          diferentes_do_planejado: contar("diferente"),
          nao_cumpridos: contar("nao_feito"),
          sem_marcacao: itens.filter((i) => !i.registro).length,
        },
        percentual: percentualRotina(itens, dia),
        itens: itens.map(resumoItemRotina),
      };
    },
  },
  {
    name: "rotina_marcar",
    title: "Marcar item da rotina",
    description:
      "Registra como foi um item da Rotina do Dia (use item_id de rotina_consultar): 'feito' (cumpri), 'diferente' (cumpri, mas não como planejei) ou 'nao_feito' (não cumpri) — nesses dois, registre em por_que o motivo, nas palavras do usuário. Substitui a marcação anterior do item naquele dia. Pergunte o porquê se o usuário disser que fez diferente ou não fez e não explicar.",
    inputSchema: {
      type: "object",
      properties: {
        item_id: { type: "string" },
        status: { type: "string", enum: [...STATUS_ROTINA] },
        data: { type: "string", description: "AAAA-MM-DD (padrão: hoje; não pode ser futuro)." },
        por_que: { type: "string", description: "O motivo." },
        feito_as: {
          type: "string",
          description:
            "HH:MM em que o item foi feito, se o usuário disser (ex.: 'fiz o inglês às 7h10'). Sem isso: hora atual se a data é hoje; vazio em dia passado. Ignorado em 'nao_feito'.",
        },
      },
      required: ["item_id", "status"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false },
    run: async (a, { db }) => {
      const dia = a.data ? data(a.data, "data") : hoje();
      if (dia > hoje()) throw new Erro("Não dá para marcar a rotina de um dia futuro.");
      const id = texto(a.item_id, "item_id", true)!;
      const status = umDe(a.status, "status", STATUS_ROTINA);
      const item = (await rotinaDoDia(db, dia)).find((i) => i.id === id);
      if (!item) throw new Erro("Item não encontrado na rotina desse dia.");
      const feitoAs =
        status === "nao_feito"
          ? null
          : a.feito_as
            ? hora(a.feito_as, "feito_as")
            : dia === hoje()
              ? horaLocal(new Date().toISOString())
              : null;
      const { error } = await db.from("rotina_registros").upsert(
        {
          item_id: id,
          data: dia,
          status,
          o_que_houve: null,
          motivo: status === "feito" ? null : texto(a.por_que, "por_que"),
          realizado_em: feitoAs,
          origem: "claude",
        },
        { onConflict: "item_id,data" },
      );
      if (error) throw error;
      return {
        marcado: {
          item: item.titulo,
          data: dia,
          status: STATUS_ROTINA_LABEL[status],
          feito_as: feitoAs ?? undefined,
        },
      };
    },
  },

  {
    name: "rotina_marcar_pela_skill",
    title: "Marcar a rotina pela skill",
    description:
      "Chame no COMEÇO de cada uma destas skills: Notícias (noticias), Inglês (ingles), Comunicação (comunicacao), Ancord (ancord), Livros (livros), Espiritismo (espiritismo), Neurociência (neurociencia) e Reflexão do dia (reflexao). Também começa a contar o tempo na skill (e fecha a skill anterior, se estava aberta) — ao terminar, chame skill_encerrar. Marca como 'Cumpri' (hoje) os itens da Rotina do Dia ligados àquela skill — só os que estão vazios: nunca troca o que o usuário já marcou. Se 'marcados' vier com algo, confirme numa linha curta (ex.: '✓ Inglês marcado no Meu dia'); se vier vazio, não diga nada. Se a ferramenta falhar, avise numa linha e siga com a skill normalmente.",
    inputSchema: {
      type: "object",
      properties: { skill: { type: "string", enum: [...SKILLS_ROTINA] } },
      required: ["skill"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    run: async (a, { db }) => {
      const skill = umDe(a.skill, "skill", SKILLS_ROTINA);
      // Tempo na skill: abre a sessão. Se falhar, a marcação segue normal.
      try {
        await abrirSessaoSkill(db, skill);
      } catch (e) {
        console.error("abrirSessaoSkill", e);
      }
      const dia = hoje();
      const alvo = (await rotinaDoDia(db, dia)).filter((i) => i.skills?.includes(skill));
      if (alvo.length === 0) return { marcados: [], ja_estavam: [], sem_item_hoje: true };
      const vazios = alvo.filter((i) => !i.registro);
      let marcados: string[] = [];
      if (vazios.length) {
        const { data: criados, error } = await db
          .from("rotina_registros")
          .upsert(
            vazios.map((i) => ({
              item_id: i.id,
              data: dia,
              status: "feito",
              origem: "claude",
              realizado_em: horaLocal(new Date().toISOString()),
            })),
            { onConflict: "item_id,data", ignoreDuplicates: true },
          )
          .select("item_id");
        if (error) throw error;
        const ids = new Set((criados ?? []).map((c) => c.item_id));
        marcados = vazios.filter((i) => ids.has(i.id)).map((i) => i.titulo);
      }
      return {
        marcados,
        ja_estavam: alvo.filter((i) => !marcados.includes(i.titulo)).map((i) => i.titulo),
        sem_item_hoje: false,
      };
    },
  },

  {
    name: "skill_encerrar",
    title: "Encerrar o tempo da skill",
    description:
      "Chame quando uma skill (Notícias, Inglês, Comunicação, Ancord, Livros, Espiritismo, Neurociência, Reflexão) TERMINAR: o usuário se despede, diz que acabou, agradece encerrando ou muda para um assunto que não é da skill. Fecha a contagem de tempo aberta por rotina_marcar_pela_skill. Sem 'skill', fecha qualquer uma aberta. Se o usuário disser quanto durou de verdade ('durou uns 10 minutos'), passe 'minutos': o fim vira início + minutos; se a sessão de hoje dessa skill já estiver fechada, ela é corrigida. Não precisa avisar o usuário, a não ser que ele pergunte do tempo.",
    inputSchema: {
      type: "object",
      properties: {
        skill: { type: "string", enum: [...SKILLS_ROTINA] },
        minutos: {
          type: "integer",
          minimum: 1,
          maximum: 240,
          description:
            "Duração real, se o usuário disser. Sem isso: até agora (respeitando o teto da skill).",
        },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    run: async (a, { db }) => {
      const skill = a.skill ? umDe(a.skill, "skill", SKILLS_ROTINA) : undefined;
      let minutos: number | undefined;
      if (a.minutos !== undefined && a.minutos !== null) {
        minutos = Number(a.minutos);
        if (!Number.isInteger(minutos) || minutos < 1 || minutos > 240)
          throw new Erro('"minutos" precisa ser um número inteiro entre 1 e 240.');
      }
      const { fechadas, corrigida } = await fecharSessoesSkill(db, skill, minutos);
      return {
        corrigida: corrigida || undefined,
        encerradas: fechadas.map((s) => ({
          skill: SKILLS_ROTINA_LABEL[s.skill] ?? s.skill,
          inicio: horaLocal(s.inicio),
          fim: horaLocal(s.fim),
          minutos: s.minutos,
        })),
        nada_aberto: fechadas.length === 0,
      };
    },
  },

  {
    name: "skills_tempo_consultar",
    title: "Tempo em cada skill",
    description: `Quanto tempo o usuário passou em cada skill (Notícias, Inglês, Comunicação, Ancord, Livros, Espiritismo, Neurociência, Reflexão) num período: total, por skill e por dia, com cada sessão. Use para 'quanto tempo gastei no inglês esta semana', 'tempo de cada skill hoje'. Sessão ainda aberta conta até agora; esquecida aberta conta no máximo o teto da skill (Notícias 15 min, Comunicação e Reflexão 20, as outras 45). Se o usuário disser que uma sessão durou outro tempo, corrija com skill_encerrar + minutos.`,
    inputSchema: {
      type: "object",
      properties: {
        de: { type: "string", description: "AAAA-MM-DD (padrão: 6 dias antes de 'ate')." },
        ate: { type: "string", description: "AAAA-MM-DD (padrão: hoje)." },
        skill: { type: "string", enum: [...SKILLS_ROTINA] },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
    run: async (a, { db }) => {
      const ate = a.ate ? data(a.ate, "ate") : hoje();
      const de = a.de ? data(a.de, "de") : addDias(ate, -6);
      if (de > ate) throw new Erro('"de" precisa ser antes de "ate".');
      // Busca com folga de um dia em UTC e filtra pelo dia local.
      let q = db
        .from("skill_sessoes")
        .select("skill, inicio, fim")
        .gte("inicio", `${addDias(de, -1)}T00:00:00Z`)
        .lte("inicio", `${addDias(ate, 1)}T23:59:59Z`)
        .order("inicio", { ascending: true });
      if (a.skill) q = q.eq("skill", umDe(a.skill, "skill", SKILLS_ROTINA));
      const { data: linhas, error } = await q;
      if (error) throw error;
      const sessoes = (linhas ?? [])
        .map((s) => {
          const fim = s.fim ?? fimLimitado(s.inicio, s.skill);
          return {
            dia: diaLocal(s.inicio),
            skill: SKILLS_ROTINA_LABEL[s.skill] ?? s.skill,
            inicio: horaLocal(s.inicio),
            fim: horaLocal(fim),
            minutos: minutosEntre(s.inicio, fim),
            em_andamento: !s.fim || undefined,
          };
        })
        .filter((s) => s.dia >= de && s.dia <= ate);
      const porSkill: Record<string, number> = {};
      const porDia: Record<string, Record<string, number>> = {};
      for (const s of sessoes) {
        porSkill[s.skill] = (porSkill[s.skill] ?? 0) + s.minutos;
        porDia[s.dia] ??= {};
        porDia[s.dia][s.skill] = (porDia[s.dia][s.skill] ?? 0) + s.minutos;
      }
      return {
        de,
        ate,
        total_minutos: sessoes.reduce((t, s) => t + s.minutos, 0),
        por_skill: Object.entries(porSkill)
          .sort((x, y) => y[1] - x[1])
          .map(([skill, minutos]) => ({ skill, minutos })),
        por_dia: Object.entries(porDia).map(([dia, m]) => ({
          dia,
          dia_da_semana: diaDaSemana(dia),
          skills: m,
        })),
        sessoes,
        aviso:
          sessoes.length === 0
            ? "Nenhuma sessão registrada nesse período (a contagem começou em 17/12/2026)."
            : undefined,
      };
    },
  },

  // ------------------------------------------------------------ Pratos da Vida
  {
    name: "pratos_balanco",
    title: "Balanço dos Pratos da Vida",
    description:
      "Quais pratos da vida estão girando e quais estão parando numa janela de 7 dias (padrão: últimos 7 dias, terminando hoje). Vidro (Saúde, Espiritualidade, Família) não pode cair; plástico cai e levanta. Por prato: estado (🟢 ≥70%, 🟡 40–69%, 🔴 <40% ou nada feito; ⚪ sem plano), percentual, feitos/planejados, o que contou e a comparação com os 7 dias anteriores. Também lista o que ficou sem prato. Use para 'como estão meus pratos', na Revisão de domingo ou ao planejar a semana.",
    inputSchema: {
      type: "object",
      properties: {
        ate: { type: "string", description: "Último dia da janela (AAAA-MM-DD; padrão: hoje)." },
        detalhes: {
          type: "boolean",
          description: "Incluir o que contou em cada prato (padrão: true).",
        },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
    run: async (a, { db }) => {
      const ate = a.ate ? data(a.ate, "ate") : hoje();
      const de = addDias(ate, -6);
      const [atual, anterior] = await Promise.all([
        balancoPratos(db, de, ate),
        balancoPratos(db, addDias(de, -7), addDias(ate, -7)),
      ]);
      if (!atual)
        return { aviso: "Ainda não há pratos. Abra a tela Pratos da Vida no app uma vez." };
      const detalhes = a.detalhes !== false;
      return {
        de,
        ate,
        regra:
          "planejado = itens da Rotina do Dia que valiam + compromissos da Agenda (até hoje); feito = Cumpri / Cumpri mas diferente + compromissos concluídos + cartões do Kanban concluídos. Saúde soma por dia: água (meta), academia (check-in) e alimentação (dia limpo).",
        pratos: atual.pratos.map((p) => {
          const ant = anterior?.pratos.find((x) => x.prato === p.prato);
          const pa = ant?.percentual ?? null;
          return {
            ...p,
            estado: ESTADO_PRATO[p.estado],
            detalhes: detalhes ? p.detalhes : undefined,
            semana_anterior_percentual: pa,
            tendencia:
              p.percentual == null || pa == null
                ? undefined
                : p.percentual > pa
                  ? "subiu"
                  : p.percentual < pa
                    ? "caiu"
                    : "igual",
          };
        }),
        sem_prato: detalhes ? atual.sem_prato : atual.sem_prato.length,
      };
    },
  },
  {
    name: "alimentacao_registrar",
    title: "Registrar alimentação do dia",
    description:
      "Registra a alimentação do dia (Pratos da Vida / Saúde): álcool (nao, moderado, abusei) e doce (nao, uma = em uma refeição, ambas = em ambas). Pode mandar só um dos dois; o outro fica como estava. Ex.: 'álcool não, doce em uma refeição'. Dia limpo = álcool não/moderado e doce não/em uma refeição.",
    inputSchema: {
      type: "object",
      properties: {
        alcool: { type: "string", enum: [...ALCOOL] },
        doce: { type: "string", enum: [...DOCE] },
        data: { type: "string", description: "AAAA-MM-DD (padrão: hoje; não pode ser futuro)." },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    run: async (a, { db }) => {
      const dia = a.data ? data(a.data, "data") : hoje();
      if (dia > hoje()) throw new Erro("Não dá para registrar a alimentação de um dia futuro.");
      const campos: Record<string, unknown> = { data: dia };
      if (a.alcool) campos.alcool = umDe(a.alcool, "alcool", ALCOOL);
      if (a.doce) campos.doce = umDe(a.doce, "doce", DOCE);
      if (!campos.alcool && !campos.doce) throw new Erro("Informe álcool e/ou doce.");
      const { data: salvo, error } = await db
        .from("alimentacao_dias")
        .upsert(campos, { onConflict: "user_id,data" })
        .select("data, alcool, doce")
        .single();
      if (error) throw error;
      return {
        registrado: salvo,
        dia_limpo: salvo.alcool && salvo.doce ? diaLimpo(salvo) : "falta responder o outro item",
      };
    },
  },

  // ------------------------------------------------------------ Panoramas (vários módulos)
  {
    name: "panorama_do_dia",
    title: "Panorama do dia",
    description:
      "Tudo o que importa num dia, numa chamada só: compromissos da agenda (e o que ficou pendente nos últimos 7 dias), tarefas do Kanban em andamento ou com prazo vencendo, prioridades urgentes, água bebida x meta, a Rotina do Dia com o que já foi cumprido e se o diário já foi escrito. Use para 'como está meu dia', 'organiza meu dia', 'o que é mais importante hoje'.",
    inputSchema: {
      type: "object",
      properties: { data: { type: "string", description: "AAAA-MM-DD (padrão: hoje)." } },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
    run: async (a, { db }) => {
      const h = hoje();
      const dia = a.data ? data(a.data, "data") : h;
      const [agenda, atrasados, { cartoes, prioridades }, agua, diario, rotina] = await Promise.all(
        [
          compromissosEntre(db, dia, dia),
          compromissosEntre(db, addDias(dia, -7), addDias(dia, -1)),
          abertosKanbanEPrioridades(db),
          aguaPorDia(db, dia, dia),
          db.from("diario").select("id", { count: "exact", head: true }).eq("data", dia),
          rotinaDoDia(db, dia),
        ],
      );
      if (diario.error) throw diario.error;
      const limitePrazo = addDias(dia, 3);
      const comPrazo = cartoes
        .filter((c) => c.prazo && c.prazo <= limitePrazo)
        .sort((x, y) => x.prazo.localeCompare(y.prazo));
      const emAndamento = cartoes.filter(
        (c) => c.coluna === "em_processamento" && !comPrazo.includes(c),
      );
      const [ag] = agua;
      return {
        data: dia,
        dia_da_semana: diaDaSemana(dia),
        agenda: agenda.map(itemAgenda),
        agenda_pendente_dos_ultimos_7_dias: atrasados
          .filter((o) => !o.concluido && !o.evento.aniversario)
          .slice(-10)
          .map(itemAgenda),
        kanban: {
          prazo_vencido_ou_ate_3_dias: comPrazo.map((c) => ({
            ...resumoCartao(c),
            atrasado: c.prazo < dia || undefined,
          })),
          em_processamento: emAndamento.map(resumoCartao),
          quantos_a_fazer: cartoes.filter((c) => c.coluna === "a_fazer").length,
          quantos_no_backlog: cartoes.filter((c) => c.coluna === "backlog").length,
        },
        prioridades: {
          urgentes_vermelhas: prioridades.filter((p) => p.cor === "vermelho").map(resumoPrioridade),
          abertas_por_cor: contarPorCor(prioridades),
        },
        agua: {
          total_ml: ag.total_ml,
          meta_ml: ag.meta_ml,
          falta_ml: ag.meta_ml ? Math.max(0, ag.meta_ml - ag.total_ml) : undefined,
        },
        diario_escrito: (diario.count ?? 0) > 0,
        rotina_do_dia: rotina.map(resumoItemRotina),
        rotina_percentual: percentualRotina(rotina, dia),
      };
    },
  },
  {
    name: "panorama_da_semana",
    title: "Panorama da semana",
    description:
      "Visão da semana: os próximos 7 dias (agenda dia a dia, prazos do Kanban, prioridades em aberto) e um balanço dos últimos 7 dias (compromissos cumpridos, tarefas concluídas, dias que bateram a meta de água, diário: quantas entradas e humor médio, e o balanço dos Pratos da Vida). Use para 'como está minha semana', 'planeja minha semana', 'como foi minha semana'.",
    inputSchema: {
      type: "object",
      properties: {
        inicio: {
          type: "string",
          description: "Primeiro dia dos próximos 7 (AAAA-MM-DD; padrão: hoje).",
        },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
    run: async (a, { db }) => {
      const inicio = a.inicio ? data(a.inicio, "inicio") : hoje();
      const fim = addDias(inicio, 6);
      const passadoDe = addDias(inicio, -7);
      const passadoAte = addDias(inicio, -1);
      const [proximos, passados, { cartoes, prioridades }, agua, diario, concluidos, pratos] =
        await Promise.all([
          compromissosEntre(db, inicio, fim),
          compromissosEntre(db, passadoDe, passadoAte),
          abertosKanbanEPrioridades(db),
          aguaPorDia(db, passadoDe, passadoAte),
          db.from("diario").select("humor").gte("data", passadoDe).lte("data", passadoAte),
          db
            .from("kanban_cartoes")
            .select("titulo")
            .eq("coluna", "concluido")
            .gte("concluido_em", limitesDoDia(passadoDe).de)
            .lt("concluido_em", limitesDoDia(passadoAte).ate),
          balancoPratos(db, passadoDe, passadoAte),
        ]);
      if (diario.error) throw diario.error;
      if (concluidos.error) throw concluidos.error;
      const humores = (diario.data ?? []).map((d) => d.humor).filter((x) => x != null);
      const semAniversario = passados.filter((o) => !o.evento.aniversario);
      const dias = [];
      for (let d = inicio; d <= fim; d = addDias(d, 1))
        dias.push({
          data: d,
          dia_da_semana: diaDaSemana(d),
          compromissos: proximos.filter((o) => o.data === d).map(itemAgenda),
        });
      return {
        proximos_7_dias: {
          de: inicio,
          ate: fim,
          agenda: dias,
          kanban_prazos: cartoes
            .filter((c) => c.prazo && c.prazo <= fim)
            .sort((x, y) => x.prazo.localeCompare(y.prazo))
            .map((c) => ({ ...resumoCartao(c), atrasado: c.prazo < inicio || undefined })),
          kanban_em_processamento: cartoes
            .filter((c) => c.coluna === "em_processamento")
            .map(resumoCartao),
          prioridades_abertas_por_cor: contarPorCor(prioridades),
          prioridades_urgentes: prioridades
            .filter((p) => p.cor === "vermelho")
            .map(resumoPrioridade),
        },
        ultimos_7_dias: {
          de: passadoDe,
          ate: passadoAte,
          compromissos_cumpridos: semAniversario.filter((o) => o.concluido).length,
          compromissos_no_total: semAniversario.length,
          compromissos_nao_marcados: semAniversario.filter((o) => !o.concluido).map(itemAgenda),
          tarefas_concluidas_no_kanban: (concluidos.data ?? []).map((c) => c.titulo),
          agua_dias_com_meta_batida: agua.filter((d) => d.meta_ml && d.total_ml >= d.meta_ml)
            .length,
          agua_media_ml: Math.round(agua.reduce((s, d) => s + d.total_ml, 0) / agua.length),
          diario_entradas: (diario.data ?? []).length,
          humor_medio: humores.length
            ? Math.round((humores.reduce((s, x) => s + x, 0) / humores.length) * 10) / 10
            : null,
          escalas: "humor 1-5 (Péssimo, Ruim, Neutro, Bom, Ótimo)",
          pratos_da_vida: pratos?.pratos.map((p) => ({
            prato: p.prato,
            tipo: p.tipo,
            estado: ESTADO_PRATO[p.estado],
            percentual: p.percentual,
            dias_limpos: p.dias_limpos,
          })),
        },
      };
    },
  },
];

// ---------------------------------------------------------------- JSON-RPC

const VERSOES = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];

type Mensagem = { jsonrpc?: string; id?: string | number | null; method?: string; params?: Args };

async function tratar(msg: Mensagem, ctx: Ctx): Promise<unknown | null> {
  const ok = (result: unknown) => ({ jsonrpc: "2.0", id: msg.id, result });
  const falha = (code: number, message: string) => ({
    jsonrpc: "2.0",
    id: msg.id ?? null,
    error: { code, message },
  });
  // notificações (sem id) não têm resposta
  if (msg.id === undefined || msg.id === null) return null;

  switch (msg.method) {
    case "initialize": {
      const pedida = String(msg.params?.protocolVersion ?? "");
      return ok({
        protocolVersion: VERSOES.includes(pedida) ? pedida : VERSOES[1],
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: "gestao-pessoal", title: "Gestão Pessoal", version: "3.9.0" },
        instructions:
          "App Gestão Pessoal do usuário (Brasil, fuso America/Sao_Paulo): Agenda, Diário, Kanban, Prioridades, Linha do Tempo (história), Vocabulário, Livros (leituras), Hidratação, Rotina do Dia (roteiro fixo de horários) e Pratos da Vida (áreas da vida: vidro não pode cair, plástico cai e levanta). Responda em português. Para datas relativas, chame data_atual. Antes de editar, concluir ou mover algo, localize o item com a ferramenta *_consultar do módulo. 'Tarefa/cartão' = Kanban; 'prioridade' = Prioridades; 'compromisso' = Agenda; 'rotina' = Rotina do Dia (rotina_consultar / rotina_marcar — se o usuário disser que cumpriu algo da rotina de um jeito diferente ou não cumpriu, registre o porquê). Ao escrever no diário, itens da rotina mencionados como feitos são marcados sozinhos. Nas skills Notícias, Inglês, Comunicação, Ancord, Livros, Espiritismo, Neurociência e Reflexão, chame rotina_marcar_pela_skill logo no começo e skill_encerrar quando a skill terminar (conta o tempo em cada skill; 'quanto tempo gastei' = skills_tempo_consultar). 'Pratos' = pratos_balanco; alimentação do dia (álcool/doce) = alimentacao_registrar. Agenda, Kanban e Prioridades aceitam 'prato'. Para 'como está / organiza meu dia ou semana', comece por panorama_do_dia ou panorama_da_semana, proponha um plano curto (o que fazer primeiro, horários livres para tarefas do Kanban e prioridades vermelhas) e só crie, mova ou conclua algo depois que o usuário confirmar. Para reservar horário para uma tarefa do Kanban, use agenda_criar com kanban_cartao_id. Não existe ferramenta de apagar: se pedirem para excluir, oriente a fazer pelo app.",
      });
    }
    case "ping":
      return ok({});
    case "tools/list":
      return ok({
        tools: FERRAMENTAS.map(({ run: _, ...t }) => t),
      });
    case "tools/call": {
      const nome = String(msg.params?.name ?? "");
      const ferramenta = FERRAMENTAS.find((f) => f.name === nome);
      if (!ferramenta) return falha(-32602, `Ferramenta desconhecida: ${nome}`);
      const args = (msg.params?.arguments ?? {}) as Args;
      try {
        const resultado = await ferramenta.run(args, ctx);
        return ok({
          content: [{ type: "text", text: JSON.stringify(resultado, null, 1) }],
          structuredContent: resultado,
        });
      } catch (e) {
        const mensagem =
          e instanceof Erro
            ? e.message
            : `Erro no Gestão Pessoal: ${(e as { message?: string }).message ?? String(e)}`;
        if (!(e instanceof Erro)) console.error(nome, e);
        return ok({ content: [{ type: "text", text: mensagem }], isError: true });
      }
    }
    default:
      return falha(-32601, `Método não suportado: ${msg.method}`);
  }
}

Deno.serve(async (req) => {
  const url = new URL(req.url);
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  // Descoberta do OAuth (RFC 9728): diz ao Claude onde fazer login.
  if (req.method === "GET" && url.pathname.endsWith("oauth-protected-resource")) {
    return json({
      resource: RESOURCE,
      authorization_servers: [`${SUPABASE_URL}/auth/v1`],
      bearer_methods_supported: ["header"],
      resource_name: "Gestão Pessoal",
    });
  }

  const token = req.headers.get("Authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) return naoAutorizado();

  const db = createClient(SUPABASE_URL, ANON_KEY, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: usuario, error: erroUsuario } = await db.auth.getUser(token);
  if (erroUsuario || !usuario.user) return naoAutorizado("invalid or expired token");

  // Sem sessão/stream: nada de SSE por GET.
  if (req.method !== "POST")
    return json({ error: "Use POST (Streamable HTTP, sem sessão)." }, 405, { Allow: "POST" });

  let corpo: Mensagem | Mensagem[];
  try {
    corpo = await req.json();
  } catch {
    return json(
      { jsonrpc: "2.0", id: null, error: { code: -32700, message: "JSON inválido" } },
      400,
    );
  }

  const ctx = { db, token };
  if (Array.isArray(corpo)) {
    const respostas = (await Promise.all(corpo.map((m) => tratar(m, ctx)))).filter(Boolean);
    return respostas.length
      ? json(respostas)
      : new Response(null, { status: 202, headers: corsHeaders });
  }
  const resposta = await tratar(corpo, ctx);
  return resposta ? json(resposta) : new Response(null, { status: 202, headers: corsHeaders });
});
