-- Exceções de evento recorrente: datas em que a série NÃO aparece.
-- Alterar uma ocorrência só daquele dia = a série ganha a data em `excecoes`
-- e nasce um evento avulso com a versão alterada. Excluir só aquele dia =
-- só a exceção. Assim mexer num mês não arrasta os meses seguintes.
alter table public.agenda_eventos
  add column if not exists excecoes date[] not null default '{}';

-- Conserto único: a série "Cota Condominial" (vence todo dia 5) foi arrastada
-- inteira para o dia 7 ao alterar só o pagamento de dezembro/2026.
-- Volta a série para o dia 5, mantém dezembro como avulso no dia 7 (com a
-- conclusão já marcada) e tira o dia 5/12 da série.
do $$
declare
  serie record;
  inicio date;
  avulso uuid;
begin
  for serie in
    select * from public.agenda_eventos
    where titulo ilike 'cota condominial%'
      and recorrencia = 'mensal'
      and extract(day from data) = 7
  loop
    -- primeiro dia 5 já concluído (histórico de antes da alteração), senão 05/12/2026
    select least(coalesce(min(c.data), date '2026-12-05'), date '2026-12-05') into inicio
    from public.agenda_conclusoes c
    where c.evento_id = serie.id and extract(day from c.data) = 5;

    insert into public.agenda_eventos (
      user_id, titulo, descricao, local, dia_inteiro, data, hora_inicio, hora_fim,
      cor, recorrencia, lembrete_minutos, aniversario, destaque, radar, escopo, prato_id
    ) values (
      serie.user_id, serie.titulo, serie.descricao, serie.local, serie.dia_inteiro,
      date '2026-12-07', serie.hora_inicio, serie.hora_fim, serie.cor, 'nenhuma',
      serie.lembrete_minutos, serie.aniversario, serie.destaque, serie.radar,
      serie.escopo, serie.prato_id
    ) returning id into avulso;

    update public.agenda_conclusoes set evento_id = avulso
    where evento_id = serie.id and data = date '2026-12-07';
    update public.agenda_ordem set evento_id = avulso
    where evento_id = serie.id and data = date '2026-12-07';
    -- conclusões de outros dias 7 (caso já tenham sido marcadas) voltam para o dia 5
    update public.agenda_conclusoes set data = data - 2
    where evento_id = serie.id and extract(day from data) = 7;

    update public.agenda_eventos
    set data = inicio,
        excecoes = array[date '2026-12-05'],
        updated_at = now()
    where id = serie.id;
  end loop;
end $$;
