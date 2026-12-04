-- Ordem manual dos cards da Agenda, por dia. Sem linhas pra um dia = ordem
-- cronológica de sempre. É por (evento, data) porque um evento recorrente pode
-- ficar em posições diferentes em cada dia.
create table public.agenda_ordem (
  evento_id uuid not null references public.agenda_eventos (id) on delete cascade,
  data date not null,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  posicao integer not null,
  primary key (evento_id, data)
);

alter table public.agenda_ordem enable row level security;
create policy "agenda_ordem_own_rows" on public.agenda_ordem
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

create index agenda_ordem_user_data_idx on public.agenda_ordem (user_id, data);
