import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { IconCalendar, IconLock, IconNotebook } from "@tabler/icons-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { RETORNO_OAUTH_KEY } from "@/features/auth/retorno-oauth";

/**
 * Tela de autorização do OAuth (Supabase Auth como servidor OAuth 2.1): é
 * pra cá que o Supabase manda quando um app externo — o conector do Claude —
 * pede acesso à conta. Aparece uma vez; depois o Claude renova sozinho.
 */
export const Route = createFileRoute("/oauth/consent")({
  ssr: false,
  component: Consentimento,
});

type Estado =
  | { tipo: "carregando" }
  | { tipo: "erro"; mensagem: string }
  | { tipo: "pedido"; id: string; cliente: string; email: string }
  | { tipo: "enviando" };

function Consentimento() {
  const navigate = useNavigate();
  const [estado, setEstado] = useState<Estado>({ tipo: "carregando" });

  useEffect(() => {
    (async () => {
      const id = new URLSearchParams(window.location.search).get("authorization_id");
      if (!id) {
        setEstado({
          tipo: "erro",
          mensagem: "Pedido de autorização inválido (sem identificador).",
        });
        return;
      }
      const { data: sessao } = await supabase.auth.getSession();
      if (!sessao.session) {
        // Entra primeiro e volta pra cá com o mesmo pedido.
        try {
          sessionStorage.setItem(
            RETORNO_OAUTH_KEY,
            window.location.pathname + window.location.search,
          );
        } catch {
          // sem sessionStorage: depois do login cai na Home e o Claude pede de novo
        }
        navigate({ to: "/auth", replace: true });
        return;
      }
      const { data, error } = await supabase.auth.oauth.getAuthorizationDetails(id);
      if (error || !data) {
        setEstado({
          tipo: "erro",
          mensagem: error?.message ?? "Pedido não encontrado ou expirado.",
        });
        return;
      }
      // Já autorizado antes: o Supabase devolve direto o endereço de volta.
      if (!("authorization_id" in data)) {
        window.location.assign(data.redirect_url);
        return;
      }
      setEstado({
        tipo: "pedido",
        id: data.authorization_id,
        cliente: data.client.name || "Aplicativo externo",
        email: data.user.email,
      });
    })();
  }, [navigate]);

  async function decidir(aprovar: boolean) {
    if (estado.tipo !== "pedido") return;
    const id = estado.id;
    setEstado({ tipo: "enviando" });
    const { error } = aprovar
      ? await supabase.auth.oauth.approveAuthorization(id)
      : await supabase.auth.oauth.denyAuthorization(id);
    // Sem erro, o próprio supabase-js redireciona de volta pro Claude.
    if (error) setEstado({ tipo: "erro", mensagem: error.message });
  }

  return (
    <div className="flex min-h-dvh items-center justify-center bg-background px-4 py-8">
      <Card className="w-full max-w-sm">
        <CardContent className="space-y-4 pt-6">
          <div className="flex items-center gap-2 text-sm font-semibold text-muted-foreground">
            <IconLock className="size-4" /> Gestão Pessoal
          </div>

          {estado.tipo === "carregando" || estado.tipo === "enviando" ? (
            <p className="text-sm text-muted-foreground">
              {estado.tipo === "carregando" ? "Carregando…" : "Voltando para o aplicativo…"}
            </p>
          ) : estado.tipo === "erro" ? (
            <>
              <p className="text-sm text-destructive">{estado.mensagem}</p>
              <Button variant="outline" className="w-full" onClick={() => navigate({ to: "/" })}>
                Ir para o início
              </Button>
            </>
          ) : (
            <>
              <h1 className="text-lg font-semibold text-foreground">
                <span className="text-primary">{estado.cliente}</span> quer acessar o seu Gestão
                Pessoal
              </h1>
              <p className="text-sm text-muted-foreground">
                Conta: <strong className="text-foreground">{estado.email}</strong>
              </p>
              <div className="space-y-2 rounded-md border border-border p-3 text-sm">
                <p className="font-medium text-foreground">Ele poderá:</p>
                <p className="flex items-start gap-2 text-muted-foreground">
                  <IconCalendar className="mt-0.5 size-4 shrink-0" />
                  Consultar, criar, editar e concluir compromissos da Agenda
                </p>
                <p className="flex items-start gap-2 text-muted-foreground">
                  <IconNotebook className="mt-0.5 size-4 shrink-0" />
                  Ler e escrever no Diário
                </p>
                <p className="text-xs text-muted-foreground">Ele não consegue apagar nada.</p>
              </div>
              <div className="flex gap-2">
                <Button variant="outline" className="flex-1" onClick={() => decidir(false)}>
                  Recusar
                </Button>
                <Button className="flex-1" onClick={() => decidir(true)}>
                  Permitir
                </Button>
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
