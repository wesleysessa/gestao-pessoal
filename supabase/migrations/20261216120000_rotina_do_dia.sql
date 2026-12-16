-- Rotina do Dia: o "modelo" do dia (itens com horário, etiqueta e descrição)
-- e o registro de cada dia — cumpri, cumpri diferente do planejado (com o que
-- aconteceu e por quê) ou não cumpri.

create table public.rotina_itens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  horario time,
  -- texto curto embaixo do horário ("ida ao trabalho", "alarme")
  rotulo_horario text,
  titulo text not null,
  categoria text,
  -- cor da etiqueta (chave de uma paleta fixa do app)
  cor text not null default 'cinza',
  descricao text,
  -- dias da semana em que vale (0 = domingo … 6 = sábado); null = todo dia
  dias_semana smallint[],
  -- quando o Diário falar de algum destes termos, o item é marcado como cumprido
  palavras_chave text[] not null default '{}',
  destaque boolean not null default false,
  ordem integer not null default 0,
  ativo boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index rotina_itens_user_idx on public.rotina_itens (user_id, ativo, ordem);
alter table public.rotina_itens enable row level security;
create policy "rotina_itens_own_rows" on public.rotina_itens
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

create table public.rotina_registros (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  item_id uuid not null references public.rotina_itens (id) on delete cascade,
  data date not null,
  status text not null check (status in ('feito', 'diferente', 'nao_feito')),
  o_que_houve text,
  motivo text,
  origem text not null default 'manual' check (origem in ('manual', 'diario', 'claude')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (item_id, data)
);

create index rotina_registros_user_data_idx on public.rotina_registros (user_id, data);
alter table public.rotina_registros enable row level security;
create policy "rotina_registros_own_rows" on public.rotina_registros
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

create or replace function public.rotina_touch_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

create trigger rotina_itens_updated_at before update on public.rotina_itens
  for each row execute function public.rotina_touch_updated_at();
create trigger rotina_registros_updated_at before update on public.rotina_registros
  for each row execute function public.rotina_touch_updated_at();
