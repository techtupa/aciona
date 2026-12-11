-- ORB-91: confirmar_sugestao_agrupamento. O síndico do condomínio com a conta ativa confirma com a base que viu:
-- nasce o incidente com os relatos, e a sugestão fica confirmada. Repetir com a mesma base devolve o mesmo
-- incidente; base diferente, ou sugestão já decidida de outro jeito, é conflito (23505).
BEGIN;
SELECT plan(32);

SELECT has_function('public', 'confirmar_sugestao_agrupamento', ARRAY['integer', 'integer', 'text'],
  'confirmar_sugestao_agrupamento existe');
SELECT is_definer('public', 'confirmar_sugestao_agrupamento', ARRAY['integer', 'integer', 'text'], 'é SECURITY DEFINER');
SELECT is(
  (SELECT proconfig FROM pg_proc WHERE oid = 'public.confirmar_sugestao_agrupamento(int, int, text)'::regprocedure),
  ARRAY['search_path=""'], 'o search_path é vazio');
SELECT is(has_function_privilege('anon', 'public.confirmar_sugestao_agrupamento(int, int, text)', 'EXECUTE'), FALSE,
  'anon não executa');
SELECT is(
  pg_get_function_result('public.confirmar_sugestao_agrupamento(int, int, text)'::regprocedure),
  'TABLE(alterado boolean, incidente jsonb)', 'devolve se algo mudou e o incidente');

-- Vista: Sérgio (síndico), Sandra (síndica bloqueada), Marta (moradora), Paulo (prestador). Aurora: Tânia (síndica).
INSERT INTO auth.users (id, banned_until) VALUES
  ('00000000-0000-0000-0000-000000004801', NULL),
  ('00000000-0000-0000-0000-000000004802', now() + interval '1 day'),
  ('00000000-0000-0000-0000-000000004803', NULL),
  ('00000000-0000-0000-0000-000000004804', NULL),
  ('00000000-0000-0000-0000-000000004805', NULL);
SELECT set_config('teste.vista', id::text, TRUE) FROM condominios WHERE nome = 'Vista';
SELECT set_config('teste.aurora', id::text, TRUE) FROM condominios WHERE nome = 'Aurora';
INSERT INTO vinculos (usuario_id, condominio_id, papel) VALUES
  ('00000000-0000-0000-0000-000000004801', current_setting('teste.vista')::int, 'sindico'),
  ('00000000-0000-0000-0000-000000004802', current_setting('teste.vista')::int, 'sindico'),
  ('00000000-0000-0000-0000-000000004803', current_setting('teste.vista')::int, 'morador'),
  ('00000000-0000-0000-0000-000000004804', current_setting('teste.vista')::int, 'prestador'),
  ('00000000-0000-0000-0000-000000004805', current_setting('teste.aurora')::int, 'sindico');

-- Vista: A, B e C (C com descrição longa); D e E noutra sugestão. Aurora: X e Y.
WITH novas AS (
  INSERT INTO ocorrencias (condominio_id, local, descricao, criado_em)
  SELECT CASE WHEN r IN ('X', 'Y') THEN current_setting('teste.aurora')::int ELSE current_setting('teste.vista')::int END,
         'Garagem', CASE WHEN r = 'C' THEN 'Relato C ' || repeat('a', 200) ELSE 'Relato ' || r END,
         '2026-12-08 10:00-03'::timestamptz - n * interval '1 hour'
  FROM unnest(ARRAY['A', 'B', 'C', 'D', 'E', 'X', 'Y']) WITH ORDINALITY AS t (r, n)
  RETURNING id, descricao)
SELECT set_config('teste.' || lower(substr(descricao, 8, 1)), id::text, TRUE) FROM novas;

CREATE FUNCTION pg_temp.sugestao(p_condominio INT, p_ids INT[]) RETURNS INT LANGUAGE plpgsql AS $$
DECLARE v_id INT;
BEGIN
  INSERT INTO sugestoes_agrupamento (condominio_id, titulo, motivo)
  VALUES (p_condominio, 'Alagamento na garagem', 'Água no piso.') RETURNING id INTO v_id;
  INSERT INTO sugestao_agrupamento_ocorrencias (sugestao_id, ocorrencia_id, condominio_id)
  SELECT v_id, unnest(p_ids), p_condominio;
  RETURN v_id;
END $$;
SELECT set_config('teste.s1', pg_temp.sugestao(current_setting('teste.vista')::int,
  ARRAY[current_setting('teste.a')::int, current_setting('teste.b')::int, current_setting('teste.c')::int])::text, TRUE);
SELECT set_config('teste.s2', pg_temp.sugestao(current_setting('teste.vista')::int,
  ARRAY[current_setting('teste.d')::int, current_setting('teste.e')::int])::text, TRUE);
SELECT set_config('teste.sx', pg_temp.sugestao(current_setting('teste.aurora')::int,
  ARRAY[current_setting('teste.x')::int, current_setting('teste.y')::int])::text, TRUE);
SELECT set_config('teste.base1', base_da_sugestao(current_setting('teste.s1')::int), TRUE);
SELECT set_config('teste.base2', base_da_sugestao(current_setting('teste.s2')::int), TRUE);
SELECT set_config('teste.basex', base_da_sugestao(current_setting('teste.sx')::int), TRUE);

SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000004801","role":"authenticated"}';

-- 1. Base diferente: conflito, sem gravar nada
SELECT throws_ok(
  format('SELECT * FROM confirmar_sugestao_agrupamento(%s, %s, %L)', current_setting('teste.vista'),
    current_setting('teste.s1'), md5('outra')),
  '23505', 'A sugestão mudou. Atualize e revise de novo.', 'a base que o síndico viu não é a atual');
SELECT throws_ok(
  format('SELECT * FROM confirmar_sugestao_agrupamento(%s, %s, NULL)', current_setting('teste.vista'), current_setting('teste.s1')),
  '22023', 'Informe a base da sugestão.', 'sem a base');
RESET ROLE;
SELECT results_eq(
  $$ SELECT estado, (SELECT count(*) FROM incidentes) FROM sugestoes_agrupamento WHERE id = current_setting('teste.s1')::int $$,
  $$ VALUES ('pendente', 0::bigint) $$, 'a sugestão continua pendente, sem incidente');
SET LOCAL ROLE authenticated;

-- 2. Confirmar
SELECT set_config('teste.resposta', to_jsonb(r)::text, TRUE) FROM confirmar_sugestao_agrupamento(
  current_setting('teste.vista')::int, current_setting('teste.s1')::int, current_setting('teste.base1')) r;
SELECT is((current_setting('teste.resposta')::jsonb ->> 'alterado')::boolean, TRUE, 'a confirmação grava');
SELECT set_config('teste.incidente', current_setting('teste.resposta')::jsonb -> 'incidente' ->> 'id', TRUE);
SELECT results_eq(
  $$ SELECT (current_setting('teste.resposta')::jsonb -> 'incidente') - 'criado_em'::text - 'id'::text $$,
  $$ SELECT jsonb_build_object(
       'titulo', 'Alagamento na garagem', 'motivo', 'Os 3 relatos indicam Garagem como local.',
       'relatos', jsonb_agg(jsonb_build_object('numero', formatar_numero(o.id), 'local', o.local,
                    'resumo', left(o.descricao, 120), 'status', o.status, 'criado_em', o.criado_em) ORDER BY o.criado_em))
     FROM ocorrencias o
     WHERE o.id IN (current_setting('teste.a')::int, current_setting('teste.b')::int, current_setting('teste.c')::int) $$,
  'o incidente traz o título, o motivo e os relatos (número, local, resumo, status e data), do mais antigo ao mais novo');
SELECT ok((current_setting('teste.resposta')::jsonb -> 'incidente' ->> 'criado_em')::timestamptz IS NOT NULL,
  'e a data do incidente');
RESET ROLE;
SELECT results_eq(
  $$ SELECT i.condominio_id, i.sugestao_id, i.confirmado_por, i.titulo FROM incidentes i
     WHERE i.id = current_setting('teste.incidente')::int $$,
  $$ VALUES (current_setting('teste.vista')::int, current_setting('teste.s1')::int,
             '00000000-0000-0000-0000-000000004801'::uuid, 'Alagamento na garagem') $$,
  'o incidente guarda quem confirmou, tirado do token');
SELECT is(
  (SELECT array_agg(ocorrencia_id ORDER BY ocorrencia_id) FROM incidente_ocorrencias
   WHERE incidente_id = current_setting('teste.incidente')::int),
  ARRAY[current_setting('teste.a')::int, current_setting('teste.b')::int, current_setting('teste.c')::int],
  'os três relatos entram no incidente, com os números originais');
SELECT results_eq(
  $$ SELECT estado, base_decidida, decidida_por, decidida_em IS NOT NULL FROM sugestoes_agrupamento
     WHERE id = current_setting('teste.s1')::int $$,
  $$ VALUES ('confirmada', current_setting('teste.base1'), '00000000-0000-0000-0000-000000004801'::uuid, TRUE) $$,
  'a sugestão fica confirmada, com a base usada na decisão');
SELECT is(
  (SELECT count(*) FROM sugestao_agrupamento_ocorrencias WHERE sugestao_id = current_setting('teste.s1')::int AND pendente),
  0::bigint, 'os relatos saem da pendência');
SET LOCAL ROLE authenticated;

-- 3. Repetir
SELECT results_eq(
  $$ SELECT alterado, (incidente ->> 'id')::int FROM confirmar_sugestao_agrupamento(
       current_setting('teste.vista')::int, current_setting('teste.s1')::int, current_setting('teste.base1')) $$,
  $$ VALUES (FALSE, current_setting('teste.incidente')::int) $$,
  'repetir com a mesma base devolve o mesmo incidente, com alterado false');
SELECT throws_ok(
  format('SELECT * FROM confirmar_sugestao_agrupamento(%s, %s, %L)', current_setting('teste.vista'),
    current_setting('teste.s1'), base_da_sugestao(current_setting('teste.s1')::int)),
  '23505', 'A sugestão mudou. Atualize e revise de novo.', 'repetir com outra base, mesmo a atual, é conflito');
SELECT throws_ok(
  format('SELECT * FROM rejeitar_sugestao_agrupamento(%s, %s, %L)', current_setting('teste.vista'),
    current_setting('teste.s1'), current_setting('teste.base1')),
  '23505', 'A sugestão mudou. Atualize e revise de novo.', 'rejeitar depois de confirmar é conflito');
RESET ROLE;
SELECT is((SELECT count(*) FROM incidentes), 1::bigint, 'continua um incidente só');

-- ORB-149: resta só um aberto. Nem a base recalculada permite confirmar.
UPDATE ocorrencias SET status = 'resolvida' WHERE id = current_setting('teste.e')::int;
SET LOCAL ROLE authenticated;
SELECT throws_ok(
  format('SELECT * FROM confirmar_sugestao_agrupamento(%s, %s, %L)', current_setting('teste.vista'),
    current_setting('teste.s2'), current_setting('teste.base2')),
  '23505', 'A sugestão mudou. Atualize e revise de novo.', 'a base de antes do relato resolvido não vale mais');
SELECT throws_ok(
  format('SELECT * FROM confirmar_sugestao_agrupamento(%s, %s, %L)', current_setting('teste.vista'),
    current_setting('teste.s2'), base_da_sugestao(current_setting('teste.s2')::int)),
  '23505', 'A sugestão mudou. Atualize e revise de novo.', 'não confirma com menos de dois abertos');
SELECT is_empty(format('SELECT id FROM sugestoes_pendentes(%s) WHERE id = %s',
  current_setting('teste.vista'), current_setting('teste.s2')), 'não oferece sugestão com um relato só');

-- 5. Sugestão que não é deste condomínio, ou que não existe
SELECT throws_ok(
  format('SELECT * FROM confirmar_sugestao_agrupamento(%s, %s, %L)', current_setting('teste.vista'),
    current_setting('teste.sx'), current_setting('teste.basex')),
  'P0002', 'Sugestão não encontrada.', 'a sugestão do Aurora, pelo Vista');
SELECT throws_ok(
  format('SELECT * FROM confirmar_sugestao_agrupamento(%s, 999999, %L)', current_setting('teste.vista'), md5('x')),
  'P0002', 'Sugestão não encontrada.', 'uma sugestão que não existe');

-- 6. Quem não confirma
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000004803","role":"authenticated"}';
SELECT throws_ok(
  format('SELECT * FROM confirmar_sugestao_agrupamento(%s, %s, NULL)', current_setting('teste.aurora'), current_setting('teste.sx')),
  '42501', 'Só o síndico do condomínio acessa o agrupamento de relatos.', 'a moradora, antes de conferir a base');
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000004804","role":"authenticated"}';
SELECT throws_ok(
  format('SELECT * FROM confirmar_sugestao_agrupamento(%s, %s, %L)', current_setting('teste.vista'),
    current_setting('teste.sx'), current_setting('teste.basex')),
  '42501', 'Só o síndico do condomínio acessa o agrupamento de relatos.', 'o prestador');
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000004802","role":"authenticated"}';
SELECT throws_ok(
  format('SELECT * FROM confirmar_sugestao_agrupamento(%s, %s, %L)', current_setting('teste.vista'),
    current_setting('teste.sx'), current_setting('teste.basex')),
  '42501', 'Só o síndico do condomínio acessa o agrupamento de relatos.', 'a síndica bloqueada');
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000004805","role":"authenticated"}';
SELECT throws_ok(
  format('SELECT * FROM confirmar_sugestao_agrupamento(%s, %s, %L)', current_setting('teste.vista'),
    current_setting('teste.sx'), current_setting('teste.basex')),
  '42501', 'Só o síndico do condomínio acessa o agrupamento de relatos.', 'a síndica do Aurora, pelo Vista');
SELECT throws_ok(
  format('SELECT * FROM confirmar_sugestao_agrupamento(%s, %s, %L)', current_setting('teste.aurora'),
    current_setting('teste.s1'), current_setting('teste.base1')),
  'P0002', 'Sugestão não encontrada.', 'a síndica do Aurora, com uma sugestão do Vista');
RESET ROLE;
SELECT results_eq(
  $$ SELECT estado FROM sugestoes_agrupamento WHERE id = current_setting('teste.sx')::int $$,
  $$ VALUES ('pendente') $$, 'as recusas não mudaram a sugestão do Aurora');

-- 7. Um relato num incidente não entra em outra sugestão
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000004801","role":"authenticated"}';
SELECT throws_ok(
  format('SELECT * FROM registrar_sugestao_agrupamento(%s, ARRAY[%L, %L], %L, %L)', current_setting('teste.vista'),
    formatar_numero(current_setting('teste.a')::int), formatar_numero(current_setting('teste.d')::int), 'T', 'M'),
  '22023', 'Os relatos precisam ser abertos, deste condomínio e fora de incidente.',
  'relatos agrupados não voltam a ser sugeridos');
SELECT results_eq(
  $$ SELECT count(*) FROM fila_ocorrencias WHERE incidente_id IS NOT NULL AND condominio_id = current_setting('teste.vista')::int $$,
  $$ VALUES (3::bigint) $$, 'apenas os três relatos confirmados têm incidente_id');
RESET ROLE;

SELECT * FROM finish();
ROLLBACK;
