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

- Painel do dia (`src/components/home/`), de cima para baixo: saudação e data;
  **Meu dia** (anel com o % da Rotina, uma barrinha por item e os lembretes
  "pendente" e "a seguir"; "Ver a rotina toda" abre a lista do dia para
  marcar ali mesmo, com o mesmo toque rápido da Rotina: vazio → cumpri com a
  hora atual, cumpri → vazio, "diferente"/"não cumpri" abrem `/rotinas`; aberto
  ou fechado fica lembrado no aparelho); **Saúde** (Google Health
  em anéis: passos e sono contra a média de 30 dias, repouso ao contrário);
  **Agenda de hoje**; **Urgentes** (prioridades vermelhas, some se não houver);
  quadros de Água (com "+250 ml"), Diário, Kanban e Livros; atalho do
  Vocabulário; depois Frase do Dia, Aprendizado/Curiosidade e Linha do Tempo.
- A reordenação dos cartões saiu da tela; a tabela `modulos_home` e
  `features/home-layout` ficaram sem uso.
- No topo: academia, hidratação do dia, cristais e chama.
- No menu, 📌 fixa até 5 itens no rodapé. Essa escolha fica só no aparelho.

### Rotina do Dia (`/rotinas`)

- Roteiro fixo, com horário, etiqueta, descrição e dias da semana em que vale.
- Cada item é marcado como **Cumpri**, **Cumpri, mas diferente** ou
  **Não cumpri**. Os dois últimos perguntam o porquê.
- Toque rápido no círculo: vazio vira "cumpri"; "cumpri" volta a vazio. Hoje,
  grava a hora atual; em dia passado, pergunta "Que horas?" (dá para pular).
- Ordem no Meu dia: itens sem marcação em cima; os já marcados (qualquer
  status) descem para o fim, apagadinhos. Em cada grupo vale a ordem por
  horário. No modo "Editar rotina" a ordem é a normal.
- **Percentual** (`src/features/rotina/percentual.ts`, conta única usada no Meu
  dia, no Diário e no conector): cumpridos = Cumpri + Cumpri, mas diferente.
  "Do dia" = cumpridos ÷ todos os itens do dia. "Até agora" (só hoje) =
  cumpridos ÷ (itens com horário até agora + itens sem horário já marcados +
  itens cumpridos antes da hora). Cores: ≥70% verde, 40–69% âmbar, <40%
  vermelho. Cabeçalho com o número, barra e contagem por status; na faixa de
  dias, o "3/10" toma a cor do percentual daquele dia.
- **Horário realizado** (`rotina_registros.realizado_em`): aparece "feito 7h12"
  sob o horário planejado (âmbar se diferir mais de 30 min; toque para
  corrigir). Não aparece em "Não cumpri" nem sem marcação. Origem da hora:
  toque rápido hoje = agora; dia passado = pergunta; diálogo "Cumpri"/"Cumpri,
  mas diferente" = campo "Feito às"; Claude = hora da marcação ou a informada
  (`feito_as`); Diário = vazio; pulseira = hora em que pegou no sono (deitar)
  ou em que acordou (acordar).
- `/rotinas?data=AAAA-MM-DD` abre o Meu dia naquela data.
- Mostra o que ficou fora do plano na semana.
- "Excluir" um item **arquiva**: o histórico dos dias passados continua.
- Cada item pode ter palavras-chave. Se o Diário disser que aquilo foi feito, o
  item é marcado sozinho, sem sobrescrever marcação já existente.
- **Pelas skills do Claude:** cada item tem `skills` (Notícias, Inglês,
  Comunicação, Ancord, Livros, Espiritismo, Reflexão). Ao chamar a skill, o
  Claude usa `rotina_marcar_pela_skill` e o item de hoje vira **Cumpri** (origem
  `claude`), só se estiver vazio. O Diário procura as palavras da rotina no
  título e no texto.
- **Pela pulseira:** um único item pode ficar ligado ao sono do Google Health
  (`rotina_itens.sono_limite`; vem ligado no "Deitar até 22h", limite 22h30).
  Logo depois de "Sincronizar agora", cada noite sem marcação vira **Cumpri**
  (pegou no sono até o limite) ou **Não cumpri** (depois; entre 0h e 12h conta
  como depois), com o horário anotado e origem `pulseira`. A noite é do dia em
  que deitou. Não marca antes da criação do item nem em dia em que ele não vale,
  e nunca sobrescreve. Feito no navegador, pelo fuso do celular
  (`marcarRotinaPelaPulseira`). Se o app fechar no meio ou a marcação falhar,
  ela é completada ao abrir o app, uma vez por sincronização
  (`useCompletarRotinaPelaPulseira`).
- **Acordar pela pulseira:** do mesmo jeito, um único item pode ficar ligado ao
  despertar (`rotina_itens.acordar_limite`; vem ligado no "Acordar e atividade
  física", limite 4h45). Usa `sono_fim` no fuso do celular: o dia é o dia em que
  acordou; até o limite = **Cumpri**, depois = **Não cumpri**, com o horário
  anotado. Mesmas regras: só dias sem marcação, nunca sobrescreve. Não vale no
  sábado nem no domingo (esses dias ficam para marcar à mão).

### Pratos da Vida (`/pratos`)

- Mostra quais áreas da vida estão girando e quais estão parando, na janela de
  7 dias escolhida (padrão: últimos 7 dias; navega semana a semana).
- Pratos iniciais, criados pelo app no primeiro acesso: Saúde, Espiritualidade e
  Família (**vidro**, não pode cair); Conhecimento, Trabalho, Finanças e Amizades
  (**plástico**). Tudo editável. No primeiro acesso também etiqueta os itens do
  modelo da Rotina e cria os itens de Família: "Jantar sem celular" na Rotina e
  dois eventos semanais na Agenda (sábado e domingo).
- Campo opcional **Prato** em itens da Rotina, eventos da Agenda, cartões do
  Kanban e Prioridades. Sem prato: Agenda/Kanban Profissional contam em
  **Trabalho**; evento com 💸 ou "Contas a Pagar" no título/local conta em
  **Finanças**. As regras usam o **nome** do prato (renomear desliga a regra).
- Cálculo por prato: planejado = itens da Rotina que valiam no dia + ocorrências
  da Agenda (sem aniversários), só até hoje; feito = "Cumpri" ou "Cumpri, mas
  diferente" + eventos concluídos + cartões do Kanban concluídos na janela (estes
  só somam no feito). Saúde soma, por dia: água (meta batida), academia
  (check-in) e alimentação (dia limpo).
- 🟢 girando ≥ 70% · 🟡 balançando 40–69% · 🔴 parando < 40% ou nada feito.
  Sem nada planejado: cinza ("sem plano"), exceto vidro, que fica 🔴.
  Vidro parando vai para o topo, com aviso.
- **Alimentação:** dois toques por dia (álcool: não/moderado/abusei; doce:
  não/em uma refeição/em ambas), no formulário do Diário e no cartão Saúde. Dia limpo
  = álcool não ou moderado e doce não ou em uma refeição.
- Prioridades aceitam prato, mas não entram no cálculo.
- Cálculo em `src/features/pratos/calculo.ts`.

### Agenda (`/agenda`)

- Calendário e Quadro da Semana, com busca em qualquer data.
- Evento com horário ou dia inteiro, cor, local, fotos e repetição (diária,
  semanal, mensal, bimestral, anual).
- O campo de lembrete é só anotação: **não dispara notificação**.
- Aniversário, Destaque (topo do dia) e Radar (grupo fixo em evidência).
- Concluir vale para **aquela data**, não para o evento repetido inteiro.
- Editar ou excluir um evento repetido aberto num dia vale, por padrão, **só
  para aquele dia** (opção "Todos os dias" muda a série). A série guarda a data
  em `excecoes` e o dia alterado vira um evento avulso.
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
- Cartão novo (pelo app ou pelo Claude) entra no **topo** da coluna; cartão movido
  de coluna entra no fim.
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
- Cada entrada mostra "Rotina: X%" (percentual do dia, calculado na hora, com a
  cor da faixa) ao lado de Humor e Energia; tocar abre o Meu dia daquela data.
  Não aparece em dias antes de a Rotina existir. Uma consulta só para a lista.
- Alimentação (álcool e doce) dentro do formulário da entrada, entre Energia e
  Nota; vale para a data da entrada e salva ao tocar (ver Pratos da Vida).

### Livros (`/livros`)

- O livro guarda título, autor e capa.
- Cada leitura é um registro dentro dele: anotações, nota e páginas.
- **Resumo do livro** (`livros.resumo`): um texto só, fechado por padrão no
  cartão, com ideias principais, exemplos e ações. O Claude escreve pela skill
  Livros (`livros_atualizar_resumo`) e dá pra editar no app.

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

| Tarefa      | Conta quando                                            |
| ----------- | ------------------------------------------------------- |
| Vocabulário | Há palavra registrada no dia                            |
| Diário      | Há entrada no dia                                       |
| Livros      | Há livro novo, leitura ou skill Livros no Claude no dia |
| Hidratação  | Bebeu pelo menos **50%** da meta                        |
| Melhorias   | Registrou pelo menos **2** no dia                       |

- A cada **14 dias** de chama, ganha 1 **Cristal** 💎.
- Um dia sem meta gasta 1 cristal: a chama não apaga nem avança. Sem cristal,
  volta a zero.
- Só dias já encerrados são gravados. O dia de hoje aparece como prévia.
- Os **últimos 7 dias** são recalculados sempre que o app abre: registrar o diário
  de ontem hoje ainda conta. Dias mais antigos ficam fechados de vez.
- O dia é fechado pelo fuso do celular, para não quebrar em viagem.
- Na Home, o cartão **Chama Acesa hoje** (`src/components/home/chama-card.tsx`)
  mostra as 5 tarefas, o que já foi feito e quantas faltam. Com a sequência viva,
  a chama já aparece acesa e o texto diz o que falta hoje para mantê-la.
- Rotina, Agenda, Kanban, academia e Pratos da Vida **não** contam.

**A regra existe em dois lugares, que precisam mudar juntos:**

1. No banco: função `sync_streak()` (versão atual em
   `20261224090000_streak_recalcula_dias_recentes.sql`).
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
src/features/pwa/          instalação e recarga automática quando sai versão nova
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

| Módulo         | Tabelas                                                                             |
| -------------- | ----------------------------------------------------------------------------------- |
| Rotina do Dia  | `rotina_itens`, `rotina_registros`                                                  |
| Pratos da Vida | `pratos`, `alimentacao_dias` (+ `prato_id` em Rotina, Agenda, Kanban e Prioridades) |
| Agenda         | `agenda_eventos`, `agenda_conclusoes`, `agenda_fotos`, `agenda_ordem`               |
| Prioridades    | `prioridades`                                                                       |
| Kanban         | `kanban_cartoes`                                                                    |
| Vocabulário    | `vocabulario`, `vocabulario_fotos`                                                  |
| Diário         | `diario`, `diario_fotos`, `academia_checkins`                                       |
| Livros         | `livros`, `livros_entradas`                                                         |
| Linha do Tempo | `linha_periodos`, `linha_eventos`                                                   |
| Hidratação     | `agua_registros`, `agua_metas`                                                      |
| Melhorias      | `melhorias`, `melhorias_fotos`                                                      |
| Início         | `frases`, `modulos_home`                                                            |
| Chama Acesa    | `streak_estado`                                                                     |
| Google Health  | `google_health_tokens`, `google_health_status`, `google_health_dados`               |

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
- 39 ferramentas: Agenda, Diário, Kanban, Prioridades, Linha do Tempo,
  Vocabulário, Livros, Hidratação, Saúde (`saude_consultar`: passos, batimento
  e sono; `sono_registrar`: anota o sono de noite sem pulseira), Livros
  (inclui `livros_atualizar_resumo`, o Resumo do livro), Rotina do Dia (inclui
  `rotina_marcar_pela_skill`, chamada no começo das skills), tempo nas skills
  (`skill_encerrar`, `skills_tempo_consultar`), Pratos da Vida
  (`pratos_balanco`, `alimentacao_registrar`), data atual e panoramas do dia e
  da semana (este traz o balanço dos pratos). Agenda, Kanban e Prioridades
  aceitam `prato` (pelo nome). Melhorias ainda não está no conector.
- **Tempo nas skills** (tabela `skill_sessoes`): `rotina_marcar_pela_skill`
  abre uma sessão (fecha a anterior; chamada repetida da mesma skill dentro do
  teto reaproveita a aberta) e `skill_encerrar` fecha. Sessão esquecida aberta
  conta no máximo o teto da skill (`TETO_SKILL_MIN`: Notícias 15 min,
  Comunicação e Reflexão 20, as outras 45). `skill_encerrar` aceita `minutos`
  (duração real dita pelo usuário) e, se a sessão de hoje já estiver fechada,
  corrige a última. Se a tabela falhar, a marcação da rotina segue.
- O balanço dos pratos repete a regra de `src/features/pratos/calculo.ts`: mudar
  uma exige mudar a outra.
- **De propósito, não apaga nada.** Exclusão só pelo app.
- Publicada com `--no-verify-jwt`, porque a própria função valida o acesso.

### Google Health (antigo Fitbit)

- Traz passos, batimento em repouso e sono dos últimos 5 dias.
- Atualiza pelo botão "Sincronizar agora". Não há atualização programada.
- Sono: além dos minutos, guarda `sono_inicio` (menor início) e `sono_fim` (maior
  fim) dos trechos do dia; o cartão mostra "🌙 22h14 → 4h40". O dia gravado é o
  dia em que acordou, calculado em UTC; a Rotina não usa esse dia, e sim
  `sono_inicio` (deitar) e `sono_fim` (acordar) no fuso do celular.
- **Sono anotado à mão** (`sono_origem`: `pulseira` ou `manual`): nas noites sem
  pulseira, o Claude grava pelo `sono_registrar` na mesma linha do dia em que
  acordou, sem mexer em passos e batimento. Não sobrescreve sono da pulseira;
  se a pulseira trouxer aquela noite depois, ela vale (a sincronização marca
  `pulseira`). A Rotina (deitar/acordar) usa o anotado igual ao da pulseira.
- `google-health-sync` é publicada do jeito normal (exige login).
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

> **Versões no repositório = versões no ar** (baixadas do Supabase em
> 16/12/2026). Ao publicar, respeite a verificação de login de cada uma:
>
> - `sync-compromisso-ht`: publicação normal (chamada pelo app, com login);
> - `receber-conclusao-ht` e `criar-evento-ht`: com `--no-verify-jwt` — são
>   chamadas pelo banco da Home & Tech e validam o segredo `GP_SYNC_HOOK_SECRET`.
>
> Ponto de atenção: `criar-evento-ht` não confere se o evento já existe; se o
> Home & Tech mandar o mesmo aviso duas vezes, o evento é criado em dobro.

---

## 7. Publicação

| O que mudou                     | Como vai ao ar                                               |
| ------------------------------- | ------------------------------------------------------------ |
| Telas (`src/`, `public/`)       | Enviar para a `main` no GitHub. A Cloudflare monta e publica |
| Banco (`supabase/migrations/`)  | Aplicar no Supabase, à parte                                 |
| Funções (`supabase/functions/`) | Automático: enviar para a `main` (GitHub Action)             |

- **Funções:** `.github/workflows/publicar-funcoes.yml` publica no Supabase as
  funções que mudaram a cada envio para a `main`, respeitando o
  `--no-verify-jwt` de `mcp`, `receber-conclusao-ht` e `criar-evento-ht`.
  Precisa do segredo `SUPABASE_ACCESS_TOKEN` no GitHub. Dá para rodar à mão em
  Actions → "Publicar funções no Supabase" (uma função pelo nome, ou "todas").
- **Banco:** não há automação. Enviar para o GitHub **não** aplica migrations;
  rodar o SQL no SQL Editor do Supabase.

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

1. `npm start` não funciona: `serve.mjs` procura um servidor que o app não gera.
   Para testar, usar `npm run dev` ou `npm run preview`.
2. `npm run lint` aponta 4 erros antigos, de tipo `any`, em
   `supabase/functions/mcp/index.ts`. Não impedem a publicação.
3. As telas de erro e de página não encontrada ainda estão em inglês.
4. O app sabe exibir notificações, mas nada as envia.
5. Não há testes automáticos.
