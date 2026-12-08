-- ORB-120: registro_da_ocorrencia diz quem registrou a ocorrência. Só o síndico do condomínio, com a conta
-- ativa, recebe algo; para os outros não vem linha, sem erro.
BEGIN;
SELECT plan(14);

SELECT has_function('public', 'registro_da_ocorrencia', ARRAY['integer'], 'registro_da_ocorrencia existe');
SELECT is_definer('public', 'registro_da_ocorrencia', ARRAY['integer'], 'é SECURITY DEFINER');
SELECT volatility_is('public', 'registro_da_ocorrencia', ARRAY['integer'], 'stable', 'é STABLE');
SELECT is(
  (SELECT proconfig FROM pg_proc WHERE oid = 'public.registro_da_ocorrencia(integer)'::regprocedure),
  ARRAY['search_path=""'],
  'o search_path é vazio'
);
SELECT is(has_function_privilege('authenticated', 'public.registro_da_ocorrencia(integer)', 'EXECUTE'), TRUE,
  'quem está logado executa');
SELECT is(has_function_privilege('anon', 'public.registro_da_ocorrencia(integer)', 'EXECUTE'), FALSE,
  'anon não executa (nem por PUBLIC)');
SELECT is(
  pg_get_function_result('public.registro_da_ocorrencia(integer)'::regprocedure),
  'TABLE(registrado_por jsonb)',
  'devolve só quem registrou'
);

-- Vista: Sérgio (síndico), Marta (moradora, com telefone), Nina (moradora sem perfil) e Pedro (prestador).
-- Aurora: Tânia (síndica).
INSERT INTO auth.users (id) VALUES
  ('00000000-0000-0000-0000-000000004001'),  -- Sérgio
  ('00000000-0000-0000-0000-000000004002'),  -- Marta
  ('00000000-0000-0000-0000-000000004003'),  -- Nina
  ('00000000-0000-0000-0000-000000004004'),  -- Pedro
  ('00000000-0000-0000-0000-000000004005');  -- Tânia
SELECT set_config('teste.vista', id::text, TRUE) FROM condominios WHERE nome = 'Vista';
SELECT set_config('teste.aurora', id::text, TRUE) FROM condominios WHERE nome = 'Aurora';
INSERT INTO perfis (id, nome_completo, telefone) VALUES
  ('00000000-0000-0000-0000-000000004001', 'Sérgio Síndico', NULL),
  ('00000000-0000-0000-0000-000000004002', 'Marta Moradora', '11 90000-4002');
INSERT INTO vinculos (usuario_id, condominio_id, papel) VALUES
  ('00000000-0000-0000-0000-000000004001', current_setting('teste.vista')::int, 'sindico'),
  ('00000000-0000-0000-0000-000000004002', current_setting('teste.vista')::int, 'morador'),
  ('00000000-0000-0000-0000-000000004003', current_setting('teste.vista')::int, 'morador'),
  ('00000000-0000-0000-0000-000000004004', current_setting('teste.vista')::int, 'prestador'),
  ('00000000-0000-0000-0000-000000004005', current_setting('teste.aurora')::int, 'sindico');

SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000004002","role":"authenticated"}';
SELECT set_config('teste.da_marta', numero, TRUE) FROM registrar_ocorrencia(current_setting('teste.vista')::int, 'Hall', 'Relato da Marta');
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000004003","role":"authenticated"}';
SELECT set_config('teste.da_nina', numero, TRUE) FROM registrar_ocorrencia(current_setting('teste.vista')::int, 'Hall', 'Relato da Nina');
RESET ROLE;
SELECT set_config('teste.id', id::text, TRUE) FROM ocorrencias WHERE formatar_numero(id) = current_setting('teste.da_marta');
SELECT set_config('teste.id_sem_perfil', id::text, TRUE) FROM ocorrencias WHERE formatar_numero(id) = current_setting('teste.da_nina');
-- ocorrência antiga, de antes de o banco guardar quem registrou
WITH antiga AS (
  INSERT INTO ocorrencias (condominio_id, local, descricao, criado_por)
  VALUES (current_setting('teste.vista')::int, 'Garagem', 'Relato antigo', NULL)
  RETURNING id
)
SELECT set_config('teste.id_antiga', id::text, TRUE) FROM antiga;

SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000004001","role":"authenticated"}';
SELECT results_eq(
  $$ SELECT registrado_por FROM registro_da_ocorrencia(current_setting('teste.id')::int) $$,
  $$ VALUES ('{"usuario_id":"00000000-0000-0000-0000-000000004002","nome_completo":"Marta Moradora"}'::jsonb) $$,
  'o síndico recebe quem registrou, com o nome e sem telefone'
);
SELECT results_eq(
  $$ SELECT registrado_por FROM registro_da_ocorrencia(current_setting('teste.id_antiga')::int) $$,
  $$ VALUES (NULL::jsonb) $$,
  'sem criado_por, vem uma linha com registrado_por nulo'
);
SELECT results_eq(
  $$ SELECT registrado_por FROM registro_da_ocorrencia(current_setting('teste.id_sem_perfil')::int) $$,
  $$ VALUES ('{"usuario_id":"00000000-0000-0000-0000-000000004003","nome_completo":null}'::jsonb) $$,
  'quem registrou sem ter perfil vem com o nome nulo'
);

-- quem não é síndico do condomínio não recebe
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000004002","role":"authenticated"}';
SELECT is_empty(
  $$ SELECT * FROM registro_da_ocorrencia(current_setting('teste.id')::int) $$,
  'a moradora que registrou não recebe'
);
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000004005","role":"authenticated"}';
SELECT is_empty(
  $$ SELECT * FROM registro_da_ocorrencia(current_setting('teste.id')::int) $$,
  'o síndico de outro condomínio não recebe'
);
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000004004","role":"authenticated"}';
SELECT is_empty(
  $$ SELECT * FROM registro_da_ocorrencia(current_setting('teste.id')::int) $$,
  'o prestador não recebe'
);
RESET ROLE;
UPDATE auth.users SET banned_until = now() + interval '1 day' WHERE id = '00000000-0000-0000-0000-000000004001';
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000004001","role":"authenticated"}';
SELECT is_empty(
  $$ SELECT * FROM registro_da_ocorrencia(current_setting('teste.id')::int) $$,
  'o síndico bloqueado não recebe, e a função não dá erro'
);

SELECT * FROM finish();
ROLLBACK;
