-- ORB-57: desassociar_responsavel. O síndico do condomínio, com a conta ativa, encerra o responsável de uma área.
-- O pedido traz a designação que o cliente viu: a linha fecha, não se apaga. Repetir não muda nada.
BEGIN;
SELECT plan(32);

-- as áreas associadas pelo seed ficam fora: este teste controla exatamente quem é elegível
DELETE FROM vinculos_areas;

-- as designações do seed ficam fora: este teste controla exatamente quem é responsável
-- (o gatilho do histórico barra o DELETE, então ele sai de cena só dentro desta transação, que termina em ROLLBACK)
ALTER TABLE designacoes_responsavel DISABLE TRIGGER trg_designacoes_responsavel_historico;
DELETE FROM designacoes_responsavel;
ALTER TABLE designacoes_responsavel ENABLE TRIGGER trg_designacoes_responsavel_historico;

SELECT has_function('public', 'desassociar_responsavel', ARRAY['integer', 'integer', 'integer'],
  'desassociar_responsavel existe');
SELECT is_definer('public', 'desassociar_responsavel', ARRAY['integer', 'integer', 'integer'], 'é SECURITY DEFINER');
SELECT is(
  (SELECT proconfig FROM pg_proc WHERE oid = 'public.desassociar_responsavel(integer,integer,integer)'::regprocedure),
  ARRAY['search_path=""'],
  'o search_path é vazio'
);
SELECT is(has_function_privilege('authenticated', 'public.desassociar_responsavel(integer,integer,integer)', 'EXECUTE'),
  TRUE, 'quem está logado executa');
SELECT is(has_function_privilege('anon', 'public.desassociar_responsavel(integer,integer,integer)', 'EXECUTE'),
  FALSE, 'anon não executa (nem por PUBLIC)');
SELECT is(
  pg_get_function_result('public.desassociar_responsavel(integer,integer,integer)'::regprocedure),
  'TABLE(alterado boolean)',
  'devolve só se houve mudança'
);

-- Vista: Sérgio (síndico), Sandra (síndica banida), Ana (prestadora: Elétrica e Hidráulica), Bruno (prestador: Elétrica),
-- Dora (moradora). Aurora: Tânia (síndica) e Elisa (prestadora: Elétrica).
INSERT INTO auth.users (id, banned_until) VALUES
  ('00000000-0000-0000-0000-000000002801', NULL),                      -- Sérgio
  ('00000000-0000-0000-0000-000000002802', now() + interval '1 day'),  -- Sandra, bloqueada
  ('00000000-0000-0000-0000-000000002803', NULL),                      -- Tânia
  ('00000000-0000-0000-0000-000000002805', NULL),                      -- Ana
  ('00000000-0000-0000-0000-000000002806', NULL),                      -- Bruno
  ('00000000-0000-0000-0000-000000002808', NULL),                      -- Dora
  ('00000000-0000-0000-0000-000000002809', NULL);                      -- Elisa
SELECT set_config('teste.vista', id::text, TRUE) FROM condominios WHERE nome = 'Vista';
SELECT set_config('teste.aurora', id::text, TRUE) FROM condominios WHERE nome = 'Aurora';
SELECT set_config('teste.eletrica', id::text, TRUE) FROM areas_atendimento WHERE slug = 'eletrica';
SELECT set_config('teste.hidraulica', id::text, TRUE) FROM areas_atendimento WHERE slug = 'hidraulica';
INSERT INTO perfis (id, nome_completo) VALUES
  ('00000000-0000-0000-0000-000000002801', 'Sérgio Síndico'),
  ('00000000-0000-0000-0000-000000002805', 'Ana Prestadora'),
  ('00000000-0000-0000-0000-000000002806', 'Bruno Prestador'),
  ('00000000-0000-0000-0000-000000002809', 'Elisa Prestadora');
INSERT INTO vinculos (usuario_id, condominio_id, papel) VALUES
  ('00000000-0000-0000-0000-000000002801', current_setting('teste.vista')::int, 'sindico'),
  ('00000000-0000-0000-0000-000000002802', current_setting('teste.vista')::int, 'sindico'),
  ('00000000-0000-0000-0000-000000002803', current_setting('teste.aurora')::int, 'sindico'),
  ('00000000-0000-0000-0000-000000002805', current_setting('teste.vista')::int, 'prestador'),
  ('00000000-0000-0000-0000-000000002806', current_setting('teste.vista')::int, 'prestador'),
  ('00000000-0000-0000-0000-000000002808', current_setting('teste.vista')::int, 'morador'),
  ('00000000-0000-0000-0000-000000002809', current_setting('teste.aurora')::int, 'prestador');
INSERT INTO vinculos_areas (usuario_id, condominio_id, area_id) VALUES
  ('00000000-0000-0000-0000-000000002805', current_setting('teste.vista')::int, current_setting('teste.eletrica')::int),
  ('00000000-0000-0000-0000-000000002805', current_setting('teste.vista')::int, current_setting('teste.hidraulica')::int),
  ('00000000-0000-0000-0000-000000002806', current_setting('teste.vista')::int, current_setting('teste.eletrica')::int),
  ('00000000-0000-0000-0000-000000002809', current_setting('teste.aurora')::int, current_setting('teste.eletrica')::int);

-- a Tânia designa a Elisa no Aurora; o Sérgio designa a Ana na Elétrica do Vista
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000002803","role":"authenticated"}';
SELECT lives_ok(
  $$ SELECT * FROM definir_responsavel(current_setting('teste.aurora')::int, current_setting('teste.eletrica')::int,
       '00000000-0000-0000-0000-000000002809', NULL) $$,
  'a síndica do Aurora designa a Elisa');
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000002801","role":"authenticated"}';
SELECT lives_ok(
  $$ SELECT * FROM definir_responsavel(current_setting('teste.vista')::int, current_setting('teste.eletrica')::int,
       '00000000-0000-0000-0000-000000002805', NULL) $$,
  'o Sérgio designa a Ana');
RESET ROLE;
SELECT set_config('teste.d_aurora', id::text, TRUE) FROM designacoes_responsavel
WHERE condominio_id = current_setting('teste.aurora')::int;
SELECT set_config('teste.d_ana', id::text, TRUE) FROM designacoes_responsavel
WHERE condominio_id = current_setting('teste.vista')::int AND area_id = current_setting('teste.eletrica')::int;

-- desassociar com a designação que o Sérgio viu
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000002801","role":"authenticated"}';
SELECT is(
  (SELECT alterado FROM desassociar_responsavel(current_setting('teste.vista')::int, current_setting('teste.eletrica')::int,
     current_setting('teste.d_ana')::int)),
  TRUE, 'desassociar a designação aberta muda');
RESET ROLE;
SELECT is(
  (SELECT count(*) FROM designacoes_responsavel
   WHERE id = current_setting('teste.d_ana')::int AND fim_motivo = 'desassociada' AND fim_em IS NOT NULL
     AND encerrado_por = '00000000-0000-0000-0000-000000002801'),
  1::bigint, 'a linha fecha como desassociada, com a data e o autor');
SELECT is(
  (SELECT count(*) FROM designacoes_responsavel
   WHERE condominio_id = current_setting('teste.vista')::int AND area_id = current_setting('teste.eletrica')::int),
  1::bigint, 'desassociar não apaga: o histórico continua');

-- repetir (clique duplo, nova tentativa) não muda nada
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000002801","role":"authenticated"}';
SELECT is(
  (SELECT alterado FROM desassociar_responsavel(current_setting('teste.vista')::int, current_setting('teste.eletrica')::int,
     current_setting('teste.d_ana')::int)),
  FALSE, 'repetir a desassociação não muda nada');
RESET ROLE;
SELECT is(
  (SELECT count(*) FROM designacoes_responsavel
   WHERE condominio_id = current_setting('teste.vista')::int AND area_id = current_setting('teste.eletrica')::int),
  1::bigint, 'repetir não acrescenta nem altera linha');

-- a área vazia recebe outro responsável; a desassociação antiga repetida não mexe nele
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000002801","role":"authenticated"}';
SELECT is(
  (SELECT alterado FROM definir_responsavel(current_setting('teste.vista')::int, current_setting('teste.eletrica')::int,
     '00000000-0000-0000-0000-000000002806', NULL)),
  TRUE, 'depois de desassociar, a área recebe outro responsável');
RESET ROLE;
SELECT set_config('teste.d_bruno', id::text, TRUE) FROM designacoes_responsavel
WHERE condominio_id = current_setting('teste.vista')::int AND area_id = current_setting('teste.eletrica')::int
  AND fim_em IS NULL;
SELECT is(
  (SELECT count(*) FROM designacoes_responsavel
   WHERE condominio_id = current_setting('teste.vista')::int AND area_id = current_setting('teste.eletrica')::int),
  2::bigint, 'o histórico guarda a Ana desassociada e o Bruno');
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000002801","role":"authenticated"}';
SELECT is(
  (SELECT alterado FROM desassociar_responsavel(current_setting('teste.vista')::int, current_setting('teste.eletrica')::int,
     current_setting('teste.d_ana')::int)),
  FALSE, 'repetir a desassociação antiga continua sem mudar nada');
RESET ROLE;
SELECT is(
  (SELECT count(*) FROM designacoes_responsavel WHERE id = current_setting('teste.d_bruno')::int AND fim_em IS NULL),
  1::bigint, 'e não mexe no Bruno');

-- a versão que o cliente viu já foi substituída: conflito
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000002801","role":"authenticated"}';
SELECT lives_ok(
  $$ SELECT * FROM definir_responsavel(current_setting('teste.vista')::int, current_setting('teste.eletrica')::int,
       '00000000-0000-0000-0000-000000002805', current_setting('teste.d_bruno')::int) $$,
  'o Bruno é substituído pela Ana');
SELECT throws_ok(
  $$ SELECT * FROM desassociar_responsavel(current_setting('teste.vista')::int, current_setting('teste.eletrica')::int,
       current_setting('teste.d_bruno')::int) $$,
  '23505', NULL, 'desassociar uma versão que já foi substituída é conflito');
RESET ROLE;
SELECT is(
  (SELECT count(*) FROM designacoes_responsavel
   WHERE condominio_id = current_setting('teste.vista')::int AND area_id = current_setting('teste.eletrica')::int
     AND fim_em IS NULL AND usuario_id = '00000000-0000-0000-0000-000000002805'),
  1::bigint, 'o conflito não desassocia a Ana');

-- designação que não é desta área e deste condomínio
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000002801","role":"authenticated"}';
SELECT throws_ok(
  $$ SELECT * FROM desassociar_responsavel(current_setting('teste.vista')::int, current_setting('teste.eletrica')::int,
       999999) $$,
  'P0002', NULL, 'designação que não existe é recusada');
SELECT throws_ok(
  $$ SELECT * FROM desassociar_responsavel(current_setting('teste.vista')::int, current_setting('teste.eletrica')::int,
       current_setting('teste.d_aurora')::int) $$,
  'P0002', NULL, 'designação de outro condomínio é recusada como se não existisse');
SELECT throws_ok(
  $$ SELECT * FROM desassociar_responsavel(current_setting('teste.vista')::int, current_setting('teste.hidraulica')::int,
       current_setting('teste.d_bruno')::int) $$,
  'P0002', NULL, 'designação de outra área é recusada');
SELECT throws_ok(
  $$ SELECT * FROM desassociar_responsavel(current_setting('teste.vista')::int, 999999, 1) $$,
  'P0002', NULL, 'área que não existe é recusada');

-- área inativa: desassociar continua possível
SELECT lives_ok(
  $$ SELECT * FROM definir_responsavel(current_setting('teste.vista')::int, current_setting('teste.hidraulica')::int,
       '00000000-0000-0000-0000-000000002805', NULL) $$,
  'a Ana também responde pela Hidráulica');
RESET ROLE;
SELECT set_config('teste.d_hidr', id::text, TRUE) FROM designacoes_responsavel
WHERE condominio_id = current_setting('teste.vista')::int AND area_id = current_setting('teste.hidraulica')::int;
UPDATE areas_atendimento SET ativo = FALSE WHERE id = current_setting('teste.hidraulica')::int;
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000002801","role":"authenticated"}';
SELECT is(
  (SELECT alterado FROM desassociar_responsavel(current_setting('teste.vista')::int, current_setting('teste.hidraulica')::int,
     current_setting('teste.d_hidr')::int)),
  TRUE, 'com a área inativa, o síndico ainda desassocia');

-- quem não é síndico do condomínio, ou está com a conta bloqueada, não desassocia nada
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000002808","role":"authenticated"}';
SELECT throws_ok(
  $$ SELECT * FROM desassociar_responsavel(current_setting('teste.vista')::int, current_setting('teste.eletrica')::int,
       current_setting('teste.d_ana')::int) $$,
  '42501', NULL, 'morador recusado');
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000002805","role":"authenticated"}';
SELECT throws_ok(
  $$ SELECT * FROM desassociar_responsavel(current_setting('teste.vista')::int, current_setting('teste.eletrica')::int,
       current_setting('teste.d_ana')::int) $$,
  '42501', NULL, 'prestador recusado, mesmo sendo o responsável');
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000002803","role":"authenticated"}';
SELECT throws_ok(
  $$ SELECT * FROM desassociar_responsavel(current_setting('teste.vista')::int, current_setting('teste.eletrica')::int,
       current_setting('teste.d_ana')::int) $$,
  '42501', NULL, 'síndica de outro condomínio recusada');
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000002802","role":"authenticated"}';
SELECT throws_ok(
  $$ SELECT * FROM desassociar_responsavel(current_setting('teste.vista')::int, current_setting('teste.eletrica')::int,
       current_setting('teste.d_ana')::int) $$,
  '42501', NULL, 'síndica com a conta bloqueada recusada');
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000002801","role":"authenticated"}';
SELECT throws_ok(
  $$ SELECT * FROM desassociar_responsavel(999999, current_setting('teste.eletrica')::int,
       current_setting('teste.d_ana')::int) $$,
  '42501', NULL, 'condomínio que não existe é recusado como quem não é síndico');
RESET ROLE;

-- o Aurora continua como estava
SELECT is(
  (SELECT count(*) FROM designacoes_responsavel
   WHERE condominio_id = current_setting('teste.aurora')::int AND fim_em IS NULL
     AND usuario_id = '00000000-0000-0000-0000-000000002809'),
  1::bigint, 'o Aurora continua como estava');

SELECT * FROM finish();
ROLLBACK;
