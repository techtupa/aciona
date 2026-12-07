-- ORB-111: a mesma conta com papéis diferentes. Prestadora no Vista e moradora no Aurora, ela lê e registra
-- no Aurora e é recusada no Vista, pelos mesmos caminhos (registrar_ocorrencia, ocorrencias e fila_ocorrencias).
-- Com a conta bloqueada perde tudo, mesmo com o token antigo; liberada, volta conforme os vínculos.
BEGIN;
SELECT plan(21);

INSERT INTO auth.users (id) VALUES
  ('00000000-0000-0000-0000-000000003401'),  -- Ana: prestadora no Vista, moradora no Aurora
  ('00000000-0000-0000-0000-000000003402');  -- morador do Vista
SELECT set_config('teste.vista', id::text, TRUE) FROM condominios WHERE nome = 'Vista';
SELECT set_config('teste.aurora', id::text, TRUE) FROM condominios WHERE nome = 'Aurora';

INSERT INTO vinculos (usuario_id, condominio_id, papel) VALUES
  ('00000000-0000-0000-0000-000000003401', current_setting('teste.vista')::int,  'prestador'),
  ('00000000-0000-0000-0000-000000003401', current_setting('teste.aurora')::int, 'morador'),
  ('00000000-0000-0000-0000-000000003402', current_setting('teste.vista')::int,  'morador');

-- um relato no Vista, de outra pessoa, que a Ana não pode ler
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000003402","role":"authenticated"}';
SELECT set_config('teste.relato_vista', numero, TRUE)
FROM registrar_ocorrencia(current_setting('teste.vista')::int, 'Portaria', 'Relato fictício do morador do Vista');

-- Ana com a conta ativa
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000003401","role":"authenticated"}';
SELECT is(conta_ativa(), TRUE, 'ativa: a conta está ativa');
SELECT set_config('teste.relato_aurora', numero, TRUE)
FROM registrar_ocorrencia(current_setting('teste.aurora')::int, 'Garagem', 'Relato fictício da Ana no Aurora');
SELECT isnt(current_setting('teste.relato_aurora'), '', 'ativa: registra no Aurora, onde é moradora');
SELECT is(
  (SELECT count(*) FROM ocorrencias WHERE formatar_numero(id) = current_setting('teste.relato_aurora')),
  1::bigint, 'ativa: lê o relato do Aurora'
);
SELECT is(
  (SELECT count(*) FROM fila_ocorrencias WHERE numero = current_setting('teste.relato_aurora')),
  1::bigint, 'ativa: a fila traz o relato do Aurora'
);
SELECT throws_ok(
  $$ SELECT * FROM registrar_ocorrencia(current_setting('teste.vista')::int, 'Portaria', 'Relato da Ana no Vista') $$,
  '42501', NULL, 'ativa: o registro no Vista, onde é prestadora, é recusado'
);
SELECT is(
  (SELECT count(*) FROM ocorrencias WHERE formatar_numero(id) = current_setting('teste.relato_vista')),
  0::bigint, 'ativa: não lê ocorrência do Vista'
);
SELECT is(
  (SELECT count(*) FROM fila_ocorrencias WHERE numero = current_setting('teste.relato_vista')),
  0::bigint, 'ativa: a fila não traz o Vista'
);
SELECT is((SELECT count(*) FROM vinculos), 2::bigint, 'ativa: lê os dois vínculos, com o papel de cada um');
SELECT is((SELECT count(*) FROM condominios), 2::bigint, 'ativa: lê os dois condomínios');

-- a equipe bloqueia a conta; o token antigo continua válido
RESET ROLE;
UPDATE auth.users SET banned_until = now() + interval '1 day' WHERE id = '00000000-0000-0000-0000-000000003401';
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000003401","role":"authenticated"}';
SELECT is(conta_ativa(), FALSE, 'bloqueada: a conta não está ativa');
SELECT is((SELECT count(*) FROM vinculos), 0::bigint, 'bloqueada: não lê vínculo');
SELECT is((SELECT count(*) FROM condominios), 0::bigint, 'bloqueada: não lê condomínio');
SELECT is(
  (SELECT count(*) FROM ocorrencias WHERE formatar_numero(id) = current_setting('teste.relato_aurora')),
  0::bigint, 'bloqueada: não lê o próprio relato do Aurora'
);
SELECT is(
  (SELECT count(*) FROM fila_ocorrencias WHERE numero = current_setting('teste.relato_aurora')),
  0::bigint, 'bloqueada: a fila vem sem o Aurora'
);
SELECT throws_ok(
  $$ SELECT * FROM registrar_ocorrencia(current_setting('teste.aurora')::int, 'Garagem', 'Relato da conta bloqueada') $$,
  '42501', NULL, 'bloqueada: o registro no Aurora é recusado'
);

-- a equipe libera a conta; o mesmo token volta a valer conforme os vínculos
RESET ROLE;
UPDATE auth.users SET banned_until = NULL WHERE id = '00000000-0000-0000-0000-000000003401';
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000003401","role":"authenticated"}';
SELECT is(conta_ativa(), TRUE, 'liberada: a conta volta a estar ativa');
SELECT is((SELECT count(*) FROM vinculos), 2::bigint, 'liberada: volta a ler os dois vínculos');
SELECT is(
  (SELECT count(*) FROM ocorrencias WHERE formatar_numero(id) = current_setting('teste.relato_aurora')),
  1::bigint, 'liberada: volta a ler o relato do Aurora'
);
SELECT lives_ok(
  $$ SELECT * FROM registrar_ocorrencia(current_setting('teste.aurora')::int, 'Garagem', 'Outro relato da Ana no Aurora') $$,
  'liberada: volta a registrar no Aurora'
);
SELECT throws_ok(
  $$ SELECT * FROM registrar_ocorrencia(current_setting('teste.vista')::int, 'Portaria', 'Outro relato da Ana no Vista') $$,
  '42501', NULL, 'liberada: o Vista continua recusado'
);
SELECT is(
  (SELECT count(*) FROM ocorrencias WHERE formatar_numero(id) = current_setting('teste.relato_vista')),
  0::bigint, 'liberada: o Vista continua sem leitura'
);

SELECT * FROM finish();
ROLLBACK;
