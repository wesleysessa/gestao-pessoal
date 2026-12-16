# Arquitetura — Gestão Pessoal

Manual do app: o que ele faz, como está montado e o que cuidar ao mexer.
Escrito a partir do código em 16/12/2026 (commit `c31f6f7`).

**Como manter:** toda mudança que crie, altere ou remova módulo, tabela, função
do servidor ou regra deve atualizar este arquivo no mesmo commit.

> Não escreva aqui senhas, chaves secretas nem informações pessoais.

---

## 1. Em resumo

O Gestão Pessoal é um app de uso pessoal que reúne, num lugar só, rotina,
agenda, tarefas, diário, estudos, leitura e hidratação. Funciona no navegador e
pode ser instalado no celular. Também conversa com o Claude, que consulta e
registra informações por conversa.

| Parte                | Onde fica                                   | O que faz                                        |
| -------------------- | ------------------------------------------- | ------------------------------------------------ |
| Telas do app         | Cloudflare (Workers, só arquivos estáticos) | O que aparece no celular e no computador         |
| Código               | GitHub, `wesleysessa/gestao-pessoal`        | A versão oficial do app                          |
| Dados, login e fotos | Supabase (projeto próprio)                  | Guarda os registros, protegidos por usuário      |
| Funções do servidor  | Supabase Edge Functions                     | Conexões com Claude, Google Health e Home & Tech |

É **separado** do app da empresa (Home & Tech — Gestão Operacional): outro
código, outro banco. A única ligação entre eles é a Agenda (seção 6).

---

## 2. Módulos

### Início (`/`)

- Cartões dos módulos principais, que podem ser reordenados. A ordem fica salva.
- ✓ ou ○ nos módulos que contam para a Chama Acesa.
- Cartão do Google Health, Frase do Dia, Aprendizado/Curiosidade (vem do Diário)
  e destaque da Linha do Tempo.
- No topo: academia, hidratação do dia, cristais e chama.
- No menu, 📌 fixa até 5 itens no rodapé. Essa escolha fica só no aparelho.

### Rotina do Dia (`/rotinas`)

- Roteiro fixo, com horário, etiqueta, descrição e dias da semana em que vale.
- Cada item é marcado como **Cumpri**, **Cumpri, mas diferente** ou
  **Não cumpri**. Os dois últimos perguntam o porquê.
- Toque rápido no círculo: vazio vira "cumpri"; "cumpri" volta a vazio.
- Mostra o que ficou fora do plano na semana.
- "Excluir" um item **arquiva**: o histórico dos dias passados continua.
- Cada item pode ter palavras-chave. Se o Diário disser que aquilo foi feito, o
  item é marcado sozinho, sem sobrescrever marcação já existente.

### Agenda (`/agenda`)

- Calendário e Quadro da Semana, com busca em qualquer data.
- Evento com horário ou dia inteiro, cor, local, fotos e repetição (diária,
  semanal, mensal, bimestral, anual).
- O campo de lembrete é só anotação: **não dispara notificação**.
- Aniversário, Destaque (topo do dia) e Radar (grupo fixo em evidência).
- Concluir vale para **aquela data**, não para o evento repetido inteiro.
- Pendências: eventos dos últimos 60 dias sem conclusão.
- Ordem manual dos cards dentro de cada dia.
- **Pessoal** fica só aqui. **Profissional** é replicado no Home & Tech.

### Lista de Prioridades (`/prioridades`)

- Médio e longo prazo, **sem data**. Vermelho (urgente), amarelo (médio) e
  verde (tranquilo), com ordem manual em cada cor.
- Separação pessoal/profissional, só como filtro: não vai para o Home & Tech.
- Pode "virar compromisso" na Agenda.

### Kanban (`/kanban`)

- Colunas fixas: Backlog → A Fazer → Em Processamento → Concluído.
- Cartão com prioridade (alta, média, baixa), prazo e pessoal/profissional.
- Mostra há quantos dias está parado na etapa, a partir de 3 dias.
- Pode gerar compromisso na Agenda. Excluir o cartão **não** apaga o compromisso.

### Vocabulário (`/vocabulario`)

- Palavra, idioma, tradução, classe gramatical, antônimo, fotos e frases de
  exemplo (**uma por linha**).
- Quadro próprio para Phrasal Verbs (mesma tabela, filtrada pela classe).
- Jogo de Cards: mostra foto e tradução, e vira para revelar a palavra. As
  difíceis aparecem mais (peso: fácil 1, médio 2, difícil 4).

### Diário (`/diario`)

- Título, texto, aprendizado/curiosidade, humor, energia, nota de produtividade
  (aceita meia estrela) e fotos. Aceita várias entradas por dia e datas passadas.
- Absorveu o antigo módulo Saúde em 18/08/2026.
- Falar de treino no texto marca a academia do dia. Só marca, nunca desmarca.
- Também marca itens da Rotina do Dia (ver acima).

### Livros (`/livros`)

- O livro guarda título, autor e capa.
- Cada leitura é um registro dentro dele: anotações, nota e páginas.

### Linha do Tempo (`/linha-do-tempo`)

- Fatos **históricos**, da era dos dinossauros até hoje. Não é a vida do usuário.
- Fatos pontuais, com duração ou "até hoje".
- Fases podem ficar dentro de outras. A fase de um fato é **deduzida pela data**.

### Hidratação (`/agua`)

- Vários lançamentos por dia, com atalhos de 200, 300 e 500 ml.
- Trocar a meta vale dali em diante; os dias passados mantêm a meta antiga.

### Melhorias (`/melhorias`)

- Sugestões e erros do próprio app, com prints.
- Status "Sugerido" ou "Em Funcionamento", com um retorno ao concluir.

### Cadastros (`/cadastros`)

- Ainda vazio ("Em construção").

---

## 3. Chama Acesa (sequência de dias)

Um dia conta quando **pelo menos 3 destas 5** tarefas são feitas:

| Tarefa      | Conta quando                      |
| ----------- | --------------------------------- |
| Vocabulário | Há palavra registrada no dia      |
| Diário      | Há entrada no dia                 |
| Livros      | Há livro novo ou leitura no dia   |
| Hidratação  | Bebeu pelo menos **50%** da meta  |
| Melhorias   | Registrou pelo menos **2** no dia |

- A cada **14 dias** de chama, ganha 1 **Cristal** 💎.
- Um dia sem meta gasta 1 cristal: a chama não apaga nem avança. Sem cristal,
  volta a zero.
- Só dias já encerrados são gravados. O dia de hoje aparece como prévia.
- O dia é fechado pelo fuso do celular, para não quebrar em viagem.
- Rotina, Agenda, Kanban e academia **não** contam.

**A regra existe em dois lugares, que precisam mudar juntos:**

1. No banco: função `sync_streak()` (versão atual em
   `20260827040000_streak_livros_entradas.sql`).
2. Na tela: `src/features/streak/hooks.ts`.

---

## 4. Como o código está organizado

Base: React 19, TypeScript, Vite, TanStack Router e Query, Tailwind CSS 4,
shadcn/ui e Supabase. Roda inteiro no navegador, sem servidor próprio.

```
src/
  routes/                 cada arquivo é uma tela
    auth.tsx              login
    oauth/consent.tsx     autorização do Claude
    _authenticated/       telas que exigem login
  features/<módulo>/
    types.ts              formatos, nomes e cores
    service.ts            conversa com o banco
    hooks.ts              liga a tela ao service
  features/menu-modulos.ts   lista oficial do menu
  components/ds/          peças visuais próprias
  components/ui/          peças prontas (shadcn/ui)
  lib/data.ts             datas no fuso local
  lib/mencao.ts           reconhece "fiz", "fui" etc. no texto do Diário
  integrations/supabase/  conexão e tipos do banco
supabase/
  migrations/             histórico de mudanças do banco
  functions/              funções do servidor
public/sw.js              instalação e abertura sem internet
wrangler.toml             configuração da Cloudflare
```

Caminho de uma informação: **tela → hooks → service → Supabase**.

**Sem internet:** o app abre e mostra os últimos dados carregados, com até 24
horas. **Não há fila para gravar offline.**

**Login:** e-mail e senha. Com "manter conectado", vale 7 dias; sem, sai após
24 horas sem uso.

---

## 5. Banco de dados

Toda tabela tem proteção por usuário (RLS): cada um só enxerga o que é seu.

| Módulo         | Tabelas                                                               |
| -------------- | --------------------------------------------------------------------- |
| Rotina do Dia  | `rotina_itens`, `rotina_registros`                                    |
| Agenda         | `agenda_eventos`, `agenda_conclusoes`, `agenda_fotos`, `agenda_ordem` |
| Prioridades    | `prioridades`                                                         |
| Kanban         | `kanban_cartoes`                                                      |
| Vocabulário    | `vocabulario`, `vocabulario_fotos`                                    |
| Diário         | `diario`, `diario_fotos`, `academia_checkins`                         |
| Livros         | `livros`, `livros_entradas`                                           |
| Linha do Tempo | `linha_periodos`, `linha_eventos`                                     |
| Hidratação     | `agua_registros`, `agua_metas`                                        |
| Melhorias      | `melhorias`, `melhorias_fotos`                                        |
| Início         | `frases`, `modulos_home`                                              |
| Chama Acesa    | `streak_estado`                                                       |
| Google Health  | `google_health_tokens`, `google_health_status`, `google_health_dados` |

**Sobras históricas, sem uso nas telas:** a antiga tabela de saúde (arquivada em
`20260818020000`) e as colunas `nota` e `comentario` de `livros`. Não apagar sem
confirmar com o dono.

**Fotos:** `diario-fotos`, `vocabulario-fotos`, `agenda-fotos`,
`melhorias-fotos` e `livros-capas` são privados, com caminho
`<usuário>/<registro>/<arquivo>`. Só `app-logo` é público.

---

## 6. Conexões com outros sistemas

### Claude (função `mcp`)

- Permite consultar e registrar por conversa. O login é autorizado uma vez no
  app, e o Claude segue as mesmas regras de acesso do usuário.
- 31 ferramentas: Agenda, Diário, Kanban, Prioridades, Linha do Tempo,
  Vocabulário, Livros, Hidratação, Rotina do Dia, data atual e panoramas do dia
  e da semana. Melhorias ainda não está no conector.
- **De propósito, não apaga nada.** Exclusão só pelo app.
- Publicada com `--no-verify-jwt`, porque a própria função valida o acesso.

### Google Health (antigo Fitbit)

- Traz passos, batimento em repouso e sono dos últimos 5 dias.
- Atualiza pelo botão "Sincronizar agora". Não há atualização programada.
- Funções: `google-health-oauth-callback` e `google-health-sync`.

### Home & Tech (app da empresa, só Matriz)

- **Daqui para lá:** evento Profissional vira compromisso na Agenda Comercial
  (`sync-compromisso-ht`).
- **De lá para cá:** mudanças no compromisso voltam para o evento
  (`receber-conclusao-ht`).
- **Criado lá com "Requer minha presença?":** nasce um evento aqui
  (`criar-evento-ht`).
- Vínculo: `agenda_eventos.compromisso_ht_id` aqui e
  `origem_gestao_pessoal_evento_id` lá.
- Se a sincronização falhar, o evento é salvo aqui e o app só avisa.

> ### ⚠️ Pendência: funções da Home & Tech desatualizadas neste repositório
>
> A documentação do app da empresa registra versões mais novas, publicadas direto
> no Supabase em agosto e setembro de 2026. Aqui:
>
> - `criar-evento-ht` **não existe**;
> - `sync-compromisso-ht` está na primeira versão: não envia horário nem o
>   título em `tipo_nome`;
> - `receber-conclusao-ht` também está na primeira versão: só trata conclusão.
>
> **Não publique essas funções a partir deste repositório** antes de baixar do
> Supabase as versões que estão no ar e salvá-las aqui. Publicar a versão antiga
> pode quebrar a sincronização da Agenda.

---

## 7. Publicação

| O que mudou                     | Como vai ao ar                                               |
| ------------------------------- | ------------------------------------------------------------ |
| Telas (`src/`, `public/`)       | Enviar para a `main` no GitHub. A Cloudflare monta e publica |
| Banco (`supabase/migrations/`)  | Aplicar no Supabase, à parte                                 |
| Funções (`supabase/functions/`) | Publicar no Supabase, uma a uma                              |

Não há no repositório automação que publique banco ou funções. Enviar para o
GitHub **não** os atualiza.

Quando uma tela depende de mudança no banco, aplicar **primeiro o banco** e
depois enviar a tela.

Para o Claude enxergar a versão nova: projeto App Pessoal → **Contexto** →
sincronizar.

### Configurações secretas

Ficam só nos segredos do Supabase, nunca no GitHub:
`GOOGLE_HEALTH_CLIENT_ID`, `GOOGLE_HEALTH_CLIENT_SECRET`, `HT_SUPABASE_URL`,
`HT_SUPABASE_SERVICE_ROLE_KEY` e `GP_SYNC_HOOK_SECRET`.

As do `.env.example` são públicas por natureza e podem ficar no código.

---

## 8. Pendências técnicas conhecidas

1. Trazer para cá as funções da Home & Tech que estão no ar (seção 6).
2. `npm start` não funciona: `serve.mjs` procura um servidor que o app não gera.
   Para testar, usar `npm run dev` ou `npm run preview`.
3. `npm run lint` aponta 4 erros antigos, de tipo `any`, em
   `supabase/functions/mcp/index.ts`. Não impedem a publicação.
4. As telas de erro e de página não encontrada ainda estão em inglês.
5. O app sabe exibir notificações, mas nada as envia.
6. Não há testes automáticos.
