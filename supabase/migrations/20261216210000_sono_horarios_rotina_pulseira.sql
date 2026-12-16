-- Sono pela pulseira: horário em que pegou no sono / acordou (Google Health)
-- e item da Rotina do Dia marcado sozinho pelo horário de dormir.

alter table public.google_health_dados
  add column sono_inicio timestamptz,
  add column sono_fim timestamptz;

-- Horário limite pra pegar no sono (null = item não ligado à pulseira).
alter table public.rotina_itens add column sono_limite time;

-- Só um item ativo por usuário pode ficar ligado à pulseira.
create unique index rotina_itens_um_sono_por_usuario
  on public.rotina_itens (user_id)
  where sono_limite is not null and ativo;

alter table public.rotina_registros drop constraint rotina_registros_origem_check;
alter table public.rotina_registros add constraint rotina_registros_origem_check
  check (origem in ('manual', 'diario', 'claude', 'pulseira'));

-- Item do modelo "Deitar até 22h" que já existir já nasce ligado (22h30).
update public.rotina_itens r
   set sono_limite = '22:30'
 where r.id in (
   select distinct on (user_id) id
     from public.rotina_itens
    where titulo = 'Deitar até 22h' and ativo
    order by user_id, created_at
 );
