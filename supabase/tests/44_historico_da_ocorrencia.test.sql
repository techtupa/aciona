-- ORB-133: historico_da_ocorrencia. Para o síndico do condomínio com a conta ativa, devolve o histórico em ordem
-- (o registro primeiro, com quem registrou e a data da ocorrência; depois os eventos, por data e id) e a conclusão.
-- Para os outros, nenhuma linha e nenhum erro, como registro_da_ocorrencia, que ela reaproveita.
BEGIN;
SELECT plan(20);

SELECT has_function('public', 'historico_da_ocorrencia', ARRAY['integer'], 'historico_da_ocorrencia existe');
SELECT is_definer('public', 'historico_da_ocorrencia', ARRAY['integer'], 'é SECURITY DEFINER');
SELECT volatility_is('public', 'historico_da_ocorrencia', ARRAY['integer'], 'stable', 'é STABLE: só lê');
SELECT is(
  (SELECT proconfig FROM pg_proc WHERE oid = 'public.historico_da_ocorrencia(int)'::regprocedure),
  ARRAY['search_path=""'],
  'o search_path é vazio'
);
SELECT is(has_function_privilege('authenticated', 'public.historico_da_ocorrencia(int)', 'EXECUTE'), TRUE,
  'quem está logado executa');
SELECT is(has_function_privilege('anon', 'public.historico_da_ocorrencia(int)', 'EXECUTE'), FALSE,
  'anon não executa (nem por PUBLIC)');
SELECT is(
  pg_get_function_result('public.historico_da_ocorrencia(int)'::regprocedure),
  'TABLE(historico jsonb, conclusao jsonb)',
  'devolve o histórico e a conclusão'
);

-- Vista: Sérgio (síndico), Sandra (síndica bloqueada), Otávio (síndico que sai do Auth), Marta (moradora que
-- registra), Ana (prestadora), Dora (prestadora sem perfil). Aurora: Tânia (síndica).
INSERT INTO auth.users (id, banned_until) VALUES
  ('00000000-0000-0000-0000-000000004401', NULL),                      -- Sérgio
  ('00000000-0000-0000-0000-000000004402', now() + interval '1 day'),  -- Sandra, bloqueada
  ('00000000-0000-0000-0000-000000004403', NULL),                      -- Otávio
  ('00000000-0000-0000-0000-000000004404', NULL),                      -- Marta
  ('00000000-0000-0000-0000-000000004405', NULL),                      -- Ana
  ('00000000-0000-0000-0000-000000004406', NULL),                      -- Dora
  ('00000000-0000-0000-0000-000000004407', NULL);                      -- Tânia
SELECT set_config('teste.vista', id::text, TRUE) FROM condominios WHERE nome = 'Vista';
SELECT set_config('teste.aurora', id::text, TRUE) FROM condominios WHERE nome = 'Aurora';
INSERT INTO perfis (id, nome_completo) VALUES
  ('00000000-0000-0000-0000-000000004401', 'Sérgio Síndico'),
  ('00000000-0000-0000-0000-000000004403', 'Otávio Síndico'),
  ('00000000-0000-0000-0000-000000004404', 'Marta Moradora'),
  ('00000000-0000-0000-0000-000000004405', 'Ana Prestadora');
INSERT INTO vinculos (usuario_id, condominio_id, papel) VALUES
  ('00000000-0000-0000-0000-000000004401', current_setting('teste.vista')::int, 'sindico'),
  ('00000000-0000-0000-0000-000000004402', current_setting('teste.vista')::int, 'sindico'),
  ('00000000-0000-0000-0000-000000004403', current_setting('teste.vista')::int, 'sindico'),
  ('00000000-0000-0000-0000-000000004404', current_setting('teste.vista')::int, 'morador'),
  ('00000000-0000-0000-0000-000000004405', current_setting('teste.vista')::int, 'prestador'),
  ('00000000-0000-0000-0000-000000004406', current_setting('teste.vista')::int, 'prestador'),
  ('00000000-0000-0000-0000-000000004407', current_setting('teste.aurora')::int, 'sindico');

-- completa: registro, dois encaminhamentos na mesma data (vale o id) e a conclusão
WITH nova AS (
  INSERT INTO ocorrencias (condominio_id, local, descricao, criado_por, criado_em, status)
  VALUES (current_setting('teste.vista')::int, 'Hall', 'Lâmpada apagada', '00000000-0000-0000-0000-000000004404',
          '2026-12-01 10:00-03', 'resolvida')
  RETURNING id)
SELECT set_config('teste.completa', id::text, TRUE) FROM nova;
INSERT INTO eventos_ocorrencia (ocorrencia_id, tipo, autor_id, responsavel_id, nota, criado_em) VALUES
  (current_setting('teste.completa')::int, 'conclusao', '00000000-0000-0000-0000-000000004405', NULL,
   'Lâmpada trocada.', '2026-12-01 15:00-03'),
  (current_setting('teste.completa')::int, 'encaminhamento', '00000000-0000-0000-0000-000000004403',
   '00000000-0000-0000-0000-000000004406', NULL, '2026-12-01 11:00-03'),
  (current_setting('teste.completa')::int, 'encaminhamento', '00000000-0000-0000-0000-000000004401',
   '00000000-0000-0000-0000-000000004405', NULL, '2026-12-01 11:00-03');
-- Otávio sai do Auth: o encaminhamento dele fica, sem autor
DELETE FROM auth.users WHERE id = '00000000-0000-0000-0000-000000004403';

-- antiga: resolvida sem eventos (como a AC-0004) e sem quem registrou
WITH nova AS (
  INSERT INTO ocorrencias (condominio_id, local, descricao, status)
  VALUES (current_setting('teste.vista')::int, 'Portão', 'Portão travado', 'resolvida')
  RETURNING id)
SELECT set_config('teste.antiga', id::text, TRUE) FROM nova;

SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000004401","role":"authenticated"}';
SELECT results_eq(
  $$ SELECT jsonb_path_query_array(historico, '$[*].tipo') FROM historico_da_ocorrencia(current_setting('teste.completa')::int) $$,
  $$ VALUES ('["registro", "encaminhamento", "encaminhamento", "conclusao"]'::jsonb) $$,
  'o registro primeiro, depois os eventos por data, mesmo gravados fora de ordem'
);
SELECT results_eq(
  $$ SELECT historico -> 0 -> 'autor', (historico -> 0 ->> 'criado_em')::timestamptz
     FROM historico_da_ocorrencia(current_setting('teste.completa')::int) $$,
  $$ VALUES ('{"usuario_id": "00000000-0000-0000-0000-000000004404", "nome_completo": "Marta Moradora"}'::jsonb,
             '2026-12-01 10:00-03'::timestamptz) $$,
  'o registro traz quem registrou e a data da ocorrência'
);
SELECT results_eq(
  $$ SELECT historico -> 1 -> 'autor', historico -> 1 -> 'responsavel', historico -> 1 ? 'nota'
     FROM historico_da_ocorrencia(current_setting('teste.completa')::int) $$,
  $$ VALUES ('null'::jsonb, '{"usuario_id": "00000000-0000-0000-0000-000000004406", "nome_completo": null}'::jsonb, FALSE) $$,
  'na mesma data, vale o id; o autor que saiu do Auth vem nulo, e o responsável sem perfil vem sem nome'
);
SELECT results_eq(
  $$ SELECT historico -> 2 -> 'autor' ->> 'nome_completo', historico -> 2 -> 'responsavel' ->> 'nome_completo',
            (historico -> 2 ->> 'criado_em')::timestamptz
     FROM historico_da_ocorrencia(current_setting('teste.completa')::int) $$,
  $$ VALUES ('Sérgio Síndico', 'Ana Prestadora', '2026-12-01 11:00-03'::timestamptz) $$,
  'o encaminhamento traz o autor, o responsável e a data'
);
SELECT results_eq(
  $$ SELECT historico -> 3 ->> 'nota', historico -> 3 -> 'autor' ->> 'nome_completo', historico -> 3 ? 'responsavel'
     FROM historico_da_ocorrencia(current_setting('teste.completa')::int) $$,
  $$ VALUES ('Lâmpada trocada.', 'Ana Prestadora', FALSE) $$,
  'a conclusão traz a nota e o autor, sem responsável'
);
SELECT results_eq(
  $$ SELECT conclusao FROM historico_da_ocorrencia(current_setting('teste.completa')::int) $$,
  $$ SELECT jsonb_build_object(
       'nota', 'Lâmpada trocada.',
       'autor', jsonb_build_object('usuario_id', '00000000-0000-0000-0000-000000004405', 'nome_completo', 'Ana Prestadora'),
       'criado_em', '2026-12-01 15:00-03'::timestamptz) $$,
  'a conclusão vem também à parte, sem o tipo'
);
SELECT results_eq(
  $$ SELECT (historico -> 3) - 'tipo' = conclusao FROM historico_da_ocorrencia(current_setting('teste.completa')::int) $$,
  $$ VALUES (TRUE) $$,
  'a conclusão à parte é a mesma do histórico'
);

-- a antiga: só o registro, sem quem registrou, e sem conclusão
SELECT results_eq(
  $$ SELECT historico, conclusao FROM historico_da_ocorrencia(current_setting('teste.antiga')::int) $$,
  $$ SELECT jsonb_build_array(jsonb_build_object('tipo', 'registro', 'autor', NULL, 'criado_em', o.criado_em)), NULL::jsonb
     FROM ocorrencias o WHERE o.id = current_setting('teste.antiga')::int $$,
  'a resolvida antiga volta só com o registro e conclusao nula'
);
SELECT is((SELECT count(*) FROM historico_da_ocorrencia(999999)), 0::bigint, 'id que não existe: nenhuma linha');

-- quem não é síndico do condomínio, ou está bloqueado: nenhuma linha, sem erro
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000004404","role":"authenticated"}';
SELECT is((SELECT count(*) FROM historico_da_ocorrencia(current_setting('teste.completa')::int)), 0::bigint,
  'a moradora que registrou não recebe o histórico');
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000004405","role":"authenticated"}';
SELECT is((SELECT count(*) FROM historico_da_ocorrencia(current_setting('teste.completa')::int)), 0::bigint,
  'a prestadora que concluiu não recebe o histórico');
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000004407","role":"authenticated"}';
SELECT is((SELECT count(*) FROM historico_da_ocorrencia(current_setting('teste.completa')::int)), 0::bigint,
  'a síndica de outro condomínio não recebe o histórico');
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000004402","role":"authenticated"}';
SELECT is((SELECT count(*) FROM historico_da_ocorrencia(current_setting('teste.completa')::int)), 0::bigint,
  'a síndica bloqueada não recebe o histórico');
RESET ROLE;

SELECT * FROM finish();
ROLLBACK;
