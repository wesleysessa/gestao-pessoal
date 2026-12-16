-- Pratos da Vida: áreas da vida (vidro = não pode cair; plástico = cai e
-- levanta) alimentadas pelo que já se marca na Rotina, Agenda, Kanban e
-- Hidratação, mais um registro diário curto de alimentação.

create table public.pratos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  nome text not null,
  tipo text not null default 'plastico' check (tipo in ('vidro', 'plastico')),
  -- mesma paleta das etiquetas da Rotina do Dia
  cor text not null default 'cinza',
  ordem integer not null default 0,
  ativo boolean not null default true,
  created_at timestamptz not null default now()
);
create index pratos_user_idx on public.pratos (user_id, ativo, ordem);
alter table public.pratos enable row level security;
create policy "pratos_own_rows" on public.pratos
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

create table public.alimentacao_dias (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  data date not null,
  alcool text check (alcool in ('nao', 'moderado', 'abusei')),
  doce text check (doce in ('nao', 'uma', 'ambas')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, data)
);
alter table public.alimentacao_dias enable row level security;
create policy "alimentacao_dias_own_rows" on public.alimentacao_dias
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create trigger alimentacao_dias_updated_at before update on public.alimentacao_dias
  for each row execute function public.rotina_touch_updated_at();

alter table public.rotina_itens
  add column prato_id uuid references public.pratos (id) on delete set null;
alter table public.agenda_eventos
  add column prato_id uuid references public.pratos (id) on delete set null;
alter table public.kanban_cartoes
  add column prato_id uuid references public.pratos (id) on delete set null;
alter table public.prioridades
  add column prato_id uuid references public.pratos (id) on delete set null;
