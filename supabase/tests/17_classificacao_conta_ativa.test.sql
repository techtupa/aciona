-- ORB-60: as funções da classificação (SECURITY DEFINER) também recusam conta banida com token ainda válido.
BEGIN;
SELECT plan(8);

-- um síndico e um morador do Vista; o morador registra duas ocorrências enquanto a conta está ativa
INSERT INTO auth.users (id) VALUES
  ('00000000-0000-0000-0000-000000001701'),
  ('00000000-0000-0000-0000-000000001702');
SELECT set_config('teste.vista', id::text, TRUE) FROM condominios WHERE nome = 'Vista';
INSERT INTO vinculos (usuario_id, condominio_id, papel) VALUES
  ('00000000-0000-0000-0000-000000001701', current_setting('teste.vista')::int, 'sindico'),
  ('00000000-0000-0000-0000-000000001702', current_setting('teste.vista')::int, 'morador');

SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000001702","role":"authenticated"}';
SELECT set_config('teste.ativa', numero, TRUE)
FROM registrar_ocorrencia(current_setting('teste.vista')::int, 'Portaria', 'Relato fictício com a conta ativa');
SELECT set_config('teste.banida', numero, TRUE)
FROM registrar_ocorrencia(current_setting('teste.vista')::int, 'Garagem', 'Relato fictício para a conta banida');

-- conta ativa: as duas funções continuam funcionando
SELECT lives_ok(
  $$ SELECT * FROM registrar_sugestao_categoria(current_setting('teste.ativa'), 'eletrica', 'Lâmpada queimada.', 'modelo-teste') $$,
  'ativa: o morador que registrou grava a sugestão'
);
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000001701","role":"authenticated"}';
SELECT lives_ok(
  $$ SELECT * FROM classificar_ocorrencia(current_setting('teste.ativa'), 'eletrica') $$,
  'ativa: o síndico classifica'
);

-- a equipe bane as duas contas; os tokens continuam válidos
RESET ROLE;
UPDATE auth.users SET banned_until = now() + interval '1 day'
WHERE id IN ('00000000-0000-0000-0000-000000001701', '00000000-0000-0000-0000-000000001702');

SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000001702","role":"authenticated"}';
SELECT throws_ok(
  $$ SELECT * FROM registrar_sugestao_categoria(current_setting('teste.banida'), 'eletrica', 'Lâmpada queimada.', 'modelo-teste') $$,
  '42501', NULL, 'banida: o morador não grava a sugestão'
);
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000001701","role":"authenticated"}';
SELECT throws_ok(
  $$ SELECT * FROM registrar_sugestao_categoria(current_setting('teste.banida'), 'eletrica', 'Lâmpada queimada.', 'modelo-teste') $$,
  '42501', NULL, 'banida: o síndico não grava a sugestão'
);
SELECT throws_ok(
  $$ SELECT * FROM classificar_ocorrencia(current_setting('teste.banida'), 'eletrica') $$,
  '42501', NULL, 'banida: o síndico não classifica'
);
RESET ROLE;
SELECT results_eq(
  $$ SELECT classificacao::text, categoria::text, sugestao_tentativas::int
     FROM ocorrencias WHERE formatar_numero(id) = current_setting('teste.banida') $$,
  $$ VALUES ('a_classificar'::text, NULL::text, 0) $$,
  'banida: a ocorrência continua intacta'
);

-- a equipe desbana as duas contas
UPDATE auth.users SET banned_until = NULL
WHERE id IN ('00000000-0000-0000-0000-000000001701', '00000000-0000-0000-0000-000000001702');

SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000001702","role":"authenticated"}';
SELECT lives_ok(
  $$ SELECT * FROM registrar_sugestao_categoria(current_setting('teste.banida'), 'eletrica', 'Lâmpada queimada.', 'modelo-teste') $$,
  'desbanida: o morador grava a sugestão'
);
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000001701","role":"authenticated"}';
SELECT is(
  (SELECT classificacao FROM classificar_ocorrencia(current_setting('teste.banida'), 'eletrica')),
  'confirmada',
  'desbanida: o síndico classifica'
);

SELECT * FROM finish();
ROLLBACK;
