-- Sono anotado à mão (pelo Claude) nas noites em que o Wesley dormiu sem a
-- pulseira. Fica na mesma tabela do Saúde; `sono_origem` diz de onde veio.
-- Se a pulseira depois trouxer o sono daquela noite, ela vale e sobrescreve.

alter table public.google_health_dados
  add column sono_origem text check (sono_origem in ('pulseira', 'manual'));

update public.google_health_dados
   set sono_origem = 'pulseira'
 where sono_minutos is not null;
