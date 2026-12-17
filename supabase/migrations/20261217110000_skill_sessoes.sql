-- Tempo em cada skill do Claude: uma linha por sessão (início e fim).
-- Aberta pelo conector em rotina_marcar_pela_skill e fechada por skill_encerrar
-- (ou quando outra skill começa).

create table public.skill_sessoes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  skill text not null,
  inicio timestamptz not null default now(),
  fim timestamptz,
  created_at timestamptz not null default now()
);

create index skill_sessoes_user_inicio on public.skill_sessoes (user_id, inicio);

alter table public.skill_sessoes enable row level security;

create policy "skill_sessoes_own_rows" on public.skill_sessoes
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());
