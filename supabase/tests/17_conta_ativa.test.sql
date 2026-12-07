-- ORB-60: conta banida (banned_until) com token ainda válido não lê nem grava; ao desbanir, volta ao normal.
BEGIN;
SELECT plan(29);

-- a função: sem parâmetro, estável, SECURITY DEFINER com search_path vazio, só para quem está logado
SELECT has_function('public', 'conta_ativa', ARRAY[]::text[], 'conta_ativa() existe, sem parâmetro');
SELECT is_definer('public', 'conta_ativa', ARRAY[]::text[], 'é SECURITY DEFINER');
SELECT volatility_is('public', 'conta_ativa', ARRAY[]::text[], 'stable', 'é STABLE');
SELECT is(
  (SELECT proconfig FROM pg_proc WHERE oid = 'public.conta_ativa()'::regprocedure),
  ARRAY['search_path=""'],
  'o search_path é vazio'
);
SELECT is(has_function_privilege('authenticated', 'public.conta_ativa()', 'EXECUTE'), TRUE,
  'quem está logado executa');
SELECT is(has_function_privilege('anon', 'public.conta_ativa()', 'EXECUTE'), FALSE,
  'anon não executa (nem por PUBLIC)');
SELECT is(
  (SELECT permissive FROM pg_policies WHERE tablename = 'vinculos' AND policyname = 'vinculos: conta ativa'),
  'RESTRICTIVE',
  'a política em vinculos é restritiva'
);

-- contas fictícias: um síndico e um morador do Vista, ambos ativos
INSERT INTO auth.users (id) VALUES
  ('00000000-0000-0000-0000-000000001601'),
  ('00000000-0000-0000-0000-000000001602');
SELECT set_config('teste.vista', id::text, TRUE) FROM condominios WHERE nome = 'Vista';
INSERT INTO vinculos (usuario_id, condominio_id, papel) VALUES
  ('00000000-0000-0000-0000-000000001601', current_setting('teste.vista')::int, 'sindico'),
  ('00000000-0000-0000-0000-000000001602', current_setting('teste.vista')::int, 'morador');

-- o morador registra um relato enquanto a conta está ativa
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000001602","role":"authenticated"}';
SELECT set_config('teste.numero', numero, TRUE)
FROM registrar_ocorrencia(current_setting('teste.vista')::int, 'Portaria', 'Relato fictício da conta ativa');

-- conta ativa
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000001601","role":"authenticated"}';
SELECT is(conta_ativa(), TRUE, 'conta sem banimento está ativa');
SELECT is((SELECT count(*) FROM vinculos), 1::bigint, 'ativa: o síndico lê o vínculo dele');
SELECT is((SELECT count(*) FROM condominios), 1::bigint, 'ativa: o síndico lê o condomínio dele');
SELECT is(
  (SELECT count(*) FROM ocorrencias WHERE formatar_numero(id) = current_setting('teste.numero')),
  1::bigint,
  'ativa: o síndico lê a fila do condomínio'
);

-- a equipe bane as duas contas; os tokens continuam válidos
RESET ROLE;
UPDATE auth.users SET banned_until = now() + interval '1 day'
WHERE id IN ('00000000-0000-0000-0000-000000001601', '00000000-0000-0000-0000-000000001602');

SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000001601","role":"authenticated"}';
SELECT is(conta_ativa(), FALSE, 'banida: a conta não está ativa');
SELECT is((SELECT count(*) FROM vinculos), 0::bigint, 'banida: o síndico não lê vínculo');
SELECT is((SELECT count(*) FROM condominios), 0::bigint, 'banida: o síndico não lê condomínio');
SELECT is(
  (SELECT count(*) FROM ocorrencias WHERE formatar_numero(id) = current_setting('teste.numero')),
  0::bigint,
  'banida: o síndico não lê a fila'
);
SELECT throws_ok(
  $$ UPDATE ocorrencias SET status = 'em_andamento' WHERE formatar_numero(id) = current_setting('teste.numero') $$,
  '42501', NULL, 'banida: o síndico não muda o status direto'
);
SELECT throws_ok(
  $$ SELECT * FROM registrar_ocorrencia(current_setting('teste.vista')::int, 'Portaria', 'Relato da conta banida') $$,
  '42501', NULL, 'banida: o síndico não registra'
);
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000001602","role":"authenticated"}';
SELECT is(
  (SELECT count(*) FROM ocorrencias WHERE formatar_numero(id) = current_setting('teste.numero')),
  0::bigint,
  'banida: o morador não lê o próprio relato'
);
SELECT throws_ok(
  $$ SELECT * FROM registrar_ocorrencia(current_setting('teste.vista')::int, 'Portaria', 'Relato da conta banida') $$,
  '42501', NULL, 'banida: o morador não registra'
);
RESET ROLE;
SELECT is(
  (SELECT status FROM ocorrencias WHERE formatar_numero(id) = current_setting('teste.numero')),
  'registrada',
  'banida: o status da ocorrência não mudou'
);

-- um banimento que já venceu não bloqueia
UPDATE auth.users SET banned_until = now() - interval '1 minute'
WHERE id = '00000000-0000-0000-0000-000000001601';
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000001601","role":"authenticated"}';
SELECT is(conta_ativa(), TRUE, 'banimento vencido: a conta está ativa');
SELECT is((SELECT count(*) FROM vinculos), 1::bigint, 'banimento vencido: o síndico lê o vínculo');

-- a equipe desbana as duas contas (unban)
RESET ROLE;
UPDATE auth.users SET banned_until = NULL
WHERE id IN ('00000000-0000-0000-0000-000000001601', '00000000-0000-0000-0000-000000001602');

SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000001601","role":"authenticated"}';
SELECT is(conta_ativa(), TRUE, 'desbanida: a conta volta a estar ativa');
SELECT is(
  (SELECT count(*) FROM ocorrencias WHERE formatar_numero(id) = current_setting('teste.numero')),
  1::bigint,
  'desbanida: o síndico lê a fila de novo'
);
SELECT throws_ok(
  $$ UPDATE ocorrencias SET status = 'em_andamento' WHERE formatar_numero(id) = current_setting('teste.numero') $$,
  '42501', NULL, 'desbanida: o síndico também não muda o status direto'
);
SELECT is(
  (SELECT status FROM ocorrencias WHERE formatar_numero(id) = current_setting('teste.numero')),
  'registrada',
  'desbanida: o status continua como estava'
);
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000001602","role":"authenticated"}';
SELECT is(
  (SELECT count(*) FROM ocorrencias WHERE formatar_numero(id) = current_setting('teste.numero')),
  1::bigint,
  'desbanida: o morador lê o próprio relato de novo'
);
SELECT lives_ok(
  $$ SELECT * FROM registrar_ocorrencia(current_setting('teste.vista')::int, 'Portaria', 'Relato depois do unban') $$,
  'desbanida: o morador registra de novo'
);

-- token de uma conta que não existe no Auth
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000001699","role":"authenticated"}';
SELECT is(conta_ativa(), FALSE, 'conta que não existe no Auth não está ativa');

SELECT * FROM finish();
ROLLBACK;
