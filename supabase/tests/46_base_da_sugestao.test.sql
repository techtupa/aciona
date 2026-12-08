-- ORB-91: base_da_sugestao, calculada na hora com o id, o status, o incidente e o base_do_relato de cada relato.
-- Muda quando um relato é resolvido, agrupado, editado ou complementado, ou quando a sugestão ganha um relato;
-- não muda com o que acontece fora dela nem com a ordem em que os relatos entraram.
BEGIN;
SELECT plan(14);

SELECT has_function('public', 'base_da_sugestao', ARRAY['integer'], 'base_da_sugestao existe');
SELECT isnt_definer('public', 'base_da_sugestao', ARRAY['integer'], 'não é SECURITY DEFINER: lê pela RLS de quem chama');
SELECT volatility_is('public', 'base_da_sugestao', ARRAY['integer'], 'stable', 'é STABLE');
SELECT is(
  (SELECT proconfig FROM pg_proc WHERE oid = 'public.base_da_sugestao(int)'::regprocedure),
  ARRAY['search_path=""'], 'o search_path é vazio');
SELECT is(has_function_privilege('anon', 'public.base_da_sugestao(int)', 'EXECUTE'), FALSE, 'anon não executa');

SELECT set_config('teste.vista', id::text, TRUE) FROM condominios WHERE nome = 'Vista';
WITH novas AS (
  INSERT INTO ocorrencias (condominio_id, local, descricao)
  SELECT current_setting('teste.vista')::int, 'Garagem', d FROM unnest(ARRAY['Água 1', 'Água 2', 'Água 3', 'Outro']) d
  RETURNING id)
SELECT set_config('teste.ids', array_agg(id ORDER BY id)::text, TRUE) FROM novas;
SELECT set_config('teste.a', (current_setting('teste.ids')::int[])[1]::text, TRUE),
       set_config('teste.b', (current_setting('teste.ids')::int[])[2]::text, TRUE),
       set_config('teste.c', (current_setting('teste.ids')::int[])[3]::text, TRUE),
       set_config('teste.fora', (current_setting('teste.ids')::int[])[4]::text, TRUE);

-- duas sugestões com A e B, os relatos gravados em ordens diferentes
INSERT INTO sugestoes_agrupamento (condominio_id, titulo, motivo) VALUES (current_setting('teste.vista')::int, 'T', 'M');
SELECT set_config('teste.s1', currval(pg_get_serial_sequence('sugestoes_agrupamento', 'id'))::text, TRUE);
INSERT INTO sugestoes_agrupamento (condominio_id, titulo, motivo) VALUES (current_setting('teste.vista')::int, 'T', 'M');
SELECT set_config('teste.s2', currval(pg_get_serial_sequence('sugestoes_agrupamento', 'id'))::text, TRUE);
INSERT INTO sugestao_agrupamento_ocorrencias (sugestao_id, ocorrencia_id, condominio_id) VALUES
  (current_setting('teste.s1')::int, current_setting('teste.a')::int, current_setting('teste.vista')::int),
  (current_setting('teste.s1')::int, current_setting('teste.b')::int, current_setting('teste.vista')::int);
INSERT INTO sugestao_agrupamento_ocorrencias (sugestao_id, ocorrencia_id, condominio_id, pendente) VALUES
  (current_setting('teste.s2')::int, current_setting('teste.b')::int, current_setting('teste.vista')::int, FALSE),
  (current_setting('teste.s2')::int, current_setting('teste.a')::int, current_setting('teste.vista')::int, FALSE);

SELECT set_config('teste.base', base_da_sugestao(current_setting('teste.s1')::int), TRUE);
SELECT ok(current_setting('teste.base') ~ '^[0-9a-f]{32}$', 'a base é um md5');
SELECT is(base_da_sugestao(current_setting('teste.s2')::int), current_setting('teste.base'),
  'os mesmos relatos dão a mesma base, em qualquer ordem de gravação');
SELECT is(base_da_sugestao(current_setting('teste.s1')::int), current_setting('teste.base'),
  'sem mudança, a base se repete');

UPDATE ocorrencias SET descricao = 'Outro texto' WHERE id = current_setting('teste.fora')::int;
SELECT is(base_da_sugestao(current_setting('teste.s1')::int), current_setting('teste.base'),
  'um relato de fora da sugestão não muda a base');

-- cada mudança num relato da sugestão muda a base
UPDATE ocorrencias SET status = 'em_andamento' WHERE id = current_setting('teste.a')::int;
SELECT isnt(base_da_sugestao(current_setting('teste.s1')::int), current_setting('teste.base'), 'o status muda a base');
SELECT set_config('teste.base', base_da_sugestao(current_setting('teste.s1')::int), TRUE);

UPDATE ocorrencias SET descricao = 'Água 2, editada' WHERE id = current_setting('teste.b')::int;
SELECT isnt(base_da_sugestao(current_setting('teste.s1')::int), current_setting('teste.base'), 'a edição muda a base');
SELECT set_config('teste.base', base_da_sugestao(current_setting('teste.s1')::int), TRUE);

INSERT INTO complementos_ocorrencia (ocorrencia_id, ordem, pergunta, resposta)
VALUES (current_setting('teste.b')::int, 1, 'Desde quando?', 'Desde ontem.');
SELECT isnt(base_da_sugestao(current_setting('teste.s1')::int), current_setting('teste.base'), 'o complemento muda a base');
SELECT set_config('teste.base', base_da_sugestao(current_setting('teste.s1')::int), TRUE);

INSERT INTO sugestao_agrupamento_ocorrencias (sugestao_id, ocorrencia_id, condominio_id)
VALUES (current_setting('teste.s1')::int, current_setting('teste.c')::int, current_setting('teste.vista')::int);
SELECT isnt(base_da_sugestao(current_setting('teste.s1')::int), current_setting('teste.base'),
  'um relato novo na sugestão muda a base');
SELECT set_config('teste.base', base_da_sugestao(current_setting('teste.s1')::int), TRUE);

INSERT INTO incidentes (condominio_id, sugestao_id, titulo, motivo)
VALUES (current_setting('teste.vista')::int, current_setting('teste.s2')::int, 'T', 'M');
INSERT INTO incidente_ocorrencias (incidente_id, ocorrencia_id, condominio_id)
VALUES (currval(pg_get_serial_sequence('incidentes', 'id')), current_setting('teste.c')::int, current_setting('teste.vista')::int);
SELECT isnt(base_da_sugestao(current_setting('teste.s1')::int), current_setting('teste.base'),
  'o relato agrupado num incidente muda a base');

SELECT * FROM finish();
ROLLBACK;
