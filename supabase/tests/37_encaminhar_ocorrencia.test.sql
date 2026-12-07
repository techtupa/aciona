-- ORB-116: encaminhar_ocorrencia. O síndico do condomínio, com a conta ativa, assume (sem pessoa) ou delega
-- uma ocorrência. A primeira gravação passa a ocorrência para em_andamento e registra o evento; repetir o mesmo
-- pedido não muda nada; outro responsável ou ocorrência resolvida é conflito (23505).
BEGIN;
SELECT plan(49);

-- as áreas associadas pelo seed ficam fora: este teste controla exatamente quem é elegível
DELETE FROM vinculos_areas;

SELECT has_function('public', 'encaminhar_ocorrencia', ARRAY['text', 'uuid'], 'encaminhar_ocorrencia existe');
SELECT is_definer('public', 'encaminhar_ocorrencia', ARRAY['text', 'uuid'], 'é SECURITY DEFINER');
SELECT volatility_is('public', 'encaminhar_ocorrencia', ARRAY['text', 'uuid'], 'volatile', 'é VOLATILE: grava');
SELECT is(
  (SELECT proconfig FROM pg_proc WHERE oid = 'public.encaminhar_ocorrencia(text,uuid)'::regprocedure),
  ARRAY['search_path=""'],
  'o search_path é vazio'
);
SELECT is(has_function_privilege('authenticated', 'public.encaminhar_ocorrencia(text,uuid)', 'EXECUTE'), TRUE,
  'quem está logado executa');
SELECT is(has_function_privilege('anon', 'public.encaminhar_ocorrencia(text,uuid)', 'EXECUTE'), FALSE,
  'anon não executa (nem por PUBLIC)');
SELECT is(
  pg_get_function_result('public.encaminhar_ocorrencia(text,uuid)'::regprocedure),
  'TABLE(numero text, status text, responsavel jsonb, encaminhamento jsonb, alterado boolean)',
  'devolve o estado do encaminhamento e se houve mudança'
);

-- Vista: Sérgio (síndico, sem área), Sandra (síndica banida), Marta (moradora, autora dos relatos),
-- Ana (prestadora: Elétrica), Bruno (prestador banido: Hidráulica), Carla (moradora: Jardinagem),
-- Dora (prestadora com área e sem perfil), Inácio (morador sem área), Gil (prestador só com área inativa).
-- Aurora: Tânia (síndica) e Elisa (prestadora: Elétrica).
INSERT INTO auth.users (id, banned_until) VALUES
  ('00000000-0000-0000-0000-000000003601', NULL),                      -- Sérgio
  ('00000000-0000-0000-0000-000000003602', now() + interval '1 day'),  -- Sandra, bloqueada
  ('00000000-0000-0000-0000-000000003603', NULL),                      -- Tânia
  ('00000000-0000-0000-0000-000000003604', NULL),                      -- Marta
  ('00000000-0000-0000-0000-000000003605', NULL),                      -- Ana
  ('00000000-0000-0000-0000-000000003606', now() + interval '1 day'),  -- Bruno, bloqueado
  ('00000000-0000-0000-0000-000000003607', NULL),                      -- Carla
  ('00000000-0000-0000-0000-000000003608', NULL),                      -- Elisa
  ('00000000-0000-0000-0000-000000003609', NULL),                      -- Dora
  ('00000000-0000-0000-0000-000000003610', NULL),                      -- Inácio
  ('00000000-0000-0000-0000-000000003611', NULL);                      -- Gil
SELECT set_config('teste.vista', id::text, TRUE) FROM condominios WHERE nome = 'Vista';
SELECT set_config('teste.aurora', id::text, TRUE) FROM condominios WHERE nome = 'Aurora';
SELECT set_config('teste.eletrica', id::text, TRUE) FROM areas_atendimento WHERE slug = 'eletrica';
SELECT set_config('teste.hidraulica', id::text, TRUE) FROM areas_atendimento WHERE slug = 'hidraulica';
SELECT set_config('teste.jardinagem', id::text, TRUE) FROM areas_atendimento WHERE slug = 'jardinagem-e-areas-externas';
SELECT set_config('teste.gas', id::text, TRUE) FROM areas_atendimento WHERE slug = 'gas-e-instalacoes';
INSERT INTO perfis (id, nome_completo) VALUES
  ('00000000-0000-0000-0000-000000003601', 'Sérgio Síndico'),
  ('00000000-0000-0000-0000-000000003604', 'Marta Moradora'),
  ('00000000-0000-0000-0000-000000003605', 'Ana Prestadora'),
  ('00000000-0000-0000-0000-000000003606', 'Bruno Prestador'),
  ('00000000-0000-0000-0000-000000003607', 'Carla Moradora'),
  ('00000000-0000-0000-0000-000000003608', 'Elisa Prestadora'),
  ('00000000-0000-0000-0000-000000003610', 'Inácio Morador'),
  ('00000000-0000-0000-0000-000000003611', 'Gil Prestador');
INSERT INTO vinculos (usuario_id, condominio_id, papel) VALUES
  ('00000000-0000-0000-0000-000000003601', current_setting('teste.vista')::int, 'sindico'),
  ('00000000-0000-0000-0000-000000003602', current_setting('teste.vista')::int, 'sindico'),
  ('00000000-0000-0000-0000-000000003603', current_setting('teste.aurora')::int, 'sindico'),
  ('00000000-0000-0000-0000-000000003604', current_setting('teste.vista')::int, 'morador'),
  ('00000000-0000-0000-0000-000000003605', current_setting('teste.vista')::int, 'prestador'),
  ('00000000-0000-0000-0000-000000003606', current_setting('teste.vista')::int, 'prestador'),
  ('00000000-0000-0000-0000-000000003607', current_setting('teste.vista')::int, 'morador'),
  ('00000000-0000-0000-0000-000000003608', current_setting('teste.aurora')::int, 'prestador'),
  ('00000000-0000-0000-0000-000000003609', current_setting('teste.vista')::int, 'prestador'),
  ('00000000-0000-0000-0000-000000003610', current_setting('teste.vista')::int, 'morador'),
  ('00000000-0000-0000-0000-000000003611', current_setting('teste.vista')::int, 'prestador');
INSERT INTO vinculos_areas (usuario_id, condominio_id, area_id) VALUES
  ('00000000-0000-0000-0000-000000003605', current_setting('teste.vista')::int, current_setting('teste.eletrica')::int),
  ('00000000-0000-0000-0000-000000003606', current_setting('teste.vista')::int, current_setting('teste.hidraulica')::int),
  ('00000000-0000-0000-0000-000000003607', current_setting('teste.vista')::int, current_setting('teste.jardinagem')::int),
  ('00000000-0000-0000-0000-000000003608', current_setting('teste.aurora')::int, current_setting('teste.eletrica')::int),
  ('00000000-0000-0000-0000-000000003609', current_setting('teste.vista')::int, current_setting('teste.eletrica')::int),
  ('00000000-0000-0000-0000-000000003611', current_setting('teste.vista')::int, current_setting('teste.gas')::int);
UPDATE areas_atendimento SET ativo = FALSE WHERE id = current_setting('teste.gas')::int;

-- a elegibilidade sem área definida: vale qualquer área ativa do vínculo
SELECT is(pessoa_elegivel_na_area(current_setting('teste.vista')::int, '00000000-0000-0000-0000-000000003605', NULL),
  TRUE, 'sem área definida: quem tem uma área é elegível');
SELECT is(pessoa_elegivel_na_area(current_setting('teste.vista')::int, '00000000-0000-0000-0000-000000003606', NULL),
  TRUE, 'sem área definida: a conta bloqueada continua elegível');
SELECT is(pessoa_elegivel_na_area(current_setting('teste.vista')::int, '00000000-0000-0000-0000-000000003611', NULL),
  FALSE, 'sem área definida: área inativa não conta');
SELECT is(pessoa_elegivel_na_area(current_setting('teste.vista')::int, '00000000-0000-0000-0000-000000003609', NULL),
  FALSE, 'sem área definida: sem perfil não é elegível');
SELECT is(pessoa_elegivel_na_area(current_setting('teste.vista')::int, '00000000-0000-0000-0000-000000003608', NULL),
  FALSE, 'sem área definida: área em outro condomínio não vale');
SELECT is(pessoa_elegivel_na_area(current_setting('teste.vista')::int, '00000000-0000-0000-0000-000000003610', NULL),
  FALSE, 'sem área definida: sem área nenhuma não é elegível');

-- Marta registra os relatos
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000003604","role":"authenticated"}';
SELECT set_config('teste.assumida', numero, TRUE) FROM registrar_ocorrencia(current_setting('teste.vista')::int, 'Hall', 'Relato A');
SELECT set_config('teste.delegada', numero, TRUE) FROM registrar_ocorrencia(current_setting('teste.vista')::int, 'Hall', 'Relato B');
SELECT set_config('teste.bloqueado', numero, TRUE) FROM registrar_ocorrencia(current_setting('teste.vista')::int, 'Hall', 'Relato C');
SELECT set_config('teste.moradora', numero, TRUE) FROM registrar_ocorrencia(current_setting('teste.vista')::int, 'Hall', 'Relato D');
SELECT set_config('teste.andamento', numero, TRUE) FROM registrar_ocorrencia(current_setting('teste.vista')::int, 'Hall', 'Relato E');
SELECT set_config('teste.resolvida', numero, TRUE) FROM registrar_ocorrencia(current_setting('teste.vista')::int, 'Hall', 'Relato F');
SELECT set_config('teste.livre', numero, TRUE) FROM registrar_ocorrencia(current_setting('teste.vista')::int, 'Hall', 'Relato G');
RESET ROLE;
UPDATE ocorrencias SET status = 'em_andamento' WHERE formatar_numero(id) = current_setting('teste.andamento');
UPDATE ocorrencias SET status = 'resolvida' WHERE formatar_numero(id) = current_setting('teste.resolvida');

-- o status só muda por função: não há mais escrita direta
SELECT is((SELECT count(*) FROM pg_policies WHERE tablename = 'ocorrencias' AND cmd = 'UPDATE'), 0::bigint,
  'não há política de UPDATE em ocorrencias');
SELECT is(has_column_privilege('authenticated', 'public.ocorrencias', 'status', 'UPDATE'), FALSE,
  'quem está logado não tem GRANT de UPDATE no status');

SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000003601","role":"authenticated"}';
SELECT throws_ok(
  $$ UPDATE ocorrencias SET status = 'resolvida' WHERE formatar_numero(id) = current_setting('teste.livre') $$,
  '42501', NULL, 'o síndico não muda o status direto'
);

-- assumir: o síndico do token vira o responsável, mesmo sem área
SELECT results_eq(
  $$ SELECT numero, status, responsavel ->> 'usuario_id', responsavel ->> 'nome_completo',
            encaminhamento -> 'autor' ->> 'usuario_id', encaminhamento ->> 'criado_em' IS NOT NULL, alterado
     FROM encaminhar_ocorrencia(current_setting('teste.assumida')) $$,
  $$ VALUES (current_setting('teste.assumida'), 'em_andamento', '00000000-0000-0000-0000-000000003601',
             'Sérgio Síndico', '00000000-0000-0000-0000-000000003601', TRUE, TRUE) $$,
  'assumir grava em_andamento, com o síndico como responsável e autor'
);
SELECT results_eq(
  $$ SELECT status, responsavel ->> 'usuario_id', alterado
     FROM encaminhar_ocorrencia(current_setting('teste.assumida')) $$,
  $$ VALUES ('em_andamento', '00000000-0000-0000-0000-000000003601', FALSE) $$,
  'assumir de novo não muda nada'
);
SELECT throws_ok(
  $$ SELECT * FROM encaminhar_ocorrencia(current_setting('teste.assumida'), '00000000-0000-0000-0000-000000003605') $$,
  '23505', NULL, 'com responsável, delegar a outra pessoa é conflito'
);
SELECT throws_ok(
  $$ SELECT * FROM encaminhar_ocorrencia(current_setting('teste.assumida'), '00000000-0000-0000-0000-000000003610') $$,
  '23505', NULL, 'o conflito vem antes da elegibilidade'
);
RESET ROLE;
SELECT results_eq(
  $$ SELECT o.status::text, e.tipo::text, e.autor_id, e.responsavel_id
     FROM ocorrencias o JOIN eventos_ocorrencia e ON e.ocorrencia_id = o.id
     WHERE formatar_numero(o.id) = current_setting('teste.assumida') $$,
  $$ VALUES ('em_andamento', 'encaminhamento', '00000000-0000-0000-0000-000000003601'::uuid,
             '00000000-0000-0000-0000-000000003601'::uuid) $$,
  'há um evento só, apesar da repetição e dos conflitos'
);

-- delegar: qualquer pessoa elegível no condomínio, sem depender da área da ocorrência
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000003601","role":"authenticated"}';
SELECT results_eq(
  $$ SELECT status, responsavel ->> 'usuario_id', encaminhamento -> 'autor' ->> 'usuario_id', alterado
     FROM encaminhar_ocorrencia(current_setting('teste.delegada'), '00000000-0000-0000-0000-000000003605') $$,
  $$ VALUES ('em_andamento', '00000000-0000-0000-0000-000000003605', '00000000-0000-0000-0000-000000003601', TRUE) $$,
  'delegar grava a pessoa escolhida, com o síndico como autor'
);
SELECT results_eq(
  $$ SELECT responsavel ->> 'usuario_id', alterado
     FROM encaminhar_ocorrencia(current_setting('teste.delegada'), '00000000-0000-0000-0000-000000003605') $$,
  $$ VALUES ('00000000-0000-0000-0000-000000003605', FALSE) $$,
  'delegar de novo à mesma pessoa não muda nada'
);
SELECT throws_ok(
  $$ SELECT * FROM encaminhar_ocorrencia(current_setting('teste.delegada'), '00000000-0000-0000-0000-000000003606') $$,
  '23505', NULL, 'delegar a outra pessoa é conflito: não há troca'
);
SELECT throws_ok(
  $$ SELECT * FROM encaminhar_ocorrencia(current_setting('teste.delegada')) $$,
  '23505', NULL, 'assumir o que está com outra pessoa é conflito'
);
SELECT results_eq(
  $$ SELECT responsavel ->> 'usuario_id', alterado
     FROM encaminhar_ocorrencia(current_setting('teste.bloqueado'), '00000000-0000-0000-0000-000000003606') $$,
  $$ VALUES ('00000000-0000-0000-0000-000000003606', TRUE) $$,
  'a conta bloqueada pode receber a ocorrência'
);
SELECT results_eq(
  $$ SELECT responsavel ->> 'usuario_id', alterado
     FROM encaminhar_ocorrencia(current_setting('teste.moradora'), '00000000-0000-0000-0000-000000003607') $$,
  $$ VALUES ('00000000-0000-0000-0000-000000003607', TRUE) $$,
  'uma moradora com área também pode receber'
);
SELECT results_eq(
  $$ SELECT status, responsavel ->> 'usuario_id', alterado
     FROM encaminhar_ocorrencia(current_setting('teste.andamento'), NULL) $$,
  $$ VALUES ('em_andamento', '00000000-0000-0000-0000-000000003601', TRUE) $$,
  'em_andamento sem responsável pode ser encaminhada; usuário nulo é assumir: quem chama vira o responsável'
);
RESET ROLE;
SELECT is(
  (SELECT count(*) FROM eventos_ocorrencia e JOIN ocorrencias o ON o.id = e.ocorrencia_id
   WHERE formatar_numero(o.id) = current_setting('teste.delegada')),
  1::bigint,
  'a delegada tem um evento só'
);

-- resolvida sem responsável não se encaminha
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000003601","role":"authenticated"}';
SELECT throws_ok(
  $$ SELECT * FROM encaminhar_ocorrencia(current_setting('teste.resolvida')) $$,
  '23505', NULL, 'ocorrência resolvida não é assumida'
);
SELECT throws_ok(
  $$ SELECT * FROM encaminhar_ocorrencia(current_setting('teste.resolvida'), '00000000-0000-0000-0000-000000003605') $$,
  '23505', NULL, 'ocorrência resolvida não é delegada'
);
SELECT throws_ok(
  $$ SELECT * FROM encaminhar_ocorrencia(current_setting('teste.resolvida'), '00000000-0000-0000-0000-000000003610') $$,
  '23505', NULL, 'resolvida vem antes da elegibilidade'
);
RESET ROLE;
SELECT results_eq(
  $$ SELECT o.status::text, (SELECT count(*) FROM eventos_ocorrencia e WHERE e.ocorrencia_id = o.id)
     FROM ocorrencias o WHERE formatar_numero(o.id) = current_setting('teste.resolvida') $$,
  $$ VALUES ('resolvida', 0::bigint) $$,
  'a resolvida continua como estava'
);

-- resolvida depois de encaminhada: repetir o mesmo pedido continua não sendo erro
UPDATE ocorrencias SET status = 'resolvida' WHERE formatar_numero(id) = current_setting('teste.assumida');
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000003601","role":"authenticated"}';
SELECT results_eq(
  $$ SELECT status, alterado FROM encaminhar_ocorrencia(current_setting('teste.assumida')) $$,
  $$ VALUES ('resolvida', FALSE) $$,
  'mesma pessoa em ocorrência resolvida: nada muda, e o status não volta'
);
SELECT throws_ok(
  $$ SELECT * FROM encaminhar_ocorrencia(current_setting('teste.assumida'), '00000000-0000-0000-0000-000000003605') $$,
  '23505', NULL, 'outra pessoa em ocorrência resolvida é conflito'
);

-- quem não é elegível recebe uma recusa só, qualquer que seja o motivo
SELECT throws_ok(
  $$ SELECT * FROM encaminhar_ocorrencia(current_setting('teste.livre'), '00000000-0000-0000-0000-000000003608') $$,
  '22023', 'Escolha uma pessoa elegível neste condomínio.', 'pessoa de outro condomínio'
);
SELECT throws_ok(
  $$ SELECT * FROM encaminhar_ocorrencia(current_setting('teste.livre'), '00000000-0000-0000-0000-000000003609') $$,
  '22023', 'Escolha uma pessoa elegível neste condomínio.', 'pessoa sem perfil'
);
SELECT throws_ok(
  $$ SELECT * FROM encaminhar_ocorrencia(current_setting('teste.livre'), '00000000-0000-0000-0000-000000003699') $$,
  '22023', 'Escolha uma pessoa elegível neste condomínio.', 'usuário que não existe'
);
SELECT throws_ok(
  $$ SELECT * FROM encaminhar_ocorrencia(current_setting('teste.livre'), '00000000-0000-0000-0000-000000003610') $$,
  '22023', 'Escolha uma pessoa elegível neste condomínio.', 'pessoa sem área'
);
SELECT throws_ok(
  $$ SELECT * FROM encaminhar_ocorrencia(current_setting('teste.livre'), '00000000-0000-0000-0000-000000003611') $$,
  '22023', 'Escolha uma pessoa elegível neste condomínio.', 'pessoa só com área inativa'
);

-- quem não pode encaminhar
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000003604","role":"authenticated"}';
SELECT throws_ok($$ SELECT * FROM encaminhar_ocorrencia(current_setting('teste.livre')) $$,
  '42501', NULL, 'a moradora que registrou não encaminha');
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000003605","role":"authenticated"}';
SELECT throws_ok($$ SELECT * FROM encaminhar_ocorrencia(current_setting('teste.livre')) $$,
  '42501', NULL, 'o prestador não encaminha');
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000003603","role":"authenticated"}';
SELECT throws_ok($$ SELECT * FROM encaminhar_ocorrencia(current_setting('teste.livre')) $$,
  '42501', NULL, 'o síndico de outro condomínio não encaminha');
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000003602","role":"authenticated"}';
SELECT throws_ok($$ SELECT * FROM encaminhar_ocorrencia(current_setting('teste.livre')) $$,
  '42501', NULL, 'o síndico com a conta bloqueada não encaminha');
RESET ROLE;
UPDATE auth.users SET banned_until = now() + interval '1 day' WHERE id = '00000000-0000-0000-0000-000000003601';
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000003601","role":"authenticated"}';
SELECT throws_ok($$ SELECT * FROM encaminhar_ocorrencia(current_setting('teste.assumida')) $$,
  '42501', NULL, 'bloqueado, nem repetir o próprio pedido: o acesso é conferido primeiro');
RESET ROLE;
UPDATE auth.users SET banned_until = NULL WHERE id = '00000000-0000-0000-0000-000000003601';
SELECT results_eq(
  $$ SELECT o.status::text, (SELECT count(*) FROM eventos_ocorrencia e WHERE e.ocorrencia_id = o.id)
     FROM ocorrencias o WHERE formatar_numero(o.id) = current_setting('teste.livre') $$,
  $$ VALUES ('registrada', 0::bigint) $$,
  'as recusas preservam o estado'
);

-- número que não existe ou fora do formato
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000003601","role":"authenticated"}';
SELECT throws_ok($$ SELECT * FROM encaminhar_ocorrencia('AC-999999') $$, 'P0002', NULL, 'número que não existe');
SELECT throws_ok($$ SELECT * FROM encaminhar_ocorrencia('42') $$, 'P0002', NULL, 'número fora do formato');

-- quem perdeu a área continua responsável: repetir não é erro
RESET ROLE;
DELETE FROM vinculos_areas WHERE usuario_id = '00000000-0000-0000-0000-000000003605';
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000003601","role":"authenticated"}';
SELECT results_eq(
  $$ SELECT responsavel ->> 'usuario_id', alterado
     FROM encaminhar_ocorrencia(current_setting('teste.delegada'), '00000000-0000-0000-0000-000000003605') $$,
  $$ VALUES ('00000000-0000-0000-0000-000000003605', FALSE) $$,
  'repetir à mesma pessoa, já sem a área, não muda nada'
);
RESET ROLE;

SELECT * FROM finish();
ROLLBACK;
