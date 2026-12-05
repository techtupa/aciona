-- ORB-57: pessoa_elegivel_na_area. Quem pode ser responsável por uma área em um condomínio: tem a área ativa
-- no vínculo daquele condomínio (vinculos_areas) e tem perfil. Qualquer papel, mesmo com a conta bloqueada.
-- É uma função interna: só as funções do banco a chamam, nunca a API.
BEGIN;
SELECT plan(18);

-- as áreas associadas pelo seed ficam fora: este teste controla exatamente quem é elegível
DELETE FROM vinculos_areas;

SELECT has_function('public', 'pessoa_elegivel_na_area', ARRAY['integer', 'uuid', 'integer'],
  'pessoa_elegivel_na_area existe');
SELECT isnt_definer('public', 'pessoa_elegivel_na_area', ARRAY['integer', 'uuid', 'integer'],
  'não é SECURITY DEFINER: quem a chama já tem o acesso que ela usa');
SELECT volatility_is('public', 'pessoa_elegivel_na_area', ARRAY['integer', 'uuid', 'integer'], 'stable', 'é STABLE');
SELECT function_returns('public', 'pessoa_elegivel_na_area', ARRAY['integer', 'uuid', 'integer'], 'boolean',
  'devolve sim ou não');
SELECT is(has_function_privilege('authenticated', 'public.pessoa_elegivel_na_area(integer,uuid,integer)', 'EXECUTE'),
  FALSE, 'quem está logado não a executa');
SELECT is(has_function_privilege('anon', 'public.pessoa_elegivel_na_area(integer,uuid,integer)', 'EXECUTE'),
  FALSE, 'anon não a executa (nem por PUBLIC)');

-- Vista: Ana prestadora (Elétrica e Hidráulica), Bruno morador com a conta bloqueada (Jardinagem),
-- Carla síndica (Elétrica), Diego prestador com Elétrica mas sem perfil. Elisa: prestadora só do Aurora (Elétrica).
INSERT INTO auth.users (id, banned_until) VALUES
  ('00000000-0000-0000-0000-000000002601', NULL),                      -- Ana
  ('00000000-0000-0000-0000-000000002602', now() + interval '1 day'),  -- Bruno, bloqueado
  ('00000000-0000-0000-0000-000000002603', NULL),                      -- Carla
  ('00000000-0000-0000-0000-000000002604', NULL),                      -- Diego
  ('00000000-0000-0000-0000-000000002605', NULL);                      -- Elisa
SELECT set_config('teste.vista', id::text, TRUE) FROM condominios WHERE nome = 'Vista';
SELECT set_config('teste.aurora', id::text, TRUE) FROM condominios WHERE nome = 'Aurora';
SELECT set_config('teste.eletrica', id::text, TRUE) FROM areas_atendimento WHERE slug = 'eletrica';
SELECT set_config('teste.hidraulica', id::text, TRUE) FROM areas_atendimento WHERE slug = 'hidraulica';
SELECT set_config('teste.jardinagem', id::text, TRUE) FROM areas_atendimento WHERE slug = 'jardinagem-e-areas-externas';
INSERT INTO perfis (id, nome_completo) VALUES
  ('00000000-0000-0000-0000-000000002601', 'Ana Prestadora'),
  ('00000000-0000-0000-0000-000000002602', 'Bruno Morador'),
  ('00000000-0000-0000-0000-000000002603', 'Carla Síndica'),
  ('00000000-0000-0000-0000-000000002605', 'Elisa Prestadora');
INSERT INTO vinculos (usuario_id, condominio_id, papel) VALUES
  ('00000000-0000-0000-0000-000000002601', current_setting('teste.vista')::int, 'prestador'),
  ('00000000-0000-0000-0000-000000002602', current_setting('teste.vista')::int, 'morador'),
  ('00000000-0000-0000-0000-000000002603', current_setting('teste.vista')::int, 'sindico'),
  ('00000000-0000-0000-0000-000000002604', current_setting('teste.vista')::int, 'prestador'),
  ('00000000-0000-0000-0000-000000002605', current_setting('teste.aurora')::int, 'prestador');
INSERT INTO vinculos_areas (usuario_id, condominio_id, area_id) VALUES
  ('00000000-0000-0000-0000-000000002601', current_setting('teste.vista')::int, current_setting('teste.eletrica')::int),
  ('00000000-0000-0000-0000-000000002601', current_setting('teste.vista')::int, current_setting('teste.hidraulica')::int),
  ('00000000-0000-0000-0000-000000002602', current_setting('teste.vista')::int, current_setting('teste.jardinagem')::int),
  ('00000000-0000-0000-0000-000000002603', current_setting('teste.vista')::int, current_setting('teste.eletrica')::int),
  ('00000000-0000-0000-0000-000000002604', current_setting('teste.vista')::int, current_setting('teste.eletrica')::int),
  ('00000000-0000-0000-0000-000000002605', current_setting('teste.aurora')::int, current_setting('teste.eletrica')::int);

SELECT is(
  pessoa_elegivel_na_area(current_setting('teste.vista')::int, '00000000-0000-0000-0000-000000002601',
    current_setting('teste.eletrica')::int),
  TRUE, 'a prestadora com a área no vínculo é elegível');
SELECT is(
  pessoa_elegivel_na_area(current_setting('teste.vista')::int, '00000000-0000-0000-0000-000000002601',
    current_setting('teste.hidraulica')::int),
  TRUE, 'a mesma pessoa é elegível em outra área do vínculo');
SELECT is(
  pessoa_elegivel_na_area(current_setting('teste.vista')::int, '00000000-0000-0000-0000-000000002601',
    current_setting('teste.jardinagem')::int),
  FALSE, 'área que a pessoa não tem no vínculo não vale');
SELECT is(
  pessoa_elegivel_na_area(current_setting('teste.vista')::int, '00000000-0000-0000-0000-000000002602',
    current_setting('teste.jardinagem')::int),
  TRUE, 'morador com a conta bloqueada é elegível: o bloqueio não tira a elegibilidade');
SELECT is(
  pessoa_elegivel_na_area(current_setting('teste.vista')::int, '00000000-0000-0000-0000-000000002603',
    current_setting('teste.eletrica')::int),
  TRUE, 'o síndico também é elegível: o papel não importa');
SELECT is(
  pessoa_elegivel_na_area(current_setting('teste.vista')::int, '00000000-0000-0000-0000-000000002604',
    current_setting('teste.eletrica')::int),
  FALSE, 'sem perfil não há nome para mostrar, então não é elegível');
SELECT is(
  pessoa_elegivel_na_area(current_setting('teste.vista')::int, '00000000-0000-0000-0000-000000002605',
    current_setting('teste.eletrica')::int),
  FALSE, 'quem só tem a área em outro condomínio não é elegível neste');
SELECT is(
  pessoa_elegivel_na_area(current_setting('teste.aurora')::int, '00000000-0000-0000-0000-000000002605',
    current_setting('teste.eletrica')::int),
  TRUE, 'no condomínio dela, a mesma área vale');
SELECT is(
  pessoa_elegivel_na_area(current_setting('teste.vista')::int, '00000000-0000-0000-0000-000000002699',
    current_setting('teste.eletrica')::int),
  FALSE, 'pessoa que não existe não é elegível');
SELECT is(
  pessoa_elegivel_na_area(current_setting('teste.vista')::int, NULL, current_setting('teste.eletrica')::int),
  FALSE, 'sem pessoa a resposta é não, nunca nula');

-- área inativa sai de uso (ORB-54): ninguém é elegível a ela
UPDATE areas_atendimento SET ativo = FALSE WHERE id = current_setting('teste.hidraulica')::int;
SELECT is(
  pessoa_elegivel_na_area(current_setting('teste.vista')::int, '00000000-0000-0000-0000-000000002601',
    current_setting('teste.hidraulica')::int),
  FALSE, 'área inativa não tem elegíveis');
SELECT is(
  pessoa_elegivel_na_area(current_setting('teste.vista')::int, '00000000-0000-0000-0000-000000002601',
    current_setting('teste.eletrica')::int),
  TRUE, 'as outras áreas da pessoa continuam valendo');

SELECT * FROM finish();
ROLLBACK;
