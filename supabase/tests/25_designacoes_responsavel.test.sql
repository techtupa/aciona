-- ORB-57: designacoes_responsavel. Quem é o responsável de uma área em um condomínio, com histórico.
-- Um aberto por condomínio e área, períodos que se fecham e nunca se apagam, e nenhum acesso direto pela API.
BEGIN;
SELECT plan(37);

-- as designações do seed ficam fora: este teste controla exatamente quem é responsável
-- (o gatilho do histórico barra o DELETE, então ele sai de cena só dentro desta transação, que termina em ROLLBACK)
ALTER TABLE designacoes_responsavel DISABLE TRIGGER trg_designacoes_responsavel_historico;
DELETE FROM designacoes_responsavel;
ALTER TABLE designacoes_responsavel ENABLE TRIGGER trg_designacoes_responsavel_historico;

SELECT has_table('public', 'designacoes_responsavel', 'a tabela designacoes_responsavel existe');
SELECT col_is_pk('public', 'designacoes_responsavel', 'id', 'a chave é o id da designação');
SELECT fk_ok('public', 'designacoes_responsavel', 'condominio_id', 'public', 'condominios', 'id',
  'o condomínio aponta para condominios');
SELECT fk_ok('public', 'designacoes_responsavel', 'area_id', 'public', 'areas_atendimento', 'id',
  'a área aponta para o catálogo');
SELECT fk_ok('public', 'designacoes_responsavel', 'usuario_id', 'auth', 'users', 'id',
  'o responsável aponta para o Auth');
SELECT is(
  (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.designacoes_responsavel'::regclass),
  TRUE,
  'a RLS está ligada em designacoes_responsavel'
);
SELECT is(has_table_privilege('anon', 'public.designacoes_responsavel', 'SELECT,INSERT,UPDATE,DELETE'), FALSE,
  'anon não tem privilégio na tabela');
SELECT is(has_table_privilege('authenticated', 'public.designacoes_responsavel', 'SELECT,INSERT,UPDATE,DELETE'), FALSE,
  'quem está logado não tem privilégio direto na tabela');

-- Ana e Bruno são os responsáveis; o autor (síndico) só grava e encerra; Carla é de outro condomínio.
INSERT INTO auth.users (id) VALUES
  ('00000000-0000-0000-0000-000000002501'),  -- Ana
  ('00000000-0000-0000-0000-000000002502'),  -- Bruno
  ('00000000-0000-0000-0000-000000002503'),  -- autor
  ('00000000-0000-0000-0000-000000002504');  -- Carla
SELECT set_config('teste.vista', id::text, TRUE) FROM condominios WHERE nome = 'Vista';
SELECT set_config('teste.aurora', id::text, TRUE) FROM condominios WHERE nome = 'Aurora';
SELECT set_config('teste.eletrica', id::text, TRUE) FROM areas_atendimento WHERE slug = 'eletrica';
SELECT set_config('teste.hidraulica', id::text, TRUE) FROM areas_atendimento WHERE slug = 'hidraulica';

SELECT lives_ok(
  $$ INSERT INTO designacoes_responsavel (condominio_id, area_id, usuario_id, designado_por)
     VALUES (current_setting('teste.vista')::int, current_setting('teste.eletrica')::int,
             '00000000-0000-0000-0000-000000002501', '00000000-0000-0000-0000-000000002503') $$,
  'a primeira designação abre'
);
SELECT is(
  (SELECT inicio_em IS NOT NULL AND fim_em IS NULL AND fim_motivo IS NULL AND encerrado_por IS NULL
   FROM designacoes_responsavel WHERE usuario_id = '00000000-0000-0000-0000-000000002501'),
  TRUE,
  'nasce aberta, com a data de início'
);
SELECT throws_ok(
  $$ INSERT INTO designacoes_responsavel (condominio_id, area_id, usuario_id)
     VALUES (current_setting('teste.vista')::int, current_setting('teste.eletrica')::int,
             '00000000-0000-0000-0000-000000002502') $$,
  '23505', NULL,
  'a mesma área no mesmo condomínio não tem dois responsáveis abertos'
);
SELECT lives_ok(
  $$ INSERT INTO designacoes_responsavel (condominio_id, area_id, usuario_id)
     VALUES (current_setting('teste.vista')::int, current_setting('teste.hidraulica')::int,
             '00000000-0000-0000-0000-000000002501') $$,
  'a mesma pessoa responde por outra área'
);
SELECT lives_ok(
  $$ INSERT INTO designacoes_responsavel (condominio_id, area_id, usuario_id)
     VALUES (current_setting('teste.aurora')::int, current_setting('teste.eletrica')::int,
             '00000000-0000-0000-0000-000000002502') $$,
  'a mesma área tem outro responsável em outro condomínio'
);
SELECT lives_ok(
  $$ UPDATE designacoes_responsavel
     SET fim_em = now(), fim_motivo = 'substituida', encerrado_por = '00000000-0000-0000-0000-000000002503'
     WHERE condominio_id = current_setting('teste.vista')::int AND area_id = current_setting('teste.eletrica')::int
       AND fim_em IS NULL $$,
  'a designação aberta se fecha'
);
SELECT set_config('teste.antiga', id::text, TRUE) FROM designacoes_responsavel
WHERE condominio_id = current_setting('teste.vista')::int AND area_id = current_setting('teste.eletrica')::int;
SELECT lives_ok(
  $$ INSERT INTO designacoes_responsavel (condominio_id, area_id, usuario_id, designado_por)
     VALUES (current_setting('teste.vista')::int, current_setting('teste.eletrica')::int,
             '00000000-0000-0000-0000-000000002502', '00000000-0000-0000-0000-000000002503') $$,
  'fechada a anterior, a área recebe outro responsável'
);
SELECT set_config('teste.atual', id::text, TRUE) FROM designacoes_responsavel
WHERE condominio_id = current_setting('teste.vista')::int AND area_id = current_setting('teste.eletrica')::int
  AND fim_em IS NULL;
SELECT is(
  (SELECT count(*) FROM designacoes_responsavel
   WHERE condominio_id = current_setting('teste.vista')::int AND area_id = current_setting('teste.eletrica')::int),
  2::bigint,
  'o histórico guarda a anterior e a atual'
);
SELECT is(
  (SELECT count(*) FROM designacoes_responsavel
   WHERE condominio_id = current_setting('teste.vista')::int AND area_id = current_setting('teste.eletrica')::int
     AND fim_em IS NULL),
  1::bigint,
  'só uma está aberta'
);

-- coerência do fim do período
SELECT throws_ok(
  $$ INSERT INTO designacoes_responsavel (condominio_id, area_id, usuario_id, fim_em, fim_motivo)
     VALUES (current_setting('teste.aurora')::int, current_setting('teste.hidraulica')::int,
             '00000000-0000-0000-0000-000000002502', now(), 'outro_motivo') $$,
  '23514', NULL, 'o motivo do fim é um dos três conhecidos'
);
SELECT throws_ok(
  $$ INSERT INTO designacoes_responsavel (condominio_id, area_id, usuario_id, fim_em)
     VALUES (current_setting('teste.aurora')::int, current_setting('teste.hidraulica')::int,
             '00000000-0000-0000-0000-000000002502', now()) $$,
  '23514', NULL, 'o fim da data exige o motivo'
);
SELECT throws_ok(
  $$ INSERT INTO designacoes_responsavel (condominio_id, area_id, usuario_id, fim_motivo)
     VALUES (current_setting('teste.aurora')::int, current_setting('teste.hidraulica')::int,
             '00000000-0000-0000-0000-000000002502', 'desassociada') $$,
  '23514', NULL, 'o motivo do fim exige a data'
);
SELECT throws_ok(
  $$ INSERT INTO designacoes_responsavel (condominio_id, area_id, usuario_id, inicio_em, fim_em, fim_motivo)
     VALUES (current_setting('teste.aurora')::int, current_setting('teste.hidraulica')::int,
             '00000000-0000-0000-0000-000000002502', now(), now() - interval '1 day', 'desassociada') $$,
  '23514', NULL, 'o fim não vem antes do início'
);
SELECT throws_ok(
  $$ INSERT INTO designacoes_responsavel (condominio_id, area_id, usuario_id, encerrado_por)
     VALUES (current_setting('teste.aurora')::int, current_setting('teste.hidraulica')::int,
             '00000000-0000-0000-0000-000000002502', '00000000-0000-0000-0000-000000002503') $$,
  '23514', NULL, 'quem encerrou só existe numa designação encerrada'
);

-- o histórico não se apaga nem se reescreve: só fecha uma designação aberta
SELECT throws_ok(
  $$ DELETE FROM designacoes_responsavel WHERE id = current_setting('teste.antiga')::int $$,
  '23001', NULL, 'ninguém apaga uma designação'
);
SELECT throws_ok(
  $$ UPDATE designacoes_responsavel SET usuario_id = '00000000-0000-0000-0000-000000002504'
     WHERE id = current_setting('teste.atual')::int $$,
  '23001', NULL, 'a pessoa de uma designação não muda'
);
SELECT throws_ok(
  $$ UPDATE designacoes_responsavel SET area_id = current_setting('teste.hidraulica')::int
     WHERE id = current_setting('teste.atual')::int $$,
  '23001', NULL, 'a área de uma designação não muda'
);
SELECT throws_ok(
  $$ UPDATE designacoes_responsavel SET inicio_em = inicio_em - interval '1 hour'
     WHERE id = current_setting('teste.atual')::int $$,
  '23001', NULL, 'o início de uma designação não muda'
);
SELECT throws_ok(
  $$ UPDATE designacoes_responsavel SET fim_em = NULL, fim_motivo = NULL, encerrado_por = NULL
     WHERE id = current_setting('teste.antiga')::int $$,
  '23001', NULL, 'uma designação fechada não reabre'
);
SELECT throws_ok(
  $$ UPDATE designacoes_responsavel SET fim_motivo = 'desassociada'
     WHERE id = current_setting('teste.antiga')::int $$,
  '23001', NULL, 'o motivo de uma designação fechada não muda'
);
SELECT throws_ok(
  $$ UPDATE designacoes_responsavel SET encerrado_por = '00000000-0000-0000-0000-000000002504'
     WHERE id = current_setting('teste.antiga')::int $$,
  '23001', NULL, 'quem encerrou não muda depois'
);
SELECT throws_ok(
  $$ UPDATE designacoes_responsavel SET designado_por = '00000000-0000-0000-0000-000000002504'
     WHERE id = current_setting('teste.atual')::int $$,
  '23001', NULL, 'quem designou não muda'
);
SELECT lives_ok(
  $$ UPDATE designacoes_responsavel
     SET fim_em = now(), fim_motivo = 'desassociada', encerrado_por = '00000000-0000-0000-0000-000000002503'
     WHERE id = current_setting('teste.atual')::int $$,
  'a designação aberta também se fecha por desassociação'
);
SELECT is(
  (SELECT count(*) FROM designacoes_responsavel
   WHERE condominio_id = current_setting('teste.vista')::int AND area_id = current_setting('teste.eletrica')::int),
  2::bigint,
  'fechar não apaga: o histórico continua com as duas'
);

-- o autor sai do Auth: o nome some do histórico, a designação fica
SELECT lives_ok(
  $$ DELETE FROM auth.users WHERE id = '00000000-0000-0000-0000-000000002503' $$,
  'apagar quem designou não é barrado pelo histórico'
);
SELECT is(
  (SELECT designado_por IS NULL AND encerrado_por IS NULL
   FROM designacoes_responsavel WHERE id = current_setting('teste.antiga')::int),
  TRUE,
  'as referências a quem designou e a quem encerrou ficam nulas, e a linha permanece'
);
SELECT throws_ok(
  $$ DELETE FROM auth.users WHERE id = '00000000-0000-0000-0000-000000002501' $$,
  '23503', NULL, 'quem já foi designado não se apaga do Auth'
);

-- ninguém acessa a tabela direto pela API
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000002502","role":"authenticated"}';
SELECT throws_ok($$ SELECT * FROM designacoes_responsavel $$, '42501', NULL, 'quem está logado não lê a tabela');
SELECT throws_ok(
  $$ INSERT INTO designacoes_responsavel (condominio_id, area_id, usuario_id)
     VALUES (current_setting('teste.aurora')::int, current_setting('teste.hidraulica')::int,
             '00000000-0000-0000-0000-000000002502') $$,
  '42501', NULL, 'quem está logado não grava na tabela'
);
RESET ROLE;

SELECT * FROM finish();
ROLLBACK;
