// Edge Function: recebe do Home & Tech (gatilho no banco da Matriz) o aviso
// de um novo compromisso da Agenda Comercial marcado "Requer minha
// presença" e cria o evento aqui (escopo "profissional"), já linkado de
// volta (compromisso_ht_id no evento, origem_gestao_pessoal_evento_id lá) —
// espelho de receber-conclusao-ht, mas para criação. Uma vez linkado, o
// trigger que já existe no Home & Tech (mudança de data/hora/realizado/
// cancelado) passa a ecoar pra aqui automaticamente, sem trabalho extra.
// Autentica só pelo segredo compartilhado (sem JWT de usuário — chamada vem
// do gatilho no banco, não do app pessoal).
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const HOOK_SECRET = Deno.env.get("GP_SYNC_HOOK_SECRET");
const HT_URL = Deno.env.get("HT_SUPABASE_URL");
const HT_SERVICE_KEY = Deno.env.get("HT_SUPABASE_SERVICE_ROLE_KEY");

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-hook-secret",
};

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function htHeaders(extra: Record<string, string> = {}) {
  return {
    apikey: HT_SERVICE_KEY ?? "",
    Authorization: `Bearer ${HT_SERVICE_KEY}`,
    "Content-Type": "application/json",
    ...extra,
  };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  try {
    const segredo = req.headers.get("x-hook-secret");
    if (!segredo || segredo !== HOOK_SECRET) {
      return jsonResponse({ ok: false, error: "Segredo inválido." }, 401);
    }

    const { compromisso_id, titulo, descricao, data, com_horario, hora_inicio, hora_fim } =
      await req.json();
    if (!compromisso_id || !titulo || !data) throw new Error("Payload incompleto.");

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const admin = createClient(supabaseUrl!, serviceKey!);

    // Só existe um usuário nesta Agenda Pessoal — pega o user_id de qualquer
    // evento já existente, em vez de depender da Auth Admin API.
    const { data: qualquer, error: qualquerErro } = await admin
      .from("agenda_eventos")
      .select("user_id")
      .limit(1)
      .maybeSingle();
    if (qualquerErro) throw qualquerErro;
    const userId = qualquer?.user_id;
    if (!userId) throw new Error("Não achei o user_id da Agenda Pessoal.");

    const { data: criado, error: criarErro } = await admin
      .from("agenda_eventos")
      .insert({
        user_id: userId,
        titulo,
        descricao: descricao || null,
        data,
        dia_inteiro: !com_horario,
        hora_inicio: com_horario ? hora_inicio ?? null : null,
        hora_fim: com_horario ? hora_fim ?? null : null,
        escopo: "profissional",
        compromisso_ht_id: compromisso_id,
      })
      .select("id")
      .single();
    if (criarErro) throw criarErro;

    // Avisa o Home & Tech do vínculo — a partir daqui o trigger que já
    // existe lá (data/hora/realizado/cancelado) ecoa pra aqui automático.
    await fetch(`${HT_URL}/rest/v1/agenda_compromissos?id=eq.${compromisso_id}`, {
      method: "PATCH",
      headers: htHeaders({ Prefer: "return=minimal" }),
      body: JSON.stringify({ origem_gestao_pessoal_evento_id: criado.id }),
    });

    return jsonResponse({ ok: true, evento_id: criado.id });
  } catch (err) {
    return jsonResponse(
      { ok: false, error: err instanceof Error ? err.message : String(err) },
      400,
    );
  }
});
