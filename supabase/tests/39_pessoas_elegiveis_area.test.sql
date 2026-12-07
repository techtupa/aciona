-- ORB-116: pessoas_elegiveis por área. p_area_id filtra quem atende a área; p_area_primeiro traz o condomínio
-- inteiro, marcando em atende_area quem vai primeiro. Sem os dois, a lista é a mesma de antes.
BEGIN;
SELECT plan(10);

-- as áreas associadas pelo seed ficam fora: este teste controla exatamente quem é elegível
DELETE FROM vinculos_areas;

-- Vista: Sérgio (síndico), Ana (Hidráulica), Bia (Elétrica e Hidráulica), Caio (Elétrica) e Gil (só área inativa).
INSERT INTO auth.users (id) VALUES
  ('00000000-0000-0000-0000-000000003801'),  -- Sérgio
  ('00000000-0000-0000-0000-000000003802'),  -- Ana
  ('00000000-0000-0000-0000-000000003803'),  -- Bia
  ('00000000-0000-0000-0000-000000003804'),  -- Caio
  ('00000000-0000-0000-0000-000000003805');  -- Gil
SELECT set_config('teste.vista', id::text, TRUE) FROM condominios WHERE nome = 'Vista';
SELECT set_config('teste.eletrica', id::text, TRUE) FROM areas_atendimento WHERE slug = 'eletrica';
SELECT set_config('teste.hidraulica', id::text, TRUE) FROM areas_atendimento WHERE slug = 'hidraulica';
SELECT set_config('teste.gas', id::text, TRUE) FROM areas_atendimento WHERE slug = 'gas-e-instalacoes';
INSERT INTO perfis (id, nome_completo) VALUES
  ('00000000-0000-0000-0000-000000003802', 'Ana Encanadora'),
  ('00000000-0000-0000-0000-000000003803', 'Bia Faz-Tudo'),
  ('00000000-0000-0000-0000-000000003804', 'Caio Eletricista'),
  ('00000000-0000-0000-0000-000000003805', 'Gil do Gás');
INSERT INTO vinculos (usuario_id, condominio_id, papel) VALUES
  ('00000000-0000-0000-0000-000000003801', current_setting('teste.vista')::int, 'sindico'),
  ('00000000-0000-0000-0000-000000003802', current_setting('teste.vista')::int, 'prestador'),
  ('00000000-0000-0000-0000-000000003803', current_setting('teste.vista')::int, 'prestador'),
  ('00000000-0000-0000-0000-000000003804', current_setting('teste.vista')::int, 'prestador'),
  ('00000000-0000-0000-0000-000000003805', current_setting('teste.vista')::int, 'prestador');
INSERT INTO vinculos_areas (usuario_id, condominio_id, area_id) VALUES
  ('00000000-0000-0000-0000-000000003802', current_setting('teste.vista')::int, current_setting('teste.hidraulica')::int),
  ('00000000-0000-0000-0000-000000003803', current_setting('teste.vista')::int, current_setting('teste.eletrica')::int),
  ('00000000-0000-0000-0000-000000003803', current_setting('teste.vista')::int, current_setting('teste.hidraulica')::int),
  ('00000000-0000-0000-0000-000000003804', current_setting('teste.vista')::int, current_setting('teste.eletrica')::int),
  ('00000000-0000-0000-0000-000000003805', current_setting('teste.vista')::int, current_setting('teste.gas')::int);
UPDATE areas_atendimento SET ativo = FALSE WHERE id = current_setting('teste.gas')::int;

SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000003801","role":"authenticated"}';

-- sem os dois parâmetros
SELECT results_eq(
  $$ SELECT nome_completo, atende_area FROM pessoas_elegiveis(current_setting('teste.vista')::int) $$,
  $$ VALUES ('Ana Encanadora', FALSE), ('Bia Faz-Tudo', FALSE), ('Caio Eletricista', FALSE) $$,
  'sem área pedida: todos, em ordem de nome, ninguém marcado'
);

-- p_area_id filtra
SELECT results_eq(
  $$ SELECT nome_completo, atende_area
     FROM pessoas_elegiveis(current_setting('teste.vista')::int, p_area_id => current_setting('teste.eletrica')::int) $$,
  $$ VALUES ('Bia Faz-Tudo', TRUE), ('Caio Eletricista', TRUE) $$,
  'com p_area_id: só quem atende a área'
);
SELECT is(
  (SELECT jsonb_array_length(areas)
   FROM pessoas_elegiveis(current_setting('teste.vista')::int, p_area_id => current_setting('teste.eletrica')::int)
   WHERE nome_completo = 'Bia Faz-Tudo'),
  2,
  'o filtro não corta as outras áreas da pessoa'
);
SELECT results_eq(
  $$ SELECT nome_completo
     FROM pessoas_elegiveis(current_setting('teste.vista')::int, 'caio', current_setting('teste.eletrica')::int) $$,
  $$ VALUES ('Caio Eletricista') $$,
  'o filtro se soma à busca'
);
SELECT is_empty(
  $$ SELECT * FROM pessoas_elegiveis(current_setting('teste.vista')::int, p_area_id => current_setting('teste.gas')::int) $$,
  'área inativa no filtro: lista vazia'
);
SELECT is_empty(
  $$ SELECT * FROM pessoas_elegiveis(current_setting('teste.vista')::int, p_area_id => 999999) $$,
  'área que não existe no filtro: lista vazia, sem erro'
);

-- p_area_primeiro ordena
SELECT results_eq(
  $$ SELECT nome_completo, atende_area
     FROM pessoas_elegiveis(current_setting('teste.vista')::int, p_area_primeiro => current_setting('teste.eletrica')::int) $$,
  $$ VALUES ('Bia Faz-Tudo', TRUE), ('Caio Eletricista', TRUE), ('Ana Encanadora', FALSE) $$,
  'com p_area_primeiro: o condomínio todo, quem atende a área primeiro'
);
SELECT results_eq(
  $$ SELECT nome_completo, atende_area
     FROM pessoas_elegiveis(current_setting('teste.vista')::int, p_area_primeiro => 999999) $$,
  $$ VALUES ('Ana Encanadora', FALSE), ('Bia Faz-Tudo', FALSE), ('Caio Eletricista', FALSE) $$,
  'área que não existe na ordem: ninguém vem primeiro'
);

-- os parâmetros não abrem acesso
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000003802","role":"authenticated"}';
SELECT throws_ok(
  $$ SELECT * FROM pessoas_elegiveis(current_setting('teste.vista')::int, p_area_id => current_setting('teste.eletrica')::int) $$,
  '42501', NULL, 'quem não é síndico não consulta pelo filtro'
);
SELECT throws_ok(
  $$ SELECT * FROM pessoas_elegiveis(current_setting('teste.vista')::int, p_area_primeiro => current_setting('teste.eletrica')::int) $$,
  '42501', NULL, 'nem pela ordem'
);
RESET ROLE;

SELECT * FROM finish();
ROLLBACK;
