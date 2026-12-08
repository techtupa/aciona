-- ORB-91: rejeitar_sugestao_agrupamento. O síndico do condomínio com a conta ativa rejeita com a base que viu:
-- a sugestão fica rejeitada e os relatos seguem separados. Repetir com a mesma base não muda nada; base
-- diferente, ou sugestão já confirmada, é conflito (23505).
BEGIN;
SELECT plan(21);

SELECT has_function('public', 'rejeitar_sugestao_agrupamento', ARRAY['integer', 'integer', 'text'],
  'rejeitar_sugestao_agrupamento existe');
SELECT is_definer('public', 'rejeitar_sugestao_agrupamento', ARRAY['integer', 'integer', 'text'], 'é SECURITY DEFINER');
SELECT is(
  (SELECT proconfig FROM pg_proc WHERE oid = 'public.rejeitar_sugestao_agrupamento(int, int, text)'::regprocedure),
  ARRAY['search_path=""'], 'o search_path é vazio');
SELECT is(has_function_privilege('anon', 'public.rejeitar_sugestao_agrupamento(int, int, text)', 'EXECUTE'), FALSE,
  'anon não executa');
SELECT is(
  pg_get_function_result('public.rejeitar_sugestao_agrupamento(int, int, text)'::regprocedure),
  'TABLE(id integer, estado text, alterado boolean)', 'devolve a sugestão, o estado e se algo mudou');

-- Vista: Sérgio (síndico), Sandra (síndica bloqueada), Marta (moradora). Aurora: Tânia (síndica).
INSERT INTO auth.users (id, banned_until) VALUES
  ('00000000-0000-0000-0000-000000004901', NULL),
  ('00000000-0000-0000-0000-000000004902', now() + interval '1 day'),
  ('00000000-0000-0000-0000-000000004903', NULL),
  ('00000000-0000-0000-0000-000000004905', NULL);
SELECT set_config('teste.vista', id::text, TRUE) FROM condominios WHERE nome = 'Vista';
SELECT set_config('teste.aurora', id::text, TRUE) FROM condominios WHERE nome = 'Aurora';
INSERT INTO vinculos (usuario_id, condominio_id, papel) VALUES
  ('00000000-0000-0000-0000-000000004901', current_setting('teste.vista')::int, 'sindico'),
  ('00000000-0000-0000-0000-000000004902', current_setting('teste.vista')::int, 'sindico'),
  ('00000000-0000-0000-0000-000000004903', current_setting('teste.vista')::int, 'morador'),
  ('00000000-0000-0000-0000-000000004905', current_setting('teste.aurora')::int, 'sindico');

WITH novas AS (
  INSERT INTO ocorrencias (condominio_id, local, descricao)
  SELECT CASE WHEN r IN ('X', 'Y') THEN current_setting('teste.aurora')::int ELSE current_setting('teste.vista')::int END,
         'Garagem', 'Relato ' || r
  FROM unnest(ARRAY['A', 'B', 'C', 'D', 'X', 'Y']) AS t (r)
  RETURNING id, descricao)
SELECT set_config('teste.' || lower(substr(descricao, 8, 1)), id::text, TRUE) FROM novas;

CREATE FUNCTION pg_temp.sugestao(p_condominio INT, p_ids INT[]) RETURNS INT LANGUAGE plpgsql AS $$
DECLARE v_id INT;
BEGIN
  INSERT INTO sugestoes_agrupamento (condominio_id, titulo, motivo) VALUES (p_condominio, 'T', 'M') RETURNING id INTO v_id;
  INSERT INTO sugestao_agrupamento_ocorrencias (sugestao_id, ocorrencia_id, condominio_id)
  SELECT v_id, unnest(p_ids), p_condominio;
  RETURN v_id;
END $$;
SELECT set_config('teste.s1', pg_temp.sugestao(current_setting('teste.vista')::int,
  ARRAY[current_setting('teste.a')::int, current_setting('teste.b')::int])::text, TRUE);
SELECT set_config('teste.s2', pg_temp.sugestao(current_setting('teste.vista')::int,
  ARRAY[current_setting('teste.c')::int, current_setting('teste.d')::int])::text, TRUE);
SELECT set_config('teste.sx', pg_temp.sugestao(current_setting('teste.aurora')::int,
  ARRAY[current_setting('teste.x')::int, current_setting('teste.y')::int])::text, TRUE);
SELECT set_config('teste.base1', base_da_sugestao(current_setting('teste.s1')::int), TRUE);
SELECT set_config('teste.base2', base_da_sugestao(current_setting('teste.s2')::int), TRUE);
SELECT set_config('teste.basex', base_da_sugestao(current_setting('teste.sx')::int), TRUE);

SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000004901","role":"authenticated"}';

-- 1. Base diferente: conflito
SELECT throws_ok(
  format('SELECT * FROM rejeitar_sugestao_agrupamento(%s, %s, %L)', current_setting('teste.vista'),
    current_setting('teste.s1'), md5('outra')),
  '23505', 'A sugestão mudou. Atualize e revise de novo.', 'a base que o síndico viu não é a atual');
SELECT throws_ok(
  format('SELECT * FROM rejeitar_sugestao_agrupamento(%s, %s, %L)', current_setting('teste.vista'), current_setting('teste.s1'), ''),
  '22023', 'Informe a base da sugestão.', 'base vazia');

-- 2. Rejeitar
SELECT results_eq(
  $$ SELECT id, estado, alterado FROM rejeitar_sugestao_agrupamento(
       current_setting('teste.vista')::int, current_setting('teste.s1')::int, current_setting('teste.base1')) $$,
  $$ VALUES (current_setting('teste.s1')::int, 'rejeitada', TRUE) $$, 'a sugestão é rejeitada');
RESET ROLE;
SELECT results_eq(
  $$ SELECT estado, base_decidida, decidida_por, decidida_em IS NOT NULL FROM sugestoes_agrupamento
     WHERE id = current_setting('teste.s1')::int $$,
  $$ VALUES ('rejeitada', current_setting('teste.base1'), '00000000-0000-0000-0000-000000004901'::uuid, TRUE) $$,
  'com a base usada e quem decidiu, tirado do token');
SELECT results_eq(
  $$ SELECT (SELECT count(*) FROM sugestao_agrupamento_ocorrencias WHERE sugestao_id = current_setting('teste.s1')::int AND pendente),
            (SELECT count(*) FROM incidentes) $$,
  $$ VALUES (0::bigint, 0::bigint) $$, 'os relatos saem da pendência e seguem separados, sem incidente');
SET LOCAL ROLE authenticated;

-- 3. Repetir
SELECT results_eq(
  $$ SELECT id, estado, alterado FROM rejeitar_sugestao_agrupamento(
       current_setting('teste.vista')::int, current_setting('teste.s1')::int, current_setting('teste.base1')) $$,
  $$ VALUES (current_setting('teste.s1')::int, 'rejeitada', FALSE) $$, 'repetir com a mesma base não muda nada');
SELECT throws_ok(
  format('SELECT * FROM rejeitar_sugestao_agrupamento(%s, %s, %L)', current_setting('teste.vista'),
    current_setting('teste.s1'), md5('outra')),
  '23505', 'A sugestão mudou. Atualize e revise de novo.', 'repetir com outra base é conflito');
SELECT throws_ok(
  format('SELECT * FROM confirmar_sugestao_agrupamento(%s, %s, %L)', current_setting('teste.vista'),
    current_setting('teste.s1'), current_setting('teste.base1')),
  '23505', 'A sugestão mudou. Atualize e revise de novo.', 'confirmar depois de rejeitar é conflito');

-- 4. Rejeitar depois de confirmar
SELECT lives_ok(
  format('SELECT * FROM confirmar_sugestao_agrupamento(%s, %s, %L)', current_setting('teste.vista'),
    current_setting('teste.s2'), current_setting('teste.base2')),
  'a outra sugestão é confirmada');
SELECT throws_ok(
  format('SELECT * FROM rejeitar_sugestao_agrupamento(%s, %s, %L)', current_setting('teste.vista'),
    current_setting('teste.s2'), current_setting('teste.base2')),
  '23505', 'A sugestão mudou. Atualize e revise de novo.', 'rejeitar uma confirmada é conflito, mesmo com a base dela');

-- 5. Outro condomínio, ou que não existe
SELECT throws_ok(
  format('SELECT * FROM rejeitar_sugestao_agrupamento(%s, %s, %L)', current_setting('teste.vista'),
    current_setting('teste.sx'), current_setting('teste.basex')),
  'P0002', 'Sugestão não encontrada.', 'a sugestão do Aurora, pelo Vista');
SELECT throws_ok(
  format('SELECT * FROM rejeitar_sugestao_agrupamento(%s, 999999, %L)', current_setting('teste.vista'), md5('x')),
  'P0002', 'Sugestão não encontrada.', 'uma sugestão que não existe');

-- 6. Quem não rejeita
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000004903","role":"authenticated"}';
SELECT throws_ok(
  format('SELECT * FROM rejeitar_sugestao_agrupamento(%s, %s, %L)', current_setting('teste.vista'),
    current_setting('teste.sx'), current_setting('teste.basex')),
  '42501', 'Só o síndico do condomínio acessa o agrupamento de relatos.', 'a moradora');
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000004902","role":"authenticated"}';
SELECT throws_ok(
  format('SELECT * FROM rejeitar_sugestao_agrupamento(%s, %s, %L)', current_setting('teste.vista'),
    current_setting('teste.sx'), current_setting('teste.basex')),
  '42501', 'Só o síndico do condomínio acessa o agrupamento de relatos.', 'a síndica bloqueada');
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000004905","role":"authenticated"}';
SELECT throws_ok(
  format('SELECT * FROM rejeitar_sugestao_agrupamento(%s, %s, %L)', current_setting('teste.aurora'),
    current_setting('teste.s1'), current_setting('teste.base1')),
  'P0002', 'Sugestão não encontrada.', 'a síndica do Aurora, com uma sugestão do Vista');
RESET ROLE;
SELECT results_eq(
  $$ SELECT estado FROM sugestoes_agrupamento WHERE id = current_setting('teste.sx')::int $$,
  $$ VALUES ('pendente') $$, 'as recusas não mudaram a sugestão do Aurora');

SELECT * FROM finish();
ROLLBACK;
