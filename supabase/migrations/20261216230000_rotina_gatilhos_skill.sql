-- Rotina marcada pelas skills do Claude: cada item diz quais skills o marcam
-- como "Cumpri" (só se estiver vazio — nunca sobrescreve).

alter table public.rotina_itens
  add column skills text[] not null default '{}'
  constraint rotina_itens_skills_check check (
    skills <@ array['noticias', 'ingles', 'comunicacao', 'ancord', 'livros', 'espiritismo', 'reflexao']::text[]
  );

-- Itens do modelo que já existirem, pelo título.
update public.rotina_itens set skills = array['noticias']
 where titulo = 'Café com notícias' and ativo;
update public.rotina_itens set skills = array['ingles']
 where titulo = 'Inglês até 7h30' and ativo;
update public.rotina_itens set skills = array['comunicacao']
 where titulo = 'Treino no carro ~10 min' and ativo;
update public.rotina_itens set skills = array['ancord']
 where titulo = 'Voltando pro almoço' and ativo;
update public.rotina_itens set skills = array['livros', 'espiritismo']
 where titulo = 'Leitura até 21h30' and ativo;
update public.rotina_itens set skills = array['reflexao']
 where titulo = 'Reflexão do dia · empresa → casa' and ativo;
