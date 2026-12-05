-- ORB-60: áreas do catálogo associadas ao vínculo da pessoa com o condomínio (vinculos_areas).
-- Várias áreas por vínculo, áreas diferentes em condomínios diferentes, qualquer papel, cascata,
-- área inativa, e nenhum acesso direto pela API (a leitura é pela função pessoas_elegiveis).
BEGIN;
SELECT plan(27);

SELECT has_table('public', 'vinculos_areas', 'a tabela vinculos_areas existe');
SELECT col_is_pk('public', 'vinculos_areas', ARRAY['usuario_id', 'condominio_id', 'area_id'],
  'a chave é pessoa, condomínio e área');
SELECT fk_ok('public', 'vinculos_areas', ARRAY['usuario_id', 'condominio_id'],
  'public', 'vinculos', ARRAY['usuario_id', 'condominio_id'], 'a chave estrangeira composta aponta para o vínculo');
SELECT fk_ok('public', 'vinculos_areas', 'area_id', 'public', 'areas_atendimento', 'id', 'a área aponta para o catálogo');
SELECT is(
  (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.vinculos_areas'::regclass),
  TRUE,
  'a RLS está ligada em vinculos_areas'
);

-- A: síndica do Vista e moradora do Aurora. B: prestador do Vista. C: moradora do Vista.
INSERT INTO auth.users (id) VALUES
  ('00000000-0000-0000-0000-000000002301'),
  ('00000000-0000-0000-0000-000000002302'),
  ('00000000-0000-0000-0000-000000002303');
SELECT set_config('teste.vista', id::text, TRUE) FROM condominios WHERE nome = 'Vista';
SELECT set_config('teste.aurora', id::text, TRUE) FROM condominios WHERE nome = 'Aurora';
INSERT INTO vinculos (usuario_id, condominio_id, papel) VALUES
  ('00000000-0000-0000-0000-000000002301', current_setting('teste.vista')::int, 'sindico'),
  ('00000000-0000-0000-0000-000000002301', current_setting('teste.aurora')::int, 'morador'),
  ('00000000-0000-0000-0000-000000002302', current_setting('teste.vista')::int, 'prestador'),
  ('00000000-0000-0000-0000-000000002303', current_setting('teste.vista')::int, 'morador');

-- várias áreas no mesmo vínculo; áreas diferentes em condomínios diferentes; qualquer papel
SELECT lives_ok(
  $$ INSERT INTO vinculos_areas (usuario_id, condominio_id, area_id)
     SELECT '00000000-0000-0000-0000-000000002301', current_setting('teste.vista')::int, a.id
     FROM areas_atendimento a WHERE a.slug IN ('eletrica', 'hidraulica') $$,
  'um vínculo recebe mais de uma área'
);
SELECT is(
  (SELECT count(*) FROM vinculos_areas
   WHERE usuario_id = '00000000-0000-0000-0000-000000002301' AND condominio_id = current_setting('teste.vista')::int),
  2::bigint,
  'a pessoa tem duas áreas no Vista'
);
SELECT lives_ok(
  $$ INSERT INTO vinculos_areas (usuario_id, condominio_id, area_id)
     SELECT '00000000-0000-0000-0000-000000002301', current_setting('teste.aurora')::int, a.id
     FROM areas_atendimento a WHERE a.slug = 'elevadores' $$,
  'a mesma pessoa tem outra área em outro condomínio'
);
SELECT is(
  (SELECT count(*) FROM vinculos_areas
   WHERE usuario_id = '00000000-0000-0000-0000-000000002301' AND condominio_id = current_setting('teste.aurora')::int),
  1::bigint,
  'a pessoa tem uma área no Aurora'
);
SELECT lives_ok(
  $$ INSERT INTO vinculos_areas (usuario_id, condominio_id, area_id)
     SELECT '00000000-0000-0000-0000-000000002302', current_setting('teste.vista')::int, a.id
     FROM areas_atendimento a WHERE a.slug = 'eletrica' $$,
  'o prestador também recebe área (qualquer papel)'
);

-- integridade
SELECT throws_ok(
  $$ INSERT INTO vinculos_areas (usuario_id, condominio_id, area_id)
     SELECT '00000000-0000-0000-0000-000000002301', current_setting('teste.vista')::int, a.id
     FROM areas_atendimento a WHERE a.slug = 'eletrica' $$,
  '23505', NULL, 'a mesma área não entra duas vezes no mesmo vínculo'
);
SELECT throws_ok(
  $$ INSERT INTO vinculos_areas (usuario_id, condominio_id, area_id)
     SELECT '00000000-0000-0000-0000-000000002303', current_setting('teste.aurora')::int, a.id
     FROM areas_atendimento a WHERE a.slug = 'eletrica' $$,
  '23503', NULL, 'sem vínculo naquele condomínio, não há área'
);
SELECT throws_ok(
  $$ INSERT INTO vinculos_areas (usuario_id, condominio_id, area_id)
     VALUES ('00000000-0000-0000-0000-000000002301', current_setting('teste.vista')::int, 999999) $$,
  '23503', NULL, 'área que não existe no catálogo é recusada'
);

-- área inativa: não recebe associação nova, mas as que já existem ficam
INSERT INTO vinculos_areas (usuario_id, condominio_id, area_id)
SELECT '00000000-0000-0000-0000-000000002301', current_setting('teste.vista')::int, a.id
FROM areas_atendimento a WHERE a.slug = 'gas-e-instalacoes';
UPDATE areas_atendimento SET ativo = FALSE WHERE slug = 'gas-e-instalacoes';
SELECT throws_ok(
  $$ INSERT INTO vinculos_areas (usuario_id, condominio_id, area_id)
     SELECT '00000000-0000-0000-0000-000000002303', current_setting('teste.vista')::int, a.id
     FROM areas_atendimento a WHERE a.slug = 'gas-e-instalacoes' $$,
  '23514', NULL, 'área inativa não recebe associação nova'
);
SELECT throws_ok(
  $$ UPDATE vinculos_areas SET area_id = (SELECT id FROM areas_atendimento WHERE slug = 'gas-e-instalacoes')
     WHERE usuario_id = '00000000-0000-0000-0000-000000002301' AND condominio_id = current_setting('teste.vista')::int
       AND area_id = (SELECT id FROM areas_atendimento WHERE slug = 'eletrica') $$,
  '23514', NULL, 'uma associação existente não é movida para área inativa'
);
SELECT lives_ok(
  $$ UPDATE vinculos_areas SET area_id = area_id
     WHERE area_id = (SELECT id FROM areas_atendimento WHERE slug = 'gas-e-instalacoes') $$,
  'reenviar a mesma área inativa não é associação nova'
);
SELECT is(
  (SELECT count(*) FROM vinculos_areas WHERE area_id = (SELECT id FROM areas_atendimento WHERE slug = 'gas-e-instalacoes')),
  1::bigint,
  'a associação que já existia continua depois de a área ser inativada'
);
UPDATE areas_atendimento SET ativo = TRUE WHERE slug = 'gas-e-instalacoes';
SELECT lives_ok(
  $$ INSERT INTO vinculos_areas (usuario_id, condominio_id, area_id)
     SELECT '00000000-0000-0000-0000-000000002303', current_setting('teste.vista')::int, a.id
     FROM areas_atendimento a WHERE a.slug = 'gas-e-instalacoes' $$,
  'reativada, a área volta a receber associação'
);

-- área em uso não é apagada
INSERT INTO vinculos_areas (usuario_id, condominio_id, area_id)
SELECT '00000000-0000-0000-0000-000000002302', current_setting('teste.vista')::int, a.id
FROM areas_atendimento a WHERE a.slug = 'residuos-e-saneamento';
SELECT throws_ok(
  $$ DELETE FROM areas_atendimento WHERE slug = 'residuos-e-saneamento' $$,
  '23503', NULL, 'área associada a um vínculo não é apagada'
);

-- mudar o papel não apaga as áreas
UPDATE vinculos SET papel = 'morador'
WHERE usuario_id = '00000000-0000-0000-0000-000000002302' AND condominio_id = current_setting('teste.vista')::int;
SELECT is(
  (SELECT count(*) FROM vinculos_areas WHERE usuario_id = '00000000-0000-0000-0000-000000002302'),
  2::bigint,
  'trocar o papel do vínculo mantém as áreas'
);

-- cascata: apagar o vínculo apaga as áreas dele e só as dele
DELETE FROM vinculos
WHERE usuario_id = '00000000-0000-0000-0000-000000002301' AND condominio_id = current_setting('teste.vista')::int;
SELECT is(
  (SELECT count(*) FROM vinculos_areas
   WHERE usuario_id = '00000000-0000-0000-0000-000000002301' AND condominio_id = current_setting('teste.vista')::int),
  0::bigint,
  'apagar o vínculo apaga as áreas dele'
);
SELECT is(
  (SELECT count(*) FROM vinculos_areas
   WHERE usuario_id = '00000000-0000-0000-0000-000000002301' AND condominio_id = current_setting('teste.aurora')::int),
  1::bigint,
  'as áreas do mesmo usuário em outro condomínio ficam'
);

-- sem acesso direto pela API: quem está logado não lê nem grava
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000002302","role":"authenticated"}';
SELECT throws_ok($$ SELECT * FROM vinculos_areas $$, '42501', NULL, 'quem está logado não lê vinculos_areas');
SELECT throws_ok(
  $$ INSERT INTO vinculos_areas (usuario_id, condominio_id, area_id)
     VALUES ('00000000-0000-0000-0000-000000002302', current_setting('teste.vista')::int, 1) $$,
  '42501', NULL, 'quem está logado não grava vinculos_areas'
);
SELECT throws_ok($$ UPDATE vinculos_areas SET area_id = area_id $$, '42501', NULL, 'quem está logado não muda vinculos_areas');
SELECT throws_ok($$ DELETE FROM vinculos_areas $$, '42501', NULL, 'quem está logado não apaga de vinculos_areas');
RESET ROLE;
SET LOCAL ROLE anon;
SELECT throws_ok($$ SELECT * FROM vinculos_areas $$, '42501', NULL, 'sem login, não se lê vinculos_areas');

SELECT * FROM finish();
ROLLBACK;
