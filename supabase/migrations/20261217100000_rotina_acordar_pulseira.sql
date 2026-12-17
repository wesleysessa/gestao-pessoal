-- Acordar pela pulseira: item da Rotina do Dia marcado sozinho pelo horário
-- em que acordou (google_health_dados.sono_fim), igual ao "Deitar até 22h".

-- Horário limite pra acordar (null = item não ligado ao despertar da pulseira).
alter table public.rotina_itens add column acordar_limite time;

-- Só um item ativo por usuário pode ficar ligado ao despertar.
create unique index rotina_itens_um_acordar_por_usuario
  on public.rotina_itens (user_id)
  where acordar_limite is not null and ativo;

-- Item do modelo "Acordar e atividade física" que já existir já nasce ligado
-- (rotina às 4h15, limite 4h45 — mesma folga de 30 min do deitar).
update public.rotina_itens r
   set acordar_limite = '04:45'
 where r.id in (
   select distinct on (user_id) id
     from public.rotina_itens
    where titulo ilike 'Acordar%' and ativo
    order by user_id, created_at
 );
