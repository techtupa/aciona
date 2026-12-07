-- ORB-116: encaminhamento_da_ocorrencia e a coluna responsavel da fila. O responsável é o do último
-- encaminhamento. Só o síndico do condomínio, com a conta ativa, recebe algo; para os outros vem nulo, sem erro,
-- porque a fila chama a função linha a linha.
BEGIN;
SELECT plan(20);

SELECT has_function('public', 'encaminhamento_da_ocorrencia', ARRAY['integer'], 'encaminhamento_da_ocorrencia existe');
SELECT is_definer('public', 'encaminhamento_da_ocorrencia', ARRAY['integer'], 'é SECURITY DEFINER');
SELECT volatility_is('public', 'encaminhamento_da_ocorrencia', ARRAY['integer'], 'stable', 'é STABLE');
SELECT is(
  (SELECT proconfig FROM pg_proc WHERE oid = 'public.encaminhamento_da_ocorrencia(integer)'::regprocedure),
  ARRAY['search_path=""'],
  'o search_path é vazio'
);
SELECT is(has_function_privilege('authenticated', 'public.encaminhamento_da_ocorrencia(integer)', 'EXECUTE'), TRUE,
  'quem está logado executa');
SELECT is(has_function_privilege('anon', 'public.encaminhamento_da_ocorrencia(integer)', 'EXECUTE'), FALSE,
  'anon não executa (nem por PUBLIC)');
SELECT is(
  pg_get_function_result('public.encaminhamento_da_ocorrencia(integer)'::regprocedure),
  'TABLE(responsavel jsonb, encaminhamento jsonb)',
  'devolve só o responsável e o encaminhamento'
);

-- Vista: Sérgio (síndico), Marta (moradora, autora), Ana (prestadora, com telefone) e Paulo (prestador).
-- Aurora: Tânia (síndica). Sofia, síndica do Vista, não tem perfil.
INSERT INTO auth.users (id) VALUES
  ('00000000-0000-0000-0000-000000003701'),  -- Sérgio
  ('00000000-0000-0000-0000-000000003702'),  -- Marta
  ('00000000-0000-0000-0000-000000003703'),  -- Ana
  ('00000000-0000-0000-0000-000000003704'),  -- Paulo
  ('00000000-0000-0000-0000-000000003705'),  -- Tânia
  ('00000000-0000-0000-0000-000000003706');  -- Sofia
SELECT set_config('teste.vista', id::text, TRUE) FROM condominios WHERE nome = 'Vista';
SELECT set_config('teste.aurora', id::text, TRUE) FROM condominios WHERE nome = 'Aurora';
INSERT INTO perfis (id, nome_completo, telefone) VALUES
  ('00000000-0000-0000-0000-000000003701', 'Sérgio Síndico', NULL),
  ('00000000-0000-0000-0000-000000003702', 'Marta Moradora', NULL),
  ('00000000-0000-0000-0000-000000003703', 'Ana Prestadora', '11 90000-3703');
INSERT INTO vinculos (usuario_id, condominio_id, papel) VALUES
  ('00000000-0000-0000-0000-000000003701', current_setting('teste.vista')::int, 'sindico'),
  ('00000000-0000-0000-0000-000000003702', current_setting('teste.vista')::int, 'morador'),
  ('00000000-0000-0000-0000-000000003703', current_setting('teste.vista')::int, 'prestador'),
  ('00000000-0000-0000-0000-000000003704', current_setting('teste.vista')::int, 'prestador'),
  ('00000000-0000-0000-0000-000000003705', current_setting('teste.aurora')::int, 'sindico'),
  ('00000000-0000-0000-0000-000000003706', current_setting('teste.vista')::int, 'sindico');

SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000003702","role":"authenticated"}';
SELECT set_config('teste.numero', numero, TRUE) FROM registrar_ocorrencia(current_setting('teste.vista')::int, 'Hall', 'Relato A');
SELECT set_config('teste.livre', numero, TRUE) FROM registrar_ocorrencia(current_setting('teste.vista')::int, 'Hall', 'Relato B');
RESET ROLE;
SELECT set_config('teste.id', id::text, TRUE) FROM ocorrencias WHERE formatar_numero(id) = current_setting('teste.numero');

-- dois encaminhamentos no histórico (a troca ainda não existe, mas o atual é sempre o último)
INSERT INTO eventos_ocorrencia (ocorrencia_id, tipo, autor_id, responsavel_id, criado_em) VALUES
  (current_setting('teste.id')::int, 'encaminhamento', '00000000-0000-0000-0000-000000003706',
   '00000000-0000-0000-0000-000000003704', '2026-12-01 10:00:00+00'),
  (current_setting('teste.id')::int, 'encaminhamento', '00000000-0000-0000-0000-000000003701',
   '00000000-0000-0000-0000-000000003703', '2026-12-02 10:00:00+00');

SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000003701","role":"authenticated"}';
SELECT results_eq(
  $$ SELECT responsavel, encaminhamento - 'criado_em', (encaminhamento ->> 'criado_em')::timestamptz
     FROM encaminhamento_da_ocorrencia(current_setting('teste.id')::int) $$,
  $$ VALUES (
       '{"usuario_id":"00000000-0000-0000-0000-000000003703","nome_completo":"Ana Prestadora"}'::jsonb,
       '{"autor":{"usuario_id":"00000000-0000-0000-0000-000000003701","nome_completo":"Sérgio Síndico"}}'::jsonb,
       '2026-12-02 10:00:00+00'::timestamptz) $$,
  'o síndico recebe o último responsável, o autor e a data, sem telefone'
);
SELECT is(
  (SELECT responsavel FROM fila_ocorrencias WHERE numero = current_setting('teste.numero')),
  '{"usuario_id":"00000000-0000-0000-0000-000000003703","nome_completo":"Ana Prestadora"}'::jsonb,
  'a fila do síndico traz o mesmo responsável'
);
SELECT results_eq(
  $$ SELECT numero, responsavel FROM fila_ocorrencias WHERE numero = current_setting('teste.livre') $$,
  $$ VALUES (current_setting('teste.livre'), NULL::jsonb) $$,
  'sem encaminhamento, a ocorrência continua na fila, com o responsável nulo'
);

-- quem não é síndico do condomínio não recebe
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000003702","role":"authenticated"}';
SELECT results_eq(
  $$ SELECT numero, responsavel FROM fila_ocorrencias WHERE numero = current_setting('teste.numero') $$,
  $$ VALUES (current_setting('teste.numero'), NULL::jsonb) $$,
  'a moradora que registrou vê a ocorrência encaminhada na fila, mas não o responsável'
);
SELECT is_empty(
  $$ SELECT * FROM encaminhamento_da_ocorrencia(current_setting('teste.id')::int) $$,
  'chamando direto, a moradora não recebe nada'
);
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000003703","role":"authenticated"}';
SELECT is_empty(
  $$ SELECT * FROM encaminhamento_da_ocorrencia(current_setting('teste.id')::int) $$,
  'nem a própria responsável, que é prestadora'
);
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000003705","role":"authenticated"}';
SELECT is_empty(
  $$ SELECT * FROM encaminhamento_da_ocorrencia(current_setting('teste.id')::int) $$,
  'o síndico de outro condomínio não recebe'
);
RESET ROLE;
UPDATE auth.users SET banned_until = now() + interval '1 day' WHERE id = '00000000-0000-0000-0000-000000003701';
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000003701","role":"authenticated"}';
SELECT is_empty(
  $$ SELECT * FROM encaminhamento_da_ocorrencia(current_setting('teste.id')::int) $$,
  'o síndico bloqueado não recebe, e a função não dá erro'
);
SELECT is_empty(
  $$ SELECT numero FROM fila_ocorrencias $$,
  'o síndico bloqueado continua sem linhas na fila'
);
RESET ROLE;
UPDATE auth.users SET banned_until = NULL WHERE id = '00000000-0000-0000-0000-000000003701';

-- sem perfil, o responsável vem sem nome; autor apagado vem nulo
INSERT INTO eventos_ocorrencia (ocorrencia_id, tipo, autor_id, responsavel_id, criado_em) VALUES
  (current_setting('teste.id')::int, 'encaminhamento', '00000000-0000-0000-0000-000000003706',
   '00000000-0000-0000-0000-000000003704', '2026-12-03 10:00:00+00');
DELETE FROM auth.users WHERE id = '00000000-0000-0000-0000-000000003706';
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000003701","role":"authenticated"}';
SELECT is(
  (SELECT responsavel FROM encaminhamento_da_ocorrencia(current_setting('teste.id')::int)),
  '{"usuario_id":"00000000-0000-0000-0000-000000003704","nome_completo":null}'::jsonb,
  'responsável sem perfil continua responsável, com o nome nulo'
);
SELECT is(
  (SELECT encaminhamento -> 'autor' FROM encaminhamento_da_ocorrencia(current_setting('teste.id')::int)),
  'null'::jsonb,
  'o autor que saiu do Auth vem nulo'
);

-- dois eventos com a mesma data (o now() de uma transação só): vale o de maior id
RESET ROLE;
INSERT INTO eventos_ocorrencia (ocorrencia_id, tipo, autor_id, responsavel_id, criado_em)
SELECT o.id, 'encaminhamento', '00000000-0000-0000-0000-000000003701', pessoa.id, '2026-12-04 10:00:00+00'
FROM ocorrencias o,
  (VALUES (1, '00000000-0000-0000-0000-000000003704'::uuid), (2, '00000000-0000-0000-0000-000000003703'::uuid))
    AS pessoa (ordem, id)
WHERE formatar_numero(o.id) = current_setting('teste.livre')
ORDER BY pessoa.ordem;
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000003701","role":"authenticated"}';
SELECT is(
  (SELECT responsavel ->> 'usuario_id' FROM fila_ocorrencias WHERE numero = current_setting('teste.livre')),
  '00000000-0000-0000-0000-000000003703',
  'com a mesma data, vale o evento de maior id'
);

-- a fila continua respeitando a RLS de quem consulta
RESET ROLE;
SELECT is(
  (SELECT 'security_invoker=true' = ANY (reloptions) FROM pg_class WHERE oid = 'public.fila_ocorrencias'::regclass),
  TRUE,
  'a fila continua security_invoker'
);

SELECT * FROM finish();
ROLLBACK;
