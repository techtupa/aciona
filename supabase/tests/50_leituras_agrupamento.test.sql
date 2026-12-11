-- ORB-91: as leituras do agrupamento, só para o síndico do condomínio com a conta ativa (42501 para os outros).
-- sugestoes_pendentes: as pendentes, das mais recentes às mais antigas, no máximo 20, com a base atual.
-- incidentes_ativos: os incidentes, dos mais recentes aos mais antigos, no máximo 20, com quem confirmou.
BEGIN;
SELECT plan(29);

SELECT has_function('public', 'sugestoes_pendentes', ARRAY['integer'], 'sugestoes_pendentes existe');
SELECT isnt_definer('public', 'sugestoes_pendentes', ARRAY['integer'], 'sugestoes_pendentes lê pela RLS de quem chama');
SELECT volatility_is('public', 'sugestoes_pendentes', ARRAY['integer'], 'stable', 'sugestoes_pendentes é STABLE');
SELECT is(
  (SELECT proconfig FROM pg_proc WHERE oid = 'public.sugestoes_pendentes(int)'::regprocedure),
  ARRAY['search_path=""'], 'sugestoes_pendentes tem o search_path vazio');
SELECT is(has_function_privilege('anon', 'public.sugestoes_pendentes(int)', 'EXECUTE'), FALSE,
  'anon não executa sugestoes_pendentes');
SELECT is(
  pg_get_function_result('public.sugestoes_pendentes(int)'::regprocedure),
  'TABLE(id integer, titulo text, motivo text, base text, criado_em timestamp with time zone, relatos jsonb)',
  'sugestoes_pendentes devolve o formato do contrato');
SELECT has_function('public', 'incidentes_ativos', ARRAY['integer'], 'incidentes_ativos existe');
SELECT is_definer('public', 'incidentes_ativos', ARRAY['integer'], 'incidentes_ativos é SECURITY DEFINER: lê o nome de quem confirmou');
SELECT volatility_is('public', 'incidentes_ativos', ARRAY['integer'], 'stable', 'incidentes_ativos é STABLE');
SELECT is(
  (SELECT proconfig FROM pg_proc WHERE oid = 'public.incidentes_ativos(int)'::regprocedure),
  ARRAY['search_path=""'], 'incidentes_ativos tem o search_path vazio');
SELECT is(has_function_privilege('anon', 'public.incidentes_ativos(int)', 'EXECUTE'), FALSE,
  'anon não executa incidentes_ativos');
SELECT is(
  pg_get_function_result('public.incidentes_ativos(int)'::regprocedure),
  'TABLE(id integer, titulo text, motivo text, criado_em timestamp with time zone, confirmado_por jsonb, relatos jsonb)',
  'incidentes_ativos devolve o formato do contrato');

-- o seed traz uma sugestão pendente (ORB-91): o teste parte sem nenhuma, só dentro desta transação
DELETE FROM sugestao_agrupamento_ocorrencias;
DELETE FROM sugestoes_agrupamento;

-- Vista: Sérgio (síndico), Sandra (síndica bloqueada), Marta (moradora), Paulo (prestador), Otávio (síndico sem
-- perfil), Ivo (síndico que sai do Auth). Aurora: Tânia (síndica).
INSERT INTO auth.users (id, banned_until) VALUES
  ('00000000-0000-0000-0000-000000005001', NULL),
  ('00000000-0000-0000-0000-000000005002', now() + interval '1 day'),
  ('00000000-0000-0000-0000-000000005003', NULL),
  ('00000000-0000-0000-0000-000000005004', NULL),
  ('00000000-0000-0000-0000-000000005005', NULL),
  ('00000000-0000-0000-0000-000000005006', NULL),
  ('00000000-0000-0000-0000-000000005007', NULL);
SELECT set_config('teste.vista', id::text, TRUE) FROM condominios WHERE nome = 'Vista';
SELECT set_config('teste.aurora', id::text, TRUE) FROM condominios WHERE nome = 'Aurora';
INSERT INTO perfis (id, nome_completo, telefone) VALUES
  ('00000000-0000-0000-0000-000000005001', 'Sérgio Síndico', '11 90000-0000'),
  ('00000000-0000-0000-0000-000000005006', 'Ivo Síndico', NULL);
INSERT INTO vinculos (usuario_id, condominio_id, papel) VALUES
  ('00000000-0000-0000-0000-000000005001', current_setting('teste.vista')::int, 'sindico'),
  ('00000000-0000-0000-0000-000000005002', current_setting('teste.vista')::int, 'sindico'),
  ('00000000-0000-0000-0000-000000005003', current_setting('teste.vista')::int, 'morador'),
  ('00000000-0000-0000-0000-000000005004', current_setting('teste.vista')::int, 'prestador'),
  ('00000000-0000-0000-0000-000000005007', current_setting('teste.aurora')::int, 'sindico');

-- 25 sugestões pendentes de 2 relatos no Vista (a 1ª a mais antiga), 3 confirmadas com incidente,
-- 1 rejeitada, e uma pendente no Aurora
CREATE FUNCTION pg_temp.sugestao(p_condominio INT, p_titulo TEXT, p_criado_em TIMESTAMPTZ, p_estado TEXT DEFAULT 'pendente')
RETURNS INT LANGUAGE plpgsql AS $$
DECLARE v_id INT;
BEGIN
  INSERT INTO sugestoes_agrupamento (condominio_id, titulo, motivo, estado, base_decidida, decidida_em, criado_em)
  VALUES (p_condominio, p_titulo, 'Motivo de ' || p_titulo, p_estado,
          CASE WHEN p_estado <> 'pendente' THEN 'b' END, CASE WHEN p_estado <> 'pendente' THEN now() END, p_criado_em)
  RETURNING id INTO v_id;
  WITH novas AS (
    INSERT INTO ocorrencias (condominio_id, local, descricao, criado_em)
    VALUES (p_condominio, 'Local ' || p_titulo, 'Relato 2 de ' || p_titulo, p_criado_em - interval '1 minute'),
           (p_condominio, 'Local ' || p_titulo, 'Relato 1 de ' || p_titulo || repeat('.', 200), p_criado_em - interval '2 minutes')
    RETURNING id)
  INSERT INTO sugestao_agrupamento_ocorrencias (sugestao_id, ocorrencia_id, condominio_id, pendente)
  SELECT v_id, id, p_condominio, p_estado = 'pendente' FROM novas;
  RETURN v_id;
END $$;
SELECT pg_temp.sugestao(current_setting('teste.vista')::int, 'S' || n, '2026-12-01'::timestamptz + n * interval '1 hour')
FROM generate_series(1, 25) n;
SELECT set_config('teste.rejeitada', pg_temp.sugestao(current_setting('teste.vista')::int, 'R',
  '2026-12-08', 'rejeitada')::text, TRUE);
SELECT pg_temp.sugestao(current_setting('teste.aurora')::int, 'Aurora', '2026-12-08');

CREATE FUNCTION pg_temp.incidente(p_titulo TEXT, p_por UUID, p_criado_em TIMESTAMPTZ) RETURNS INT LANGUAGE plpgsql AS $$
DECLARE v_sug INT; v_id INT;
BEGIN
  v_sug := pg_temp.sugestao(current_setting('teste.vista')::int, p_titulo, p_criado_em, 'confirmada');
  INSERT INTO incidentes (condominio_id, sugestao_id, titulo, motivo, confirmado_por, criado_em)
  VALUES (current_setting('teste.vista')::int, v_sug, p_titulo, 'Motivo de ' || p_titulo, p_por, p_criado_em)
  RETURNING id INTO v_id;
  INSERT INTO incidente_ocorrencias (incidente_id, ocorrencia_id, condominio_id)
  SELECT v_id, ocorrencia_id, condominio_id FROM sugestao_agrupamento_ocorrencias WHERE sugestao_id = v_sug;
  RETURN v_id;
END $$;
SELECT set_config('teste.i1', pg_temp.incidente('I1', '00000000-0000-0000-0000-000000005001', '2026-12-05')::text, TRUE);
SELECT set_config('teste.i2', pg_temp.incidente('I2', '00000000-0000-0000-0000-000000005005', '2026-12-06')::text, TRUE);
SELECT set_config('teste.i3', pg_temp.incidente('I3', '00000000-0000-0000-0000-000000005006', '2026-12-07')::text, TRUE);
DELETE FROM auth.users WHERE id = '00000000-0000-0000-0000-000000005006';

SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000005001","role":"authenticated"}';

-- 1. Sugestões pendentes
SELECT is(
  (SELECT array_agg(titulo) FROM sugestoes_pendentes(current_setting('teste.vista')::int)),
  (SELECT array_agg('S' || n ORDER BY n DESC) FROM generate_series(6, 25) n),
  'as 20 pendentes mais recentes do Vista, da mais nova à mais antiga, sem a rejeitada nem as confirmadas');
SELECT results_eq(
  $$ SELECT motivo, base = base_da_sugestao(id), criado_em FROM sugestoes_pendentes(current_setting('teste.vista')::int) LIMIT 1 $$,
  $$ VALUES ('Os 2 relatos indicam Local S25 como local.', TRUE, '2026-12-01'::timestamptz + 25 * interval '1 hour') $$,
  'cada uma com o motivo, a base atual e a data');
SELECT results_eq(
  $$ SELECT relatos FROM sugestoes_pendentes(current_setting('teste.vista')::int) LIMIT 1 $$,
  $$ SELECT jsonb_agg(jsonb_build_object('numero', formatar_numero(o.id), 'local', o.local, 'resumo', left(o.descricao, 120),
                                         'status', o.status, 'criado_em', o.criado_em) ORDER BY o.criado_em)
     FROM ocorrencias o WHERE o.local = 'Local S25' $$,
  'e os relatos (número, local, resumo, status e data), do mais antigo ao mais novo');

-- 2. Incidentes ativos
SELECT results_eq(
  $$ SELECT id, titulo, motivo, criado_em, confirmado_por FROM incidentes_ativos(current_setting('teste.vista')::int) $$,
  $$ VALUES
       (current_setting('teste.i3')::int, 'I3', 'Motivo de I3', '2026-12-07'::timestamptz, NULL::jsonb),
       (current_setting('teste.i2')::int, 'I2', 'Motivo de I2', '2026-12-06'::timestamptz,
        '{"usuario_id": "00000000-0000-0000-0000-000000005005", "nome_completo": null}'::jsonb),
       (current_setting('teste.i1')::int, 'I1', 'Motivo de I1', '2026-12-05'::timestamptz,
        '{"usuario_id": "00000000-0000-0000-0000-000000005001", "nome_completo": "Sérgio Síndico"}'::jsonb) $$,
  'os incidentes, do mais novo ao mais antigo; quem confirmou sem perfil vem sem nome, e quem saiu do Auth vem nulo');
SELECT results_eq(
  $$ SELECT relatos FROM incidentes_ativos(current_setting('teste.vista')::int) WHERE id = current_setting('teste.i1')::int $$,
  $$ SELECT jsonb_agg(jsonb_build_object('numero', formatar_numero(o.id), 'local', o.local, 'resumo', left(o.descricao, 120),
                                         'status', o.status, 'criado_em', o.criado_em) ORDER BY o.criado_em)
     FROM ocorrencias o WHERE o.local = 'Local I1' $$,
  'com os relatos no mesmo formato');
SELECT is(
  (SELECT count(*) FROM incidentes_ativos(current_setting('teste.vista')::int) i
   WHERE i.confirmado_por::text LIKE '%telefone%'), 0::bigint, 'sem telefone de quem confirmou');

-- 3. No máximo 20 incidentes
RESET ROLE;
SELECT pg_temp.incidente('J' || n, NULL, '2026-11-01'::timestamptz + n * interval '1 hour') FROM generate_series(1, 20) n;
SET LOCAL ROLE authenticated;
SELECT results_eq(
  $$ SELECT count(*), min(titulo) FILTER (WHERE titulo LIKE 'J%') FROM incidentes_ativos(current_setting('teste.vista')::int) $$,
  $$ VALUES (20::bigint, 'J10') $$, 'no máximo 20 incidentes, os mais recentes');

-- 4. Quem não lê
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000005003","role":"authenticated"}';
SELECT throws_ok(format('SELECT * FROM sugestoes_pendentes(%s)', current_setting('teste.vista')),
  '42501', 'Só o síndico do condomínio acessa o agrupamento de relatos.', 'a moradora não lê as sugestões');
SELECT throws_ok(format('SELECT * FROM incidentes_ativos(%s)', current_setting('teste.vista')),
  '42501', 'Só o síndico do condomínio acessa o agrupamento de relatos.', 'nem os incidentes');
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000005004","role":"authenticated"}';
SELECT throws_ok(format('SELECT * FROM sugestoes_pendentes(%s)', current_setting('teste.vista')),
  '42501', 'Só o síndico do condomínio acessa o agrupamento de relatos.', 'o prestador não lê as sugestões');
SELECT throws_ok(format('SELECT * FROM incidentes_ativos(%s)', current_setting('teste.vista')),
  '42501', 'Só o síndico do condomínio acessa o agrupamento de relatos.', 'nem os incidentes');
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000005002","role":"authenticated"}';
SELECT throws_ok(format('SELECT * FROM sugestoes_pendentes(%s)', current_setting('teste.vista')),
  '42501', 'Só o síndico do condomínio acessa o agrupamento de relatos.', 'a síndica bloqueada não lê as sugestões');
SELECT throws_ok(format('SELECT * FROM incidentes_ativos(%s)', current_setting('teste.vista')),
  '42501', 'Só o síndico do condomínio acessa o agrupamento de relatos.', 'nem os incidentes');
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000005007","role":"authenticated"}';
SELECT throws_ok(format('SELECT * FROM sugestoes_pendentes(%s)', current_setting('teste.vista')),
  '42501', 'Só o síndico do condomínio acessa o agrupamento de relatos.', 'a síndica do Aurora não lê as do Vista');
SELECT throws_ok(format('SELECT * FROM incidentes_ativos(%s)', current_setting('teste.vista')),
  '42501', 'Só o síndico do condomínio acessa o agrupamento de relatos.', 'nem os incidentes do Vista');
SELECT results_eq(
  format('SELECT titulo FROM sugestoes_pendentes(%s)', current_setting('teste.aurora')),
  $$ VALUES ('Aurora') $$, 'e lê só a sugestão do Aurora');
SELECT throws_ok('SELECT * FROM sugestoes_pendentes(999999)',
  '42501', 'Só o síndico do condomínio acessa o agrupamento de relatos.', 'um condomínio que não existe');
RESET ROLE;

SELECT * FROM finish();
ROLLBACK;
