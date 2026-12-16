# CLAUDE.md

Instruções para o Claude ao trabalhar neste repositório.

## O projeto

**Gestão Pessoal**: app pessoal (PWA) de produtividade. React 19 + TypeScript +
Vite + TanStack Router/Query + Tailwind 4 + shadcn/ui + Supabase. É uma SPA
estática na Cloudflare Workers, sem servidor próprio.

Leia `ARQUITETURA.md` antes de mudar módulo, banco, função ou integração.

Não confundir com o **Home & Tech — Gestão Operacional** (`HomeTechRJ/APP`), o
app da empresa, com outro código e outro banco.

## Como falar com o dono

- O Wesley não é técnico. Responda em português, com linguagem simples e prática.
- Configurações: um passo de cada vez, dizendo onde clicar.
- Ao terminar, diga o que mudou **para quem usa**, como testar e se falta aplicar
  algo no Supabase.
- Peça confirmação antes de apagar dados, tabelas ou módulos.

## Comandos

```bash
npm install
npm run dev          # desenvolvimento
npx tsc --noEmit     # checagem de tipos — rodar após toda mudança
npm run build        # versão de produção (também gera src/routeTree.gen.ts)
npm run lint         # há 4 erros antigos em supabase/functions/mcp; não criar novos
npm run format
```

Não há testes automáticos. `npm start` está quebrado; use `dev` ou `preview`.

## Regras do código

- Textos, comentários e commits em português. Commits no padrão
  `feat(agenda): ...`, `fix(rotina): ...`.
- Fluxo: rota → `hooks.ts` → `service.ts` → Supabase. Evite consultar o banco
  direto na tela.
- Use as peças de `@/components/ds` antes de criar marcação nova.
- Ícones: `@tabler/icons-react`. Ao passar como prop, tipo `AppIcon`.
- Não edite à mão: `src/routeTree.gen.ts`, `src/integrations/supabase/client.ts`.
- Nunca importe `client.server.ts` no navegador: ele ignora as proteções do banco.
- O cache do React Query é salvo em `localStorage`: devolva objetos e listas
  simples. `Map` e `Set` quebram ao reabrir o app.

### Datas (já causou erro mais de uma vez)

- Use `hoje()`, `dataLocalDe()` e `addDias()` de `src/lib/data.ts`.
- Nunca use `toISOString()` para descobrir o dia local, nem `current_date` no
  banco para decidir o dia do usuário: à noite, no Brasil, já é o dia seguinte
  em UTC.

### Regras duplicadas: mude os dois lados

| Regra                               | Lugares                                                                                       |
| ----------------------------------- | --------------------------------------------------------------------------------------------- |
| Chama Acesa                         | `sync_streak()` no banco e `src/features/streak/hooks.ts`                                     |
| Reconhecer treino e rotina no texto | `src/lib/mencao.ts` + `src/features/academia/detectar.ts` e `supabase/functions/mcp/index.ts` |

## Banco de dados

- Toda mudança é um arquivo **novo** em `supabase/migrations/`, no formato
  `AAAAMMDDHHMMSS_descricao.sql`. Não edite os já aplicados.
- Tabela nova: `user_id` com padrão `auth.uid()`, RLS ligada e política
  `user_id = auth.uid()` em `using` e `with check`.
- Fotos: bucket privado, caminho `<user_id>/<registro_id>/<arquivo>`.
- Depois da mudança, atualize `src/integrations/supabase/types.ts`.
- Enviar ao GitHub **não** aplica o banco nem publica funções. Avise sempre que
  houver esse passo, e aplique o banco antes da tela que depende dele.

## Funções do servidor

- `mcp`: publicar com `--no-verify-jwt` (ela mesma valida o acesso). Não criar
  ferramentas que apaguem dados.
- ⚠️ `sync-compromisso-ht` e `receber-conclusao-ht` estão **desatualizadas** aqui,
  e `criar-evento-ht` nem existe. **Não publique nenhuma delas** antes de baixar
  as versões que estão no ar. Ver `ARQUITETURA.md`, seção 6.

## Módulo novo: lista de conferência

1. Migration com RLS.
2. `src/features/<modulo>/` com `types.ts`, `service.ts` e `hooks.ts`.
3. Tela em `src/routes/_authenticated/<modulo>.tsx`.
4. Entrada em `src/features/menu-modulos.ts`.
5. Se for para a Home, cartão em `src/routes/_authenticated/index.tsx`.
6. Avaliar se entra no conector do Claude (`supabase/functions/mcp`).
7. Atualizar `ARQUITETURA.md`.

## Segurança

- Nunca coloque no código senhas, chaves secretas ou informações pessoais. O
  repositório pode estar público.
- Segredos ficam só no Supabase. `.env` não vai para o GitHub.

## Ao terminar qualquer mudança

1. `npx tsc --noEmit` e `npm run build` sem erros.
2. `ARQUITETURA.md` atualizado, se algo descrito lá mudou.
3. Dizer ao Wesley: o que mudou, como testar, se falta algo no Supabase, e
   lembrar de sincronizar o Contexto do projeto App Pessoal.
