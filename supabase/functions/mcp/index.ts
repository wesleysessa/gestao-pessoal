// Edge Function: servidor MCP (Model Context Protocol) do Gestão Pessoal — o
// "conector personalizado" que o Claude usa pra consultar e mexer na Agenda e
// no Diário por conversa (inclusive ditada no celular).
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
      saida.push({ evento, data: cursor });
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
      "Cria um compromisso na Agenda Pessoal. Confirme com o usuário data e horário quando houver qualquer dúvida. Compromissos de trabalho devem usar escopo 'profissional'.",
    inputSchema: {
      type: "object",
      properties: CAMPOS_EVENTO,
      required: ["titulo", "data"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false },
    run: async (a, { db, token }) => {
      const campos = camposEvento(a);
      if (!("hora_inicio" in campos)) campos.dia_inteiro = true;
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
      const { evento_id: _, ...resto } = a;
      const campos = camposEvento(resto);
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
      "Lista entradas do Diário num intervalo (padrão: últimos 7 dias), opcionalmente filtrando por um trecho de texto.",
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
      return {
        de,
        ate,
        escalas: "humor 1-5 (Péssimo, Ruim, Neutro, Bom, Ótimo); energia 1-5; nota 1-5 estrelas",
        entradas: entradas.map(({ id, ...e }) => ({ entrada_id: id, ...e })),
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
      return { criada: { entrada_id: criada.id, data: criada.data, titulo: criada.titulo } };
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
        .select("id, data, texto")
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
      return { atualizada: { entrada_id: id, data: atual.data, campos: Object.keys(campos) } };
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
        serverInfo: { name: "gestao-pessoal", title: "Gestão Pessoal", version: "1.0.0" },
        instructions:
          "Agenda Pessoal e Diário do usuário (app Gestão Pessoal, Brasil, fuso America/Sao_Paulo). Responda em português. Para datas relativas, chame data_atual. Antes de editar ou concluir, localize o compromisso com agenda_consultar. Não existe ferramenta de apagar: se pedirem para excluir, oriente a fazer pelo app.",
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
