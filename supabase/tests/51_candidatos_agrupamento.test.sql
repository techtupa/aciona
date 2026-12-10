-- ORB-91 (PR 2): candidatos_agrupamento e o grupo rejeitado na registrar_sugestao_agrupamento. Os candidatos são
-- os relatos do condomínio abertos, das últimas 48 h e fora de incidente, no máximo 10, os mais recentes; só o
-- síndico do condomínio com a conta ativa os lê. A registrar não grava um grupo igual ao de uma sugestão rejeitada.
BEGIN;
SELECT plan(30);

SELECT has_function('public', 'candidatos_agrupamento', ARRAY['integer'], 'candidatos_agrupamento existe');
SELECT isnt_definer('public', 'candidatos_agrupamento', ARRAY['integer'],
  'não é SECURITY DEFINER: lê pela RLS do síndico');
SELECT is(
  (SELECT proconfig FROM pg_proc WHERE oid = 'public.candidatos_agrupamento(int)'::regprocedure),
  ARRAY['search_path=""'], 'o search_path é vazio');
SELECT is(has_function_privilege('anon', 'public.candidatos_agrupamento(int)', 'EXECUTE'), FALSE, 'anon não executa');
SELECT is(has_function_privilege('authenticated', 'public.candidatos_agrupamento(int)', 'EXECUTE'), TRUE,
  'authenticated executa');
SELECT is(
  pg_get_function_result('public.candidatos_agrupamento(int)'::regprocedure),
  'TABLE(numero text, local text, descricao text, categoria text, criado_em timestamp with time zone, em_sugestao_pendente boolean)',
  'devolve o relato, a categoria e se está numa sugestão pendente');

-- o seed traz uma sugestão pendente e relatos recentes (ORB-91): o teste parte sem sugestões e com a janela de 48 h
-- vazia, só dentro desta transação
DELETE FROM sugestao_agrupamento_ocorrencias;
DELETE FROM sugestoes_agrupamento;
UPDATE ocorrencias SET criado_em = criado_em - interval '60 days' WHERE criado_em > now() - interval '72 hours';

-- Vista: Sérgio (síndico), Sandra (síndica bloqueada), Marta (moradora), Paulo (prestador). Aurora: Tânia (síndica).
INSERT INTO auth.users (id, banned_until) VALUES
  ('00000000-0000-0000-0000-000000005101', NULL),
  ('00000000-0000-0000-0000-000000005102', now() + interval '1 day'),
  ('00000000-0000-0000-0000-000000005103', NULL),
  ('00000000-0000-0000-0000-000000005104', NULL),
  ('00000000-0000-0000-0000-000000005105', NULL);
SELECT set_config('teste.vista', id::text, TRUE) FROM condominios WHERE nome = 'Vista';
SELECT set_config('teste.aurora', id::text, TRUE) FROM condominios WHERE nome = 'Aurora';
INSERT INTO vinculos (usuario_id, condominio_id, papel) VALUES
  ('00000000-0000-0000-0000-000000005101', current_setting('teste.vista')::int, 'sindico'),
  ('00000000-0000-0000-0000-000000005102', current_setting('teste.vista')::int, 'sindico'),
  ('00000000-0000-0000-0000-000000005103', current_setting('teste.vista')::int, 'morador'),
  ('00000000-0000-0000-0000-000000005104', current_setting('teste.vista')::int, 'prestador'),
  ('00000000-0000-0000-0000-000000005105', current_setting('teste.aurora')::int, 'sindico');

-- Vista, dentro da janela: A (1 h), B (2 h, em andamento), C (3 h), L1 a L9 (de 20 h a 28 h) e D (47 h).
-- Fora dela ou fora da regra: E (49 h), R (1 h, resolvido), G (1 h, num incidente). Aurora: X (1 h).
WITH relatos (r, horas, condominio, status) AS (
  SELECT * FROM (VALUES
    ('A', 1, 'vista', 'registrada'), ('B', 2, 'vista', 'em_andamento'), ('C', 3, 'vista', 'registrada'),
    ('D', 47, 'vista', 'registrada'), ('E', 49, 'vista', 'registrada'), ('R', 1, 'vista', 'resolvida'),
    ('G', 1, 'vista', 'registrada'), ('X', 1, 'aurora', 'registrada')) AS v
  UNION ALL
  SELECT 'L' || n, 19 + n, 'vista', 'registrada' FROM generate_series(1, 9) AS n),
novas AS (
  INSERT INTO ocorrencias (condominio_id, local, descricao, status, criado_em)
  SELECT current_setting('teste.' || condominio)::int, 'Garagem ' || r, 'Relato ' || r, status,
         now() - make_interval(hours => horas)
  FROM relatos
  RETURNING id, descricao)
SELECT set_config('teste.' || lower(substr(descricao, 8)), formatar_numero(id), TRUE) FROM novas;

-- B com a categoria sugerida; C com a decidida, diferente da sugerida
UPDATE ocorrencias SET classificacao = 'sugerida', sugestao_categoria = 'barulho', sugestao_motivo = 'm', sugerida_em = now()
WHERE id = id_do_numero(current_setting('teste.b'));
UPDATE ocorrencias SET classificacao = 'corrigida', sugestao_categoria = 'barulho', sugestao_motivo = 'm',
       sugerida_em = now(), categoria = 'limpeza', classificada_em = now()
WHERE id = id_do_numero(current_setting('teste.c'));

-- G num incidente; A e B numa sugestão pendente
INSERT INTO sugestoes_agrupamento (condominio_id, estado, titulo, motivo, base_decidida, decidida_em)
VALUES (current_setting('teste.vista')::int, 'confirmada', 'T', 'M', 'b', now());
INSERT INTO incidentes (condominio_id, sugestao_id, titulo, motivo)
VALUES (current_setting('teste.vista')::int, currval(pg_get_serial_sequence('sugestoes_agrupamento', 'id')), 'T', 'M');
INSERT INTO incidente_ocorrencias (incidente_id, ocorrencia_id, condominio_id)
VALUES (currval(pg_get_serial_sequence('incidentes', 'id')), id_do_numero(current_setting('teste.g')),
        current_setting('teste.vista')::int);
INSERT INTO sugestoes_agrupamento (condominio_id, titulo, motivo) VALUES (current_setting('teste.vista')::int, 'P', 'M');
INSERT INTO sugestao_agrupamento_ocorrencias (sugestao_id, ocorrencia_id, condominio_id)
SELECT currval(pg_get_serial_sequence('sugestoes_agrupamento', 'id')), id_do_numero(n), current_setting('teste.vista')::int
FROM unnest(ARRAY[current_setting('teste.a'), current_setting('teste.b')]) AS n;

CREATE FUNCTION pg_temp.como(p_usuario TEXT) RETURNS VOID LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object('sub', p_usuario, 'role', 'authenticated')::text, TRUE)
$$;
CREATE FUNCTION pg_temp.t(p_letras TEXT[]) RETURNS TEXT[] LANGUAGE sql AS $$
  SELECT array_agg(current_setting('teste.' || l) ORDER BY n) FROM unnest(p_letras) WITH ORDINALITY AS u (l, n)
$$;

-- 1. Candidatos do síndico do Vista
SELECT pg_temp.como('00000000-0000-0000-0000-000000005101');
SET LOCAL ROLE authenticated;
SELECT is(
  (SELECT array_agg(numero) FROM candidatos_agrupamento(current_setting('teste.vista')::int)),
  pg_temp.t(ARRAY['l7', 'l6', 'l5', 'l4', 'l3', 'l2', 'l1', 'c', 'b', 'a']),
  'os 10 mais recentes, abertos, das últimas 48 h e fora de incidente, do mais antigo ao mais novo');
SELECT results_eq(
  $$ SELECT numero, local, descricao, categoria, em_sugestao_pendente FROM candidatos_agrupamento(current_setting('teste.vista')::int)
     WHERE numero = ANY (pg_temp.t(ARRAY['a', 'b', 'c'])) ORDER BY numero $$,
  $$ VALUES (current_setting('teste.a'), 'Garagem A', 'Relato A', NULL::text, TRUE),
            (current_setting('teste.b'), 'Garagem B', 'Relato B', 'Barulho e convivência', TRUE),
            (current_setting('teste.c'), 'Garagem C', 'Relato C', 'Limpeza e lixo', FALSE) $$,
  'traz o local, a descrição inteira, a categoria (a decidida ou, sem ela, a sugerida) e a sugestão pendente');
SELECT ok(
  (SELECT bool_and(criado_em > now() - interval '48 hours') FROM candidatos_agrupamento(current_setting('teste.vista')::int)),
  'todos com o criado_em dentro das 48 h');

-- sem os L, entra o D (47 h) e não entra o E (49 h)
RESET ROLE;
UPDATE ocorrencias SET criado_em = criado_em - interval '60 days' WHERE descricao LIKE 'Relato L%';
SET LOCAL ROLE authenticated;
SELECT is(
  (SELECT array_agg(numero) FROM candidatos_agrupamento(current_setting('teste.vista')::int)),
  pg_temp.t(ARRAY['d', 'c', 'b', 'a']),
  'a janela é de 48 h: o relato de 47 h entra, o de 49 h não');
SELECT ok(
  NOT EXISTS (SELECT 1 FROM candidatos_agrupamento(current_setting('teste.vista')::int)
              WHERE numero = ANY (pg_temp.t(ARRAY['e', 'r', 'g', 'x']))),
  'fora da janela, resolvido, num incidente e de outro condomínio não entram');

-- 2. Quem não lê os candidatos do Vista
SELECT pg_temp.como('00000000-0000-0000-0000-000000005102');
SELECT throws_ok($$ SELECT * FROM candidatos_agrupamento(current_setting('teste.vista')::int) $$, '42501',
  'Só o síndico do condomínio acessa o agrupamento de relatos.', 'a síndica bloqueada recebe 42501');
SELECT pg_temp.como('00000000-0000-0000-0000-000000005103');
SELECT throws_ok($$ SELECT * FROM candidatos_agrupamento(current_setting('teste.vista')::int) $$, '42501',
  'Só o síndico do condomínio acessa o agrupamento de relatos.', 'a moradora recebe 42501');
SELECT pg_temp.como('00000000-0000-0000-0000-000000005104');
SELECT throws_ok($$ SELECT * FROM candidatos_agrupamento(current_setting('teste.vista')::int) $$, '42501',
  'Só o síndico do condomínio acessa o agrupamento de relatos.', 'o prestador recebe 42501');
SELECT pg_temp.como('00000000-0000-0000-0000-000000005105');
SELECT throws_ok($$ SELECT * FROM candidatos_agrupamento(current_setting('teste.vista')::int) $$, '42501',
  'Só o síndico do condomínio acessa o agrupamento de relatos.', 'a síndica do Aurora recebe 42501 no Vista');
SELECT is(
  (SELECT array_agg(numero) FROM candidatos_agrupamento(current_setting('teste.aurora')::int)),
  pg_temp.t(ARRAY['x']), 'e lê só os candidatos do Aurora');
SELECT throws_ok($$ SELECT * FROM candidatos_agrupamento(999999999) $$, '42501',
  'Só o síndico do condomínio acessa o agrupamento de relatos.', 'condomínio que não existe recebe 42501');

-- 3. Grupo rejeitado: a registrar não grava de novo o mesmo conjunto
RESET ROLE;
UPDATE ocorrencias SET criado_em = now() - interval '1 hour' WHERE descricao LIKE 'Relato L%';
-- L1, L2 e L3 numa sugestão rejeitada; L4 e L5 noutra, que cresceu para L4, L5 e L6 antes da rejeição
INSERT INTO sugestoes_agrupamento (condominio_id, estado, titulo, motivo, base_decidida, decidida_em)
VALUES (current_setting('teste.vista')::int, 'rejeitada', 'R1', 'M', 'b', now());
INSERT INTO sugestao_agrupamento_ocorrencias (sugestao_id, ocorrencia_id, condominio_id, pendente)
SELECT currval(pg_get_serial_sequence('sugestoes_agrupamento', 'id')), id_do_numero(n), current_setting('teste.vista')::int, FALSE
FROM unnest(pg_temp.t(ARRAY['l1', 'l2', 'l3'])) AS n;
INSERT INTO sugestoes_agrupamento (condominio_id, estado, titulo, motivo, base_decidida, decidida_em)
VALUES (current_setting('teste.vista')::int, 'rejeitada', 'R2', 'M', 'b', now());
INSERT INTO sugestao_agrupamento_ocorrencias (sugestao_id, ocorrencia_id, condominio_id, pendente)
SELECT currval(pg_get_serial_sequence('sugestoes_agrupamento', 'id')), id_do_numero(n), current_setting('teste.vista')::int, FALSE
FROM unnest(pg_temp.t(ARRAY['l4', 'l5', 'l6'])) AS n;
SELECT set_config('teste.sugestoes', (SELECT count(*) FROM sugestoes_agrupamento)::text, TRUE);

CREATE FUNCTION pg_temp.registrar(p_letras TEXT[]) RETURNS TABLE (sugestao_id INT, alterado BOOLEAN) LANGUAGE sql AS $$
  SELECT * FROM registrar_sugestao_agrupamento(current_setting('teste.vista')::int, pg_temp.t(p_letras), 'Título', 'Motivo.')
$$;
CREATE FUNCTION pg_temp.membros(p_sugestao INT) RETURNS TEXT[] LANGUAGE sql AS $$
  SELECT COALESCE(array_agg(formatar_numero(ocorrencia_id) ORDER BY ocorrencia_id), '{}')
  FROM sugestao_agrupamento_ocorrencias WHERE sugestao_id = p_sugestao AND pendente
$$;

SELECT pg_temp.como('00000000-0000-0000-0000-000000005101');
SET LOCAL ROLE authenticated;
SELECT results_eq($$ SELECT * FROM pg_temp.registrar(ARRAY['l1', 'l2', 'l3']) $$, $$ VALUES (NULL::int, FALSE) $$,
  'o mesmo conjunto de uma rejeitada não grava (sugestão nula, alterado false)');
SELECT results_eq($$ SELECT * FROM pg_temp.registrar(ARRAY['l3', 'l1', 'l2', 'l1']) $$, $$ VALUES (NULL::int, FALSE) $$,
  'em outra ordem e com repetido, também não');
SELECT results_eq($$ SELECT * FROM pg_temp.registrar(ARRAY['l6', 'l4', 'l5']) $$, $$ VALUES (NULL::int, FALSE) $$,
  'vale o conjunto final da rejeitada, que tinha crescido antes da rejeição');
RESET ROLE;
SELECT is((SELECT count(*) FROM sugestoes_agrupamento)::text, current_setting('teste.sugestoes'),
  'nenhuma sugestão nasceu');
SET LOCAL ROLE authenticated;

SELECT set_config('teste.s_sub', sugestao_id::text, TRUE) FROM pg_temp.registrar(ARRAY['l1', 'l2']);
SELECT isnt(current_setting('teste.s_sub'), '', 'uma parte do grupo rejeitado (2 dos 3) continua podendo ser sugerida');
RESET ROLE;
SELECT is(pg_temp.membros(current_setting('teste.s_sub')::int), pg_temp.t(ARRAY['l1', 'l2']), 'com os 2 relatos');
DELETE FROM sugestao_agrupamento_ocorrencias WHERE sugestao_id = current_setting('teste.s_sub')::int;
DELETE FROM sugestoes_agrupamento WHERE id = current_setting('teste.s_sub')::int;
SET LOCAL ROLE authenticated;

SELECT set_config('teste.s_mais', sugestao_id::text, TRUE) FROM pg_temp.registrar(ARRAY['l1', 'l2', 'l3', 'l7']);
RESET ROLE;
SELECT is(pg_temp.membros(current_setting('teste.s_mais')::int), pg_temp.t(ARRAY['l1', 'l2', 'l3', 'l7']),
  'com um relato a mais, a sugestão nasce');
DELETE FROM sugestao_agrupamento_ocorrencias WHERE sugestao_id = current_setting('teste.s_mais')::int;
DELETE FROM sugestoes_agrupamento WHERE id = current_setting('teste.s_mais')::int;

-- a pendente {L1, L2} não cresce para {L1, L2, L3}, que foi rejeitado
INSERT INTO sugestoes_agrupamento (condominio_id, titulo, motivo) VALUES (current_setting('teste.vista')::int, 'P2', 'M');
SELECT set_config('teste.p2', currval(pg_get_serial_sequence('sugestoes_agrupamento', 'id'))::text, TRUE);
INSERT INTO sugestao_agrupamento_ocorrencias (sugestao_id, ocorrencia_id, condominio_id)
SELECT current_setting('teste.p2')::int, id_do_numero(n), current_setting('teste.vista')::int
FROM unnest(pg_temp.t(ARRAY['l1', 'l2'])) AS n;
SET LOCAL ROLE authenticated;
SELECT results_eq($$ SELECT * FROM pg_temp.registrar(ARRAY['l2', 'l3']) $$, $$ VALUES (NULL::int, FALSE) $$,
  'a pendente que, ao crescer, ficaria igual a uma rejeitada não cresce');
RESET ROLE;
SELECT results_eq(
  $$ SELECT titulo, pg_temp.membros(id) FROM sugestoes_agrupamento WHERE id = current_setting('teste.p2')::int $$,
  $$ VALUES ('P2', pg_temp.t(ARRAY['l1', 'l2'])) $$, 'e fica como estava, com o título de antes');
SET LOCAL ROLE authenticated;
SELECT results_eq($$ SELECT * FROM pg_temp.registrar(ARRAY['l2', 'l3', 'l7']) $$,
  $$ VALUES (current_setting('teste.p2')::int, TRUE) $$, 'com um relato a mais, ela cresce');
RESET ROLE;
SELECT is(pg_temp.membros(current_setting('teste.p2')::int), pg_temp.t(ARRAY['l1', 'l2', 'l3', 'l7']),
  'para L1, L2, L3 e L7');

-- uma sugestão confirmada não bloqueia nada: os relatos dela estão num incidente e já não são válidos
SELECT is(
  (SELECT count(*) FROM sugestoes_agrupamento WHERE estado = 'rejeitada')::int, 2, 'as rejeitadas continuam lá');
SELECT is(
  (SELECT count(*) FROM sugestoes_agrupamento WHERE estado = 'pendente')::int, 2, 'e as pendentes são a de A e B e a P2');

SELECT * FROM finish();
ROLLBACK;
