-- Skill Neurociência: passa a ser aceita nos itens da Rotina do Dia
-- ("Marcado quando usar a skill"). Nenhum item é ligado a ela aqui.

alter table public.rotina_itens drop constraint rotina_itens_skills_check;
alter table public.rotina_itens add constraint rotina_itens_skills_check check (
  skills <@ array['noticias', 'ingles', 'comunicacao', 'ancord', 'livros', 'espiritismo', 'neurociencia', 'reflexao']::text[]
);
