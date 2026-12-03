-- ORB-57: listar_responsaveis. O síndico do condomínio, com a conta ativa, vê cada área ativa do catálogo
-- com o responsável vigente (ou sem ninguém). Área inativa não aparece. Nunca telefone nem e-mail.
BEGIN;
SELECT plan(30);

-- as áreas associadas pelo seed ficam fora: este teste controla exatamente quem tem área
DELETE FROM vinculos_areas;

SELECT has_function('public', 'listar_responsaveis', ARRAY['integer'], 'listar_responsaveis existe');
SELECT is_definer('public', 'listar_responsaveis', ARRAY['integer'], 'é SECURITY DEFINER');
SELECT volatility_is('public', 'listar_responsaveis', ARRAY['integer'], 'stable', 'é STABLE');
SELECT is(
  (SELECT proconfig FROM pg_proc WHERE oid = 'public.listar_responsaveis(integer)'::regprocedure),
  ARRAY['search_path=""'],
  'o search_path é vazio'
);
SELECT is(has_function_privilege('authenticated', 'public.listar_responsaveis(integer)', 'EXECUTE'), TRUE,
  'quem está logado executa');
SELECT is(has_function_privilege('anon', 'public.listar_responsaveis(integer)', 'EXECUTE'), FALSE,
  'anon não executa (nem por PUBLIC)');
SELECT is(
  pg_get_function_result('public.listar_responsaveis(integer)'::regprocedure),
  'TABLE(area_id integer, area_nome text, area_slug text, designacao_id integer, usuario_id uuid, nome_completo text, papel text, desde timestamp with time zone, designado_por uuid, designado_por_nome text)',
  'devolve a área e o responsável com nome, papel e autor: nunca telefone nem e-mail'
);

-- Vista: Sérgio (síndico), Sandra (síndica banida), Ana (Elétrica, Hidráulica), Bruno (Elevadores),
-- Carla (moradora banida, Jardinagem), Dora (moradora sem área). Aurora: Tânia (síndica), Elisa (Elétrica). Zé sem vínculo.
INSERT INTO auth.users (id, banned_until) VALUES
  ('00000000-0000-0000-0000-000000003001', NULL),                      -- Sérgio
  ('00000000-0000-0000-0000-000000003002', now() + interval '1 day'),  -- Sandra, bloqueada
  ('00000000-0000-0000-0000-000000003003', NULL),                      -- Tânia
  ('00000000-0000-0000-0000-000000003005', NULL),                      -- Ana
  ('00000000-0000-0000-0000-000000003006', NULL),                      -- Bruno
  ('00000000-0000-0000-0000-000000003007', now() + interval '1 day'),  -- Carla, bloqueada
  ('00000000-0000-0000-0000-000000003008', NULL),                      -- Dora
  ('00000000-0000-0000-0000-000000003009', NULL),                      -- Elisa
  ('00000000-0000-0000-0000-000000003010', NULL);                      -- Zé
SELECT set_config('teste.vista', id::text, TRUE) FROM condominios WHERE nome = 'Vista';
SELECT set_config('teste.aurora', id::text, TRUE) FROM condominios WHERE nome = 'Aurora';
SELECT set_config('teste.eletrica', id::text, TRUE) FROM areas_atendimento WHERE slug = 'eletrica';
SELECT set_config('teste.hidraulica', id::text, TRUE) FROM areas_atendimento WHERE slug = 'hidraulica';
SELECT set_config('teste.elevadores', id::text, TRUE) FROM areas_atendimento WHERE slug = 'elevadores';
SELECT set_config('teste.jardinagem', id::text, TRUE) FROM areas_atendimento WHERE slug = 'jardinagem-e-areas-externas';
INSERT INTO perfis (id, nome_completo) VALUES
  ('00000000-0000-0000-0000-000000003001', 'Sérgio Síndico'),
  ('00000000-0000-0000-0000-000000003005', 'Ana Prestadora'),
  ('00000000-0000-0000-0000-000000003006', 'Bruno Prestador'),
  ('00000000-0000-0000-0000-000000003007', 'Carla Moradora'),
  ('00000000-0000-0000-0000-000000003009', 'Elisa Prestadora');
INSERT INTO vinculos (usuario_id, condominio_id, papel) VALUES
  ('00000000-0000-0000-0000-000000003001', current_setting('teste.vista')::int, 'sindico'),
  ('00000000-0000-0000-0000-000000003002', current_setting('teste.vista')::int, 'sindico'),
  ('00000000-0000-0000-0000-000000003003', current_setting('teste.aurora')::int, 'sindico'),
  ('00000000-0000-0000-0000-000000003005', current_setting('teste.vista')::int, 'prestador'),
  ('00000000-0000-0000-0000-000000003006', current_setting('teste.vista')::int, 'prestador'),
  ('00000000-0000-0000-0000-000000003007', current_setting('teste.vista')::int, 'morador'),
  ('00000000-0000-0000-0000-000000003008', current_setting('teste.vista')::int, 'morador'),
  ('00000000-0000-0000-0000-000000003009', current_setting('teste.aurora')::int, 'prestador');
INSERT INTO vinculos_areas (usuario_id, condominio_id, area_id) VALUES
  ('00000000-0000-0000-0000-000000003005', current_setting('teste.vista')::int, current_setting('teste.eletrica')::int),
  ('00000000-0000-0000-0000-000000003005', current_setting('teste.vista')::int, current_setting('teste.hidraulica')::int),
  ('00000000-0000-0000-0000-000000003006', current_setting('teste.vista')::int, current_setting('teste.elevadores')::int),
  ('00000000-0000-0000-0000-000000003005', current_setting('teste.vista')::int, current_setting('teste.elevadores')::int),
  ('00000000-0000-0000-0000-000000003007', current_setting('teste.vista')::int, current_setting('teste.jardinagem')::int),
  ('00000000-0000-0000-0000-000000003009', current_setting('teste.aurora')::int, current_setting('teste.eletrica')::int);
-- a Elétrica do Vista já teve o Bruno antes da Ana: o histórico não entra na listagem
INSERT INTO designacoes_responsavel (condominio_id, area_id, usuario_id, designado_por, fim_em, fim_motivo, encerrado_por) VALUES
  (current_setting('teste.vista')::int, current_setting('teste.eletrica')::int, '00000000-0000-0000-0000-000000003006',
   '00000000-0000-0000-0000-000000003001', now(), 'substituida', '00000000-0000-0000-0000-000000003001');
INSERT INTO designacoes_responsavel (condominio_id, area_id, usuario_id, designado_por) VALUES
  (current_setting('teste.vista')::int, current_setting('teste.eletrica')::int,
   '00000000-0000-0000-0000-000000003005', '00000000-0000-0000-0000-000000003001'),
  (current_setting('teste.vista')::int, current_setting('teste.elevadores')::int,
   '00000000-0000-0000-0000-000000003006', '00000000-0000-0000-0000-000000003001'),
  (current_setting('teste.vista')::int, current_setting('teste.jardinagem')::int,
   '00000000-0000-0000-0000-000000003007', '00000000-0000-0000-0000-000000003001'),
  (current_setting('teste.aurora')::int, current_setting('teste.eletrica')::int,
   '00000000-0000-0000-0000-000000003009', '00000000-0000-0000-0000-000000003003');

SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000003001","role":"authenticated"}';
SELECT is(
  (SELECT count(*) FROM listar_responsaveis(current_setting('teste.vista')::int)),
  11::bigint, 'uma linha por área ativa do catálogo, com ou sem responsável');
SELECT is(
  ARRAY(SELECT area_nome FROM listar_responsaveis(current_setting('teste.vista')::int)),
  ARRAY(SELECT a.nome::text FROM areas_atendimento a WHERE a.ativo ORDER BY a.nome, a.id),
  'na ordem do nome da área, como GET /areas');
SELECT is(
  (SELECT nome_completo || '/' || papel || '/' || designado_por_nome
   FROM listar_responsaveis(current_setting('teste.vista')::int) WHERE area_slug = 'eletrica'),
  'Ana Prestadora/prestador/Sérgio Síndico',
  'a Elétrica mostra a Ana, o papel dela no Vista e quem designou');
SELECT is(
  (SELECT count(*) FROM listar_responsaveis(current_setting('teste.vista')::int) WHERE area_slug = 'eletrica'),
  1::bigint, 'o histórico não aparece: só o responsável vigente');
SELECT is(
  (SELECT designacao_id IS NULL AND usuario_id IS NULL AND nome_completo IS NULL AND desde IS NULL
   FROM listar_responsaveis(current_setting('teste.vista')::int) WHERE area_slug = 'gas-e-instalacoes'),
  TRUE, 'área sem responsável vem com os campos do responsável nulos');
SELECT is(
  (SELECT nome_completo FROM listar_responsaveis(current_setting('teste.vista')::int) WHERE area_slug = 'jardinagem-e-areas-externas'),
  'Carla Moradora', 'a conta bloqueada pode ser a responsável e aparece');
SELECT is(
  (SELECT count(*) FROM listar_responsaveis(current_setting('teste.vista')::int)
   WHERE usuario_id = '00000000-0000-0000-0000-000000003009'),
  0::bigint, 'ninguém do Aurora aparece no Vista');

-- o Aurora tem a própria configuração
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000003003","role":"authenticated"}';
SELECT is(
  (SELECT nome_completo FROM listar_responsaveis(current_setting('teste.aurora')::int) WHERE area_slug = 'eletrica'),
  'Elisa Prestadora', 'a síndica do Aurora vê a Elisa na Elétrica');
SELECT is(
  (SELECT count(*) FROM listar_responsaveis(current_setting('teste.aurora')::int) WHERE usuario_id IS NOT NULL),
  1::bigint, 'e só ela: as designações do Vista não vazam');

-- área inativa sai da listagem; a designação fica no banco e volta com a área
RESET ROLE;
UPDATE areas_atendimento SET ativo = FALSE WHERE id = current_setting('teste.elevadores')::int;
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000003001","role":"authenticated"}';
SELECT is(
  (SELECT count(*) FROM listar_responsaveis(current_setting('teste.vista')::int)),
  10::bigint, 'a área inativa não aparece');
SELECT is(
  (SELECT count(*) FROM listar_responsaveis(current_setting('teste.vista')::int) WHERE area_slug = 'elevadores'),
  0::bigint, 'Elevadores, inativa, fica de fora da listagem');
RESET ROLE;
SELECT is(
  (SELECT count(*) FROM designacoes_responsavel
   WHERE condominio_id = current_setting('teste.vista')::int AND area_id = current_setting('teste.elevadores')::int
     AND fim_em IS NULL),
  1::bigint, 'a designação aberta continua no banco');
UPDATE areas_atendimento SET ativo = TRUE WHERE id = current_setting('teste.elevadores')::int;
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000003001","role":"authenticated"}';
SELECT is(
  (SELECT nome_completo FROM listar_responsaveis(current_setting('teste.vista')::int) WHERE area_slug = 'elevadores'),
  'Bruno Prestador', 'reativada a área, o responsável volta a aparecer');

-- quem perdeu a área deixa de aparecer (o trigger fechou a designação)
RESET ROLE;
DELETE FROM vinculos_areas
WHERE usuario_id = '00000000-0000-0000-0000-000000003005' AND area_id = current_setting('teste.eletrica')::int;
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000003001","role":"authenticated"}';
SELECT is(
  (SELECT designacao_id IS NULL AND usuario_id IS NULL
   FROM listar_responsaveis(current_setting('teste.vista')::int) WHERE area_slug = 'eletrica'),
  TRUE, 'quem perdeu a área não é mais o responsável');

-- o responsável perde o perfil: a listagem mostra a designação como está no banco (sem nome), e o síndico consegue trocar.
-- Esconder a designação deixaria a área "sem responsável" na tela e travaria a troca em 23505 (a versão nula não é a aberta).
RESET ROLE;
DELETE FROM perfis WHERE id = '00000000-0000-0000-0000-000000003006';
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000003001","role":"authenticated"}';
SELECT is(
  (SELECT designacao_id IS NOT NULL AND usuario_id = '00000000-0000-0000-0000-000000003006'
          AND nome_completo IS NULL AND papel = 'prestador'
   FROM listar_responsaveis(current_setting('teste.vista')::int) WHERE area_slug = 'elevadores'),
  TRUE, 'a designação de quem ficou sem perfil continua na listagem, sem nome');
SELECT set_config('teste.d_sem_perfil', designacao_id::text, TRUE)
FROM listar_responsaveis(current_setting('teste.vista')::int) WHERE area_slug = 'elevadores';
SELECT is(
  (SELECT alterado FROM definir_responsavel(current_setting('teste.vista')::int, current_setting('teste.elevadores')::int,
     '00000000-0000-0000-0000-000000003005', current_setting('teste.d_sem_perfil')::int)),
  TRUE, 'com a versão que a listagem mostrou, o síndico troca o responsável sem perfil');
SELECT is(
  (SELECT nome_completo FROM listar_responsaveis(current_setting('teste.vista')::int) WHERE area_slug = 'elevadores'),
  'Ana Prestadora', 'e a listagem passa a mostrar a nova responsável');

-- quem não é síndico do condomínio, ou está com a conta bloqueada, não lista
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000003008","role":"authenticated"}';
SELECT throws_ok($$ SELECT * FROM listar_responsaveis(current_setting('teste.vista')::int) $$,
  '42501', NULL, 'morador recusado');
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000003005","role":"authenticated"}';
SELECT throws_ok($$ SELECT * FROM listar_responsaveis(current_setting('teste.vista')::int) $$,
  '42501', NULL, 'prestador recusado');
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000003003","role":"authenticated"}';
SELECT throws_ok($$ SELECT * FROM listar_responsaveis(current_setting('teste.vista')::int) $$,
  '42501', NULL, 'síndica de outro condomínio recusada');
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000003002","role":"authenticated"}';
SELECT throws_ok($$ SELECT * FROM listar_responsaveis(current_setting('teste.vista')::int) $$,
  '42501', NULL, 'síndica com a conta bloqueada recusada');
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000003010","role":"authenticated"}';
SELECT throws_ok($$ SELECT * FROM listar_responsaveis(current_setting('teste.vista')::int) $$,
  '42501', NULL, 'quem não tem vínculo recusado');
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000003001","role":"authenticated"}';
SELECT throws_ok($$ SELECT * FROM listar_responsaveis(999999) $$,
  '42501', NULL, 'condomínio que não existe é recusado como quem não é síndico');
RESET ROLE;

SELECT * FROM finish();
ROLLBACK;
