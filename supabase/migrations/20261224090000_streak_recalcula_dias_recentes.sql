-- Chama Acesa: refaz a conta dos últimos 7 dias a cada abertura do app.
--
-- Antes, cada dia era fechado uma única vez. Registrar o diário de ontem hoje
-- de manhã, depois de o app já ter aberto, não contava: a chama zerava e não
-- voltava. Agora guardamos um ponto de partida ("base") e recalculamos dele
-- até ontem, então registros atrasados em até 7 dias entram na conta.
--
-- A regra (3 de 5 tarefas) não muda e segue duplicada em
-- src/features/streak/hooks.ts.

alter table public.streak_estado
  add column if not exists base_dia date,
  add column if not exists base_streak int not null default 0,
  add column if not exists base_cristais int not null default 0;

-- Diz se o usuário logado cumpriu ao menos 3 das 5 tarefas no dia.
create or replace function public.streak_dia_cumprido(dia date, fuso text)
returns boolean
language plpgsql
stable
security invoker
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  concluidas int := 0;
  meta_ml int;
  total_ml bigint;
  qtd_melhorias int;
begin
  if exists (select 1 from public.vocabulario where user_id = uid and data = dia) then
    concluidas := concluidas + 1;
  end if;
  if exists (select 1 from public.diario where user_id = uid and data = dia) then
    concluidas := concluidas + 1;
  end if;
  if exists (select 1 from public.livros where user_id = uid and data = dia)
     or exists (select 1 from public.livros_entradas where user_id = uid and data = dia)
     or exists (select 1 from public.skill_sessoes
                 where user_id = uid and skill = 'livros'
                   and (inicio at time zone fuso)::date = dia) then
    concluidas := concluidas + 1;
  end if;

  select quantidade_ml into meta_ml
  from public.agua_metas
  where user_id = uid and vigente_desde <= dia
  order by vigente_desde desc
  limit 1;

  if meta_ml is not null then
    select coalesce(sum(quantidade_ml), 0) into total_ml
    from public.agua_registros
    where user_id = uid and (registrado_em at time zone fuso)::date = dia;
    if total_ml >= meta_ml * 0.5 then
      concluidas := concluidas + 1;
    end if;
  end if;

  select count(*) into qtd_melhorias
  from public.melhorias
  where user_id = uid and (created_at at time zone fuso)::date = dia;
  if qtd_melhorias >= 2 then
    concluidas := concluidas + 1;
  end if;

  return concluidas >= 3;
end;
$$;

create or replace function public.sync_streak(fuso text default 'America/Sao_Paulo')
returns public.streak_estado
language plpgsql
security invoker
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  estado public.streak_estado;
  d date;
  seguidos int := 0;
  hoje_local date := (now() at time zone fuso)::date;
begin
  select * into estado from public.streak_estado where user_id = uid;
  if not found then
    insert into public.streak_estado (user_id, ultimo_dia_processado, base_dia)
    values (uid, hoje_local - 1, hoje_local - 1)
    returning * into estado;
  end if;

  -- Primeira vez depois desta mudança: a base é o dia anterior à sequência
  -- de dias cumpridos que termina no último dia já fechado.
  if estado.base_dia is null then
    d := coalesce(estado.ultimo_dia_processado, hoje_local - 1);
    while seguidos < 1000 and public.streak_dia_cumprido(d, fuso) loop
      seguidos := seguidos + 1;
      d := d - 1;
    end loop;
    estado.base_dia := d;
    estado.base_streak := greatest(estado.streak_atual - seguidos, 0);
    -- Desconta os cristais que a conta abaixo vai dar de novo.
    estado.base_cristais := greatest(
      estado.cristais_disponiveis
        - ((estado.base_streak + seguidos) / 14 - estado.base_streak / 14),
      0);
  end if;

  estado.streak_atual := estado.base_streak;
  estado.cristais_disponiveis := estado.base_cristais;

  d := estado.base_dia + 1;
  while d < hoje_local loop
    if public.streak_dia_cumprido(d, fuso) then
      estado.streak_atual := estado.streak_atual + 1;
      if estado.streak_atual % 14 = 0 then
        estado.cristais_disponiveis := estado.cristais_disponiveis + 1;
      end if;
    elsif estado.cristais_disponiveis > 0 then
      estado.cristais_disponiveis := estado.cristais_disponiveis - 1;
      -- dia perdoado: chama não apaga nem avança
    else
      estado.streak_atual := 0;
    end if;

    estado.recorde := greatest(estado.recorde, estado.streak_atual);

    -- Dias com mais de uma semana ficam fechados de vez e viram a nova base.
    if d < hoje_local - 7 then
      estado.base_dia := d;
      estado.base_streak := estado.streak_atual;
      estado.base_cristais := estado.cristais_disponiveis;
    end if;

    d := d + 1;
  end loop;

  estado.ultimo_dia_processado := hoje_local - 1;
  estado.updated_at := now();

  update public.streak_estado set
    streak_atual = estado.streak_atual,
    recorde = estado.recorde,
    cristais_disponiveis = estado.cristais_disponiveis,
    ultimo_dia_processado = estado.ultimo_dia_processado,
    base_dia = estado.base_dia,
    base_streak = estado.base_streak,
    base_cristais = estado.base_cristais,
    updated_at = estado.updated_at
  where user_id = uid;

  return estado;
end;
$$;
