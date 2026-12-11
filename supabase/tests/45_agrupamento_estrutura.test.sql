-- ORB-91: as 4 tabelas do agrupamento de relatos. Chaves compostas com condominio_id impedem misturar
-- condomínios; um relato fica em um incidente só e em no máximo uma sugestão pendente. Leitura só para o
-- síndico do condomínio com a conta ativa, e nenhuma escrita direta. A fila ganha o incidente_id no fim.
BEGIN;
SELECT plan(45);

-- 1. Estrutura
SELECT has_table('public', 'sugestoes_agrupamento', 'sugestoes_agrupamento existe');
SELECT has_table('public', 'sugestao_agrupamento_ocorrencias', 'sugestao_agrupamento_ocorrencias existe');
SELECT has_table('public', 'incidentes', 'incidentes existe');
SELECT has_table('public', 'incidente_ocorrencias', 'incidente_ocorrencias existe');
SELECT columns_are('public', 'sugestoes_agrupamento', ARRAY[
  'id', 'condominio_id', 'estado', 'titulo', 'motivo', 'base_decidida', 'decidida_por', 'decidida_em', 'criado_em', 'ids_rejeitados'],
  'a sugestão tem estado, título, motivo e a decisão');
SELECT columns_are('public', 'sugestao_agrupamento_ocorrencias',
  ARRAY['sugestao_id', 'ocorrencia_id', 'condominio_id', 'pendente'], 'os relatos da sugestão');
SELECT columns_are('public', 'incidentes', ARRAY[
  'id', 'condominio_id', 'sugestao_id', 'titulo', 'motivo', 'confirmado_por', 'criado_em'],
  'o incidente, sem coluna de estado: todos são ativos nesta entrega');
SELECT columns_are('public', 'incidente_ocorrencias', ARRAY['incidente_id', 'ocorrencia_id', 'condominio_id'],
  'os relatos do incidente');

SELECT col_is_unique('public', 'ocorrencias', ARRAY['id', 'condominio_id'],
  'ocorrencias tem (id, condominio_id) único, para as chaves compostas');
SELECT col_is_unique('public', 'incidente_ocorrencias', ARRAY['ocorrencia_id'], 'um incidente por relato');
SELECT col_is_unique('public', 'incidentes', ARRAY['sugestao_id'], 'um incidente por sugestão');
SELECT has_index('public', 'sugestao_agrupamento_ocorrencias', 'idx_sugestao_agrupamento_uma_pendente',
  ARRAY['ocorrencia_id'], 'há o índice de uma sugestão pendente por relato');
SELECT is(
  (SELECT indisunique AND pg_get_expr(indpred, indrelid) = 'pendente'
   FROM pg_index WHERE indexrelid = 'public.idx_sugestao_agrupamento_uma_pendente'::regclass),
  TRUE, 'o índice é único e vale só para a sugestão pendente');

SELECT fk_ok('public', 'sugestao_agrupamento_ocorrencias', ARRAY['sugestao_id', 'condominio_id'],
  'public', 'sugestoes_agrupamento', ARRAY['id', 'condominio_id'], 'o relato da sugestão aponta para a sugestão do condomínio');
SELECT fk_ok('public', 'sugestao_agrupamento_ocorrencias', ARRAY['ocorrencia_id', 'condominio_id'],
  'public', 'ocorrencias', ARRAY['id', 'condominio_id'], 'e para o relato do mesmo condomínio');
SELECT fk_ok('public', 'incidentes', ARRAY['sugestao_id', 'condominio_id'],
  'public', 'sugestoes_agrupamento', ARRAY['id', 'condominio_id'], 'o incidente vem de uma sugestão do condomínio');
SELECT fk_ok('public', 'incidente_ocorrencias', ARRAY['incidente_id', 'condominio_id'],
  'public', 'incidentes', ARRAY['id', 'condominio_id'], 'o relato do incidente aponta para o incidente do condomínio');
SELECT fk_ok('public', 'incidente_ocorrencias', ARRAY['ocorrencia_id', 'condominio_id'],
  'public', 'ocorrencias', ARRAY['id', 'condominio_id'], 'e para o relato do mesmo condomínio');

SELECT is(
  (SELECT bool_and(relrowsecurity) FROM pg_class WHERE oid IN (
     'public.sugestoes_agrupamento'::regclass, 'public.sugestao_agrupamento_ocorrencias'::regclass,
     'public.incidentes'::regclass, 'public.incidente_ocorrencias'::regclass)),
  TRUE, 'as 4 tabelas têm RLS ligada');
SELECT table_privs_are('public', 'sugestoes_agrupamento', 'authenticated', ARRAY['SELECT'],
  'quem está logado só lê as sugestões');
SELECT table_privs_are('public', 'sugestao_agrupamento_ocorrencias', 'authenticated', ARRAY['SELECT'],
  'quem está logado só lê os relatos da sugestão');
SELECT table_privs_are('public', 'incidentes', 'authenticated', ARRAY['SELECT'], 'quem está logado só lê os incidentes');
SELECT table_privs_are('public', 'incidente_ocorrencias', 'authenticated', ARRAY['SELECT'],
  'quem está logado só lê os relatos do incidente');
SELECT table_privs_are('public', 'incidentes', 'anon', ARRAY[]::text[], 'anon não tem acesso nenhum');
SELECT table_privs_are('public', 'sugestoes_agrupamento', 'anon', ARRAY[]::text[], 'nem às sugestões');

-- o seed traz uma sugestão pendente (ORB-91): o teste parte sem nenhuma, só dentro desta transação
DELETE FROM sugestao_agrupamento_ocorrencias;
DELETE FROM sugestoes_agrupamento;

-- Vista: Sérgio (síndico), Sandra (síndica bloqueada), Marta (moradora que registra), Paulo (prestador).
-- Aurora: Tânia (síndica).
INSERT INTO auth.users (id, banned_until) VALUES
  ('00000000-0000-0000-0000-000000004501', NULL),
  ('00000000-0000-0000-0000-000000004502', now() + interval '1 day'),
  ('00000000-0000-0000-0000-000000004503', NULL),
  ('00000000-0000-0000-0000-000000004504', NULL),
  ('00000000-0000-0000-0000-000000004505', NULL);
SELECT set_config('teste.vista', id::text, TRUE) FROM condominios WHERE nome = 'Vista';
SELECT set_config('teste.aurora', id::text, TRUE) FROM condominios WHERE nome = 'Aurora';
INSERT INTO vinculos (usuario_id, condominio_id, papel) VALUES
  ('00000000-0000-0000-0000-000000004501', current_setting('teste.vista')::int, 'sindico'),
  ('00000000-0000-0000-0000-000000004502', current_setting('teste.vista')::int, 'sindico'),
  ('00000000-0000-0000-0000-000000004503', current_setting('teste.vista')::int, 'morador'),
  ('00000000-0000-0000-0000-000000004504', current_setting('teste.vista')::int, 'prestador'),
  ('00000000-0000-0000-0000-000000004505', current_setting('teste.aurora')::int, 'sindico');

-- relatos: A, B e C no Vista (A da Marta), D no Aurora
WITH novas AS (
  INSERT INTO ocorrencias (condominio_id, local, descricao, criado_por)
  VALUES (current_setting('teste.vista')::int, 'Garagem', 'Água no piso', '00000000-0000-0000-0000-000000004503'),
         (current_setting('teste.vista')::int, 'Garagem', 'Alagamento na vaga 12', NULL),
         (current_setting('teste.vista')::int, 'Hall', 'Lâmpada apagada', NULL),
         (current_setting('teste.aurora')::int, 'Garagem', 'Água na rampa', NULL)
  RETURNING id)
SELECT set_config('teste.ids', array_agg(id ORDER BY id)::text, TRUE) FROM novas;
SELECT set_config('teste.a', (current_setting('teste.ids')::int[])[1]::text, TRUE),
       set_config('teste.b', (current_setting('teste.ids')::int[])[2]::text, TRUE),
       set_config('teste.c', (current_setting('teste.ids')::int[])[3]::text, TRUE),
       set_config('teste.d', (current_setting('teste.ids')::int[])[4]::text, TRUE);

-- uma sugestão confirmada (A e B) com o incidente, e uma pendente (C) no Vista; uma pendente no Aurora (D)
INSERT INTO sugestoes_agrupamento (condominio_id, estado, titulo, motivo, base_decidida, decidida_em)
VALUES (current_setting('teste.vista')::int, 'confirmada', 'Alagamento na garagem', 'Água na garagem.', 'b', now());
SELECT set_config('teste.confirmada', currval(pg_get_serial_sequence('sugestoes_agrupamento', 'id'))::text, TRUE);
INSERT INTO sugestoes_agrupamento (condominio_id, titulo, motivo)
VALUES (current_setting('teste.vista')::int, 'Hall escuro', 'Luz.');
SELECT set_config('teste.pendente', currval(pg_get_serial_sequence('sugestoes_agrupamento', 'id'))::text, TRUE);
INSERT INTO sugestoes_agrupamento (condominio_id, titulo, motivo)
VALUES (current_setting('teste.aurora')::int, 'Rampa', 'Água.');
SELECT set_config('teste.aurora_sug', currval(pg_get_serial_sequence('sugestoes_agrupamento', 'id'))::text, TRUE);
INSERT INTO sugestao_agrupamento_ocorrencias (sugestao_id, ocorrencia_id, condominio_id, pendente) VALUES
  (current_setting('teste.confirmada')::int, current_setting('teste.a')::int, current_setting('teste.vista')::int, FALSE),
  (current_setting('teste.confirmada')::int, current_setting('teste.b')::int, current_setting('teste.vista')::int, FALSE),
  (current_setting('teste.pendente')::int, current_setting('teste.c')::int, current_setting('teste.vista')::int, TRUE),
  (current_setting('teste.aurora_sug')::int, current_setting('teste.d')::int, current_setting('teste.aurora')::int, TRUE);
INSERT INTO incidentes (condominio_id, sugestao_id, titulo, motivo, confirmado_por)
VALUES (current_setting('teste.vista')::int, current_setting('teste.confirmada')::int, 'Alagamento na garagem',
        'Água na garagem.', '00000000-0000-0000-0000-000000004501');
SELECT set_config('teste.incidente', currval(pg_get_serial_sequence('incidentes', 'id'))::text, TRUE);
INSERT INTO incidente_ocorrencias (incidente_id, ocorrencia_id, condominio_id) VALUES
  (current_setting('teste.incidente')::int, current_setting('teste.a')::int, current_setting('teste.vista')::int),
  (current_setting('teste.incidente')::int, current_setting('teste.b')::int, current_setting('teste.vista')::int);

-- 2. O banco recusa o que não cabe
SELECT throws_ok(
  $$ INSERT INTO incidente_ocorrencias (incidente_id, ocorrencia_id, condominio_id)
     VALUES (current_setting('teste.incidente')::int, current_setting('teste.d')::int, current_setting('teste.vista')::int) $$,
  '23503', NULL, 'um relato do Aurora não entra num incidente do Vista');
SELECT throws_ok(
  $$ INSERT INTO sugestao_agrupamento_ocorrencias (sugestao_id, ocorrencia_id, condominio_id, pendente)
     VALUES (current_setting('teste.pendente')::int, current_setting('teste.d')::int, current_setting('teste.aurora')::int, FALSE) $$,
  '23503', NULL, 'nem numa sugestão do Vista');
SELECT throws_ok(
  $$ INSERT INTO incidente_ocorrencias (incidente_id, ocorrencia_id, condominio_id)
     VALUES (current_setting('teste.incidente')::int, current_setting('teste.a')::int, current_setting('teste.vista')::int) $$,
  '23505', NULL, 'o relato já está num incidente');
SELECT throws_ok(
  $$ INSERT INTO sugestao_agrupamento_ocorrencias (sugestao_id, ocorrencia_id, condominio_id)
     VALUES (current_setting('teste.confirmada')::int, current_setting('teste.c')::int, current_setting('teste.vista')::int) $$,
  '23505', NULL, 'um relato fica em no máximo uma sugestão pendente');
SELECT lives_ok(
  $$ INSERT INTO sugestao_agrupamento_ocorrencias (sugestao_id, ocorrencia_id, condominio_id, pendente)
     VALUES (current_setting('teste.confirmada')::int, current_setting('teste.c')::int, current_setting('teste.vista')::int, FALSE) $$,
  'fora da pendência, o relato pode aparecer em outra sugestão');
SELECT throws_ok(
  $$ INSERT INTO sugestoes_agrupamento (condominio_id, estado, titulo, motivo)
     VALUES (current_setting('teste.vista')::int, 'aberta', 'T', 'M') $$,
  '23514', NULL, 'estado só pendente, confirmada ou rejeitada');
SELECT throws_ok(
  $$ INSERT INTO sugestoes_agrupamento (condominio_id, estado, titulo, motivo)
     VALUES (current_setting('teste.vista')::int, 'rejeitada', 'T', 'M') $$,
  '23514', NULL, 'a sugestão decidida tem a base e a data da decisão');
SELECT throws_ok(
  $$ INSERT INTO sugestoes_agrupamento (condominio_id, titulo, motivo)
     VALUES (current_setting('teste.vista')::int, repeat('a', 81), 'M') $$,
  '23514', NULL, 'título com no máximo 80 caracteres');
SELECT throws_ok(
  $$ INSERT INTO sugestoes_agrupamento (condominio_id, titulo, motivo)
     VALUES (current_setting('teste.vista')::int, ' T', 'M') $$,
  '23514', NULL, 'título sem espaços nas pontas');
SELECT throws_ok(
  $$ INSERT INTO sugestoes_agrupamento (condominio_id, titulo, motivo)
     VALUES (current_setting('teste.vista')::int, 'T', repeat('a', 501)) $$,
  '23514', NULL, 'motivo com no máximo 500 caracteres');

-- 3. Quem lê
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000004501","role":"authenticated"}';
SELECT results_eq(
  $$ SELECT (SELECT count(*) FROM sugestoes_agrupamento), (SELECT count(*) FROM sugestao_agrupamento_ocorrencias),
            (SELECT count(*) FROM incidentes), (SELECT count(*) FROM incidente_ocorrencias) $$,
  $$ VALUES (2::bigint, 4::bigint, 1::bigint, 2::bigint) $$,
  'o síndico do Vista lê só o que é do Vista');
SELECT results_eq(
  $$ SELECT numero, incidente_id FROM fila_ocorrencias
     WHERE id IN (current_setting('teste.a')::int, current_setting('teste.c')::int) ORDER BY id $$,
  $$ VALUES (formatar_numero(current_setting('teste.a')::int), current_setting('teste.incidente')::int),
            (formatar_numero(current_setting('teste.c')::int), NULL::int) $$,
  'a fila do síndico traz o incidente_id do relato agrupado e nulo no avulso');
SELECT throws_ok(
  $$ INSERT INTO sugestoes_agrupamento (condominio_id, titulo, motivo) VALUES (current_setting('teste.vista')::int, 'T', 'M') $$,
  '42501', NULL, 'nem o síndico grava direto');
SELECT throws_ok(
  $$ UPDATE sugestoes_agrupamento SET estado = 'rejeitada' $$,
  '42501', NULL, 'nem muda o estado direto');
SELECT throws_ok(
  $$ DELETE FROM incidente_ocorrencias $$,
  '42501', NULL, 'nem desfaz o incidente direto');

SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000004503","role":"authenticated"}';
SELECT results_eq(
  $$ SELECT (SELECT count(*) FROM sugestoes_agrupamento) + (SELECT count(*) FROM sugestao_agrupamento_ocorrencias)
            + (SELECT count(*) FROM incidentes) + (SELECT count(*) FROM incidente_ocorrencias) $$,
  $$ VALUES (0::bigint) $$, 'a moradora não lê nada do agrupamento');
SELECT results_eq(
  $$ SELECT numero, incidente_id FROM fila_ocorrencias $$,
  $$ VALUES (formatar_numero(current_setting('teste.a')::int), NULL::int) $$,
  'na fila, a moradora vê o relato dela com o incidente_id nulo');

SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000004504","role":"authenticated"}';
SELECT is((SELECT count(*) FROM sugestoes_agrupamento) + (SELECT count(*) FROM incidentes), 0::bigint,
  'o prestador não lê nada');
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000004502","role":"authenticated"}';
SELECT is((SELECT count(*) FROM sugestoes_agrupamento) + (SELECT count(*) FROM incidentes), 0::bigint,
  'a síndica bloqueada não lê nada');
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000004505","role":"authenticated"}';
SELECT results_eq(
  $$ SELECT (SELECT count(*) FROM sugestoes_agrupamento), (SELECT count(*) FROM incidentes) $$,
  $$ VALUES (1::bigint, 0::bigint) $$, 'a síndica do Aurora lê só a sugestão do Aurora');
RESET ROLE;

SELECT * FROM finish();
ROLLBACK;
