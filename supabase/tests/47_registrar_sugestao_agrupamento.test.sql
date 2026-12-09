-- ORB-91: registrar_sugestao_agrupamento. Só o síndico do condomínio com a conta ativa registra; os relatos
-- precisam ser pelo menos 2, do condomínio, abertos e fora de incidente. Se o grupo não toca nenhuma sugestão
-- pendente, nasce uma; se toca uma, ela cresce; se toca duas ou mais, nada muda.
BEGIN;
SELECT plan(36);

SELECT has_function('public', 'registrar_sugestao_agrupamento', ARRAY['integer', 'text[]', 'text', 'text'],
  'registrar_sugestao_agrupamento existe');
SELECT is_definer('public', 'registrar_sugestao_agrupamento', ARRAY['integer', 'text[]', 'text', 'text'],
  'é SECURITY DEFINER: grava o que nenhum GRANT libera');
SELECT is(
  (SELECT proconfig FROM pg_proc WHERE oid = 'public.registrar_sugestao_agrupamento(int, text[], text, text)'::regprocedure),
  ARRAY['search_path=""'], 'o search_path é vazio');
SELECT is(has_function_privilege('anon', 'public.registrar_sugestao_agrupamento(int, text[], text, text)', 'EXECUTE'),
  FALSE, 'anon não executa');
SELECT is(
  pg_get_function_result('public.registrar_sugestao_agrupamento(int, text[], text, text)'::regprocedure),
  'TABLE(sugestao_id integer, alterado boolean)', 'devolve a sugestão e se algo mudou');

-- o seed traz uma sugestão pendente (ORB-91): o teste parte sem nenhuma, só dentro desta transação
DELETE FROM sugestao_agrupamento_ocorrencias;
DELETE FROM sugestoes_agrupamento;

-- Vista: Sérgio (síndico), Sandra (síndica bloqueada), Marta (moradora), Paulo (prestador). Aurora: Tânia (síndica).
INSERT INTO auth.users (id, banned_until) VALUES
  ('00000000-0000-0000-0000-000000004701', NULL),
  ('00000000-0000-0000-0000-000000004702', now() + interval '1 day'),
  ('00000000-0000-0000-0000-000000004703', NULL),
  ('00000000-0000-0000-0000-000000004704', NULL),
  ('00000000-0000-0000-0000-000000004705', NULL);
SELECT set_config('teste.vista', id::text, TRUE) FROM condominios WHERE nome = 'Vista';
SELECT set_config('teste.aurora', id::text, TRUE) FROM condominios WHERE nome = 'Aurora';
INSERT INTO vinculos (usuario_id, condominio_id, papel) VALUES
  ('00000000-0000-0000-0000-000000004701', current_setting('teste.vista')::int, 'sindico'),
  ('00000000-0000-0000-0000-000000004702', current_setting('teste.vista')::int, 'sindico'),
  ('00000000-0000-0000-0000-000000004703', current_setting('teste.vista')::int, 'morador'),
  ('00000000-0000-0000-0000-000000004704', current_setting('teste.vista')::int, 'prestador'),
  ('00000000-0000-0000-0000-000000004705', current_setting('teste.aurora')::int, 'sindico');

-- Vista: A a F abertos, R resolvido, G num incidente. Aurora: X.
WITH novas AS (
  INSERT INTO ocorrencias (condominio_id, local, descricao, status)
  SELECT CASE WHEN r = 'X' THEN current_setting('teste.aurora')::int ELSE current_setting('teste.vista')::int END,
         'Garagem', 'Relato ' || r, CASE WHEN r = 'R' THEN 'resolvida' WHEN r = 'B' THEN 'em_andamento' ELSE 'registrada' END
  FROM unnest(ARRAY['A', 'B', 'C', 'D', 'E', 'F', 'R', 'G', 'X']) WITH ORDINALITY AS t (r, n)
  ORDER BY n
  RETURNING id, descricao)
SELECT set_config('teste.' || lower(substr(descricao, 8)), formatar_numero(id), TRUE) FROM novas;
INSERT INTO sugestoes_agrupamento (condominio_id, estado, titulo, motivo, base_decidida, decidida_em)
VALUES (current_setting('teste.vista')::int, 'confirmada', 'T', 'M', 'b', now());
INSERT INTO incidentes (condominio_id, sugestao_id, titulo, motivo)
VALUES (current_setting('teste.vista')::int, currval(pg_get_serial_sequence('sugestoes_agrupamento', 'id')), 'T', 'M');
INSERT INTO incidente_ocorrencias (incidente_id, ocorrencia_id, condominio_id)
VALUES (currval(pg_get_serial_sequence('incidentes', 'id')), id_do_numero(current_setting('teste.g')),
        current_setting('teste.vista')::int);

CREATE FUNCTION pg_temp.membros(p_sugestao INT) RETURNS TEXT[] LANGUAGE sql AS $$
  SELECT COALESCE(array_agg(formatar_numero(ocorrencia_id) ORDER BY ocorrencia_id), '{}')
  FROM sugestao_agrupamento_ocorrencias WHERE sugestao_id = p_sugestao AND pendente
$$;

SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000004701","role":"authenticated"}';

-- 1. Nasce uma sugestão
SELECT set_config('teste.s1', sugestao_id::text, TRUE) FROM registrar_sugestao_agrupamento(
  current_setting('teste.vista')::int, ARRAY[current_setting('teste.b'), current_setting('teste.a')],
  '  Alagamento na garagem ', E'Água no piso da garagem.\n');
RESET ROLE;
SELECT results_eq(
  $$ SELECT estado, titulo, motivo, base_decidida, condominio_id FROM sugestoes_agrupamento
     WHERE id = current_setting('teste.s1')::int $$,
  $$ VALUES ('pendente', 'Alagamento na garagem', 'Água no piso da garagem.', NULL::text, current_setting('teste.vista')::int) $$,
  'a sugestão nasce pendente, com o título e o motivo sem os espaços das pontas');
SELECT is(pg_temp.membros(current_setting('teste.s1')::int), ARRAY[current_setting('teste.a'), current_setting('teste.b')],
  'com os dois relatos, um aberto registrado e um em andamento');
SET LOCAL ROLE authenticated;

-- 2. A sugestão cresce quando o grupo toca uma só pendente
SELECT results_eq(
  $$ SELECT sugestao_id, alterado FROM registrar_sugestao_agrupamento(current_setting('teste.vista')::int,
       ARRAY[current_setting('teste.b'), current_setting('teste.c')], 'Alagamento no subsolo', 'Três relatos de água.') $$,
  $$ VALUES (current_setting('teste.s1')::int, TRUE) $$,
  'o grupo que toca a pendente faz ela crescer');
RESET ROLE;
SELECT is(pg_temp.membros(current_setting('teste.s1')::int),
  ARRAY[current_setting('teste.a'), current_setting('teste.b'), current_setting('teste.c')],
  'o relato novo entra, e os que já estavam ficam');
SELECT results_eq(
  $$ SELECT titulo, motivo FROM sugestoes_agrupamento WHERE id = current_setting('teste.s1')::int $$,
  $$ VALUES ('Alagamento no subsolo', 'Três relatos de água.') $$, 'o título e o motivo mudam');
SET LOCAL ROLE authenticated;

-- 3. Sem relato novo, nada muda
SELECT results_eq(
  $$ SELECT sugestao_id, alterado FROM registrar_sugestao_agrupamento(current_setting('teste.vista')::int,
       ARRAY[current_setting('teste.a'), current_setting('teste.c')], 'Outro título', 'Outro motivo.') $$,
  $$ VALUES (current_setting('teste.s1')::int, FALSE) $$,
  'um subconjunto da pendente não muda nada');
RESET ROLE;
SELECT results_eq(
  $$ SELECT titulo, motivo FROM sugestoes_agrupamento WHERE id = current_setting('teste.s1')::int $$,
  $$ VALUES ('Alagamento no subsolo', 'Três relatos de água.') $$, 'o título e o motivo ficam como estavam');
SET LOCAL ROLE authenticated;

-- 4. Outra sugestão, e um grupo que toca as duas
SELECT set_config('teste.s2', sugestao_id::text, TRUE) FROM registrar_sugestao_agrupamento(
  current_setting('teste.vista')::int, ARRAY[current_setting('teste.d'), current_setting('teste.e')], 'Portão', 'Portão.');
SELECT isnt(current_setting('teste.s2'), current_setting('teste.s1'), 'um grupo sem relação vira outra sugestão');
SELECT results_eq(
  $$ SELECT sugestao_id, alterado FROM registrar_sugestao_agrupamento(current_setting('teste.vista')::int,
       ARRAY[current_setting('teste.c'), current_setting('teste.d'), current_setting('teste.f')], 'Junta', 'Junta.') $$,
  $$ VALUES (NULL::int, FALSE) $$,
  'o grupo que toca duas pendentes não grava nada');
RESET ROLE;
SELECT results_eq(
  $$ SELECT pg_temp.membros(current_setting('teste.s1')::int), pg_temp.membros(current_setting('teste.s2')::int),
            (SELECT count(*) FROM sugestoes_agrupamento WHERE estado = 'pendente') $$,
  $$ VALUES (ARRAY[current_setting('teste.a'), current_setting('teste.b'), current_setting('teste.c')],
             ARRAY[current_setting('teste.d'), current_setting('teste.e')], 2::bigint) $$,
  'as duas sugestões ficam como estavam, e o relato novo não entra em nenhuma');

-- 5. Depois de rejeitada, os relatos ficam livres, mas o mesmo conjunto não volta (PR 2, detalhes no 51)
UPDATE sugestoes_agrupamento SET estado = 'rejeitada', base_decidida = 'b', decidida_em = now()
WHERE id = current_setting('teste.s2')::int;
UPDATE sugestao_agrupamento_ocorrencias SET pendente = FALSE WHERE sugestao_id = current_setting('teste.s2')::int;
SET LOCAL ROLE authenticated;
SELECT results_eq(
  $$ SELECT sugestao_id, alterado FROM registrar_sugestao_agrupamento(
       current_setting('teste.vista')::int, ARRAY[current_setting('teste.d'), current_setting('teste.e')], 'Portão', 'Portão.') $$,
  $$ VALUES (NULL::int, FALSE) $$,
  'o mesmo conjunto de uma sugestão rejeitada não volta');
SELECT results_eq(
  $$ SELECT sugestao_id <> current_setting('teste.s2')::int, alterado FROM registrar_sugestao_agrupamento(
       current_setting('teste.vista')::int, ARRAY[current_setting('teste.d'), current_setting('teste.f')], 'Portão', 'Portão.') $$,
  $$ VALUES (TRUE, TRUE) $$,
  'os relatos de uma sugestão rejeitada podem entrar numa nova');

-- 6. Relatos que não servem
SELECT throws_ok(
  format('SELECT * FROM registrar_sugestao_agrupamento(%s, ARRAY[%L, %L], %L, %L)', current_setting('teste.vista'),
    current_setting('teste.f'), current_setting('teste.f'), 'T', 'M'),
  '22023', 'Agrupe pelo menos 2 relatos.', 'o mesmo relato repetido conta uma vez');
SELECT throws_ok(
  format('SELECT * FROM registrar_sugestao_agrupamento(%s, ARRAY[%L], %L, %L)', current_setting('teste.vista'),
    current_setting('teste.f'), 'T', 'M'),
  '22023', 'Agrupe pelo menos 2 relatos.', 'um relato só não agrupa');
SELECT throws_ok(
  format('SELECT * FROM registrar_sugestao_agrupamento(%s, NULL, %L, %L)', current_setting('teste.vista'), 'T', 'M'),
  '22023', 'Agrupe pelo menos 2 relatos.', 'sem relatos');
SELECT throws_ok(
  format('SELECT * FROM registrar_sugestao_agrupamento(%s, ARRAY[%L, %L], %L, %L)', current_setting('teste.vista'),
    current_setting('teste.f'), current_setting('teste.r'), 'T', 'M'),
  '22023', 'Os relatos precisam ser abertos, deste condomínio e fora de incidente.', 'um relato resolvido');
SELECT throws_ok(
  format('SELECT * FROM registrar_sugestao_agrupamento(%s, ARRAY[%L, %L], %L, %L)', current_setting('teste.vista'),
    current_setting('teste.f'), current_setting('teste.g'), 'T', 'M'),
  '22023', 'Os relatos precisam ser abertos, deste condomínio e fora de incidente.', 'um relato que já está num incidente');
SELECT throws_ok(
  format('SELECT * FROM registrar_sugestao_agrupamento(%s, ARRAY[%L, %L], %L, %L)', current_setting('teste.vista'),
    current_setting('teste.f'), current_setting('teste.x'), 'T', 'M'),
  '22023', 'Os relatos precisam ser abertos, deste condomínio e fora de incidente.', 'um relato do Aurora');
SELECT throws_ok(
  format('SELECT * FROM registrar_sugestao_agrupamento(%s, ARRAY[%L, %L], %L, %L)', current_setting('teste.vista'),
    current_setting('teste.f'), 'AC-99999999', 'T', 'M'),
  '22023', 'Os relatos precisam ser abertos, deste condomínio e fora de incidente.', 'um número que não existe');
SELECT throws_ok(
  format('SELECT * FROM registrar_sugestao_agrupamento(%s, ARRAY[%L, %L], %L, %L)', current_setting('teste.vista'),
    current_setting('teste.f'), 'lixo', 'T', 'M'),
  '22023', 'Os relatos precisam ser abertos, deste condomínio e fora de incidente.', 'um número fora do formato');

-- 7. Título e motivo
SELECT throws_ok(
  format('SELECT * FROM registrar_sugestao_agrupamento(%s, ARRAY[%L, %L], %L, %L)', current_setting('teste.vista'),
    current_setting('teste.f'), current_setting('teste.a'), '   ', 'M'),
  '22023', 'Informe o título.', 'título só com espaços');
SELECT throws_ok(
  format('SELECT * FROM registrar_sugestao_agrupamento(%s, ARRAY[%L, %L], %L, %L)', current_setting('teste.vista'),
    current_setting('teste.f'), current_setting('teste.a'), repeat('a', 81), 'M'),
  '22023', 'Use no máximo 80 caracteres no título.', 'título com 81 caracteres');
SELECT throws_ok(
  format('SELECT * FROM registrar_sugestao_agrupamento(%s, ARRAY[%L, %L], %L, NULL)', current_setting('teste.vista'),
    current_setting('teste.f'), current_setting('teste.a'), 'T'),
  '22023', 'Informe o motivo.', 'sem motivo');
SELECT throws_ok(
  format('SELECT * FROM registrar_sugestao_agrupamento(%s, ARRAY[%L, %L], %L, %L)', current_setting('teste.vista'),
    current_setting('teste.f'), current_setting('teste.a'), 'T', repeat('a', 501)),
  '22023', 'Use no máximo 500 caracteres no motivo.', 'motivo com 501 caracteres');

-- 8. Quem não registra
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000004703","role":"authenticated"}';
SELECT throws_ok(
  format('SELECT * FROM registrar_sugestao_agrupamento(%s, ARRAY[%L, %L], %L, %L)', current_setting('teste.vista'),
    current_setting('teste.f'), current_setting('teste.a'), '  ', 'M'),
  '42501', 'Só o síndico do condomínio acessa o agrupamento de relatos.', 'a moradora, antes de conferir o título');
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000004704","role":"authenticated"}';
SELECT throws_ok(
  format('SELECT * FROM registrar_sugestao_agrupamento(%s, ARRAY[%L, %L], %L, %L)', current_setting('teste.vista'),
    current_setting('teste.f'), current_setting('teste.a'), 'T', 'M'),
  '42501', 'Só o síndico do condomínio acessa o agrupamento de relatos.', 'o prestador');
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000004702","role":"authenticated"}';
SELECT throws_ok(
  format('SELECT * FROM registrar_sugestao_agrupamento(%s, ARRAY[%L, %L], %L, %L)', current_setting('teste.vista'),
    current_setting('teste.f'), current_setting('teste.a'), 'T', 'M'),
  '42501', 'Só o síndico do condomínio acessa o agrupamento de relatos.', 'a síndica bloqueada');
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000004705","role":"authenticated"}';
SELECT throws_ok(
  format('SELECT * FROM registrar_sugestao_agrupamento(%s, ARRAY[%L, %L], %L, %L)', current_setting('teste.vista'),
    current_setting('teste.f'), current_setting('teste.a'), 'T', 'M'),
  '42501', 'Só o síndico do condomínio acessa o agrupamento de relatos.', 'a síndica do Aurora, no Vista');
SELECT throws_ok(
  format('SELECT * FROM registrar_sugestao_agrupamento(%s, ARRAY[%L, %L], %L, %L)', current_setting('teste.aurora'),
    current_setting('teste.f'), current_setting('teste.a'), 'T', 'M'),
  '22023', 'Os relatos precisam ser abertos, deste condomínio e fora de incidente.',
  'a síndica do Aurora, com relatos do Vista');
SELECT throws_ok(
  $$ SELECT * FROM registrar_sugestao_agrupamento(999999, ARRAY['AC-0001', 'AC-0002'], 'T', 'M') $$,
  '42501', 'Só o síndico do condomínio acessa o agrupamento de relatos.', 'um condomínio que não existe');
RESET ROLE;

SELECT is(pg_temp.membros(current_setting('teste.s1')::int),
  ARRAY[current_setting('teste.a'), current_setting('teste.b'), current_setting('teste.c')],
  'as recusas não mudaram a sugestão');

SELECT * FROM finish();
ROLLBACK;
