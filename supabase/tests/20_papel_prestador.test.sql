-- ORB-60: o papel prestador. Um papel de acesso por pessoa em cada condomínio (morador, síndico ou prestador);
-- o prestador não lê nem registra ocorrências, mesmo com a conta ativa. Morador e síndico seguem iguais.
BEGIN;
SELECT plan(15);

INSERT INTO auth.users (id) VALUES
  ('00000000-0000-0000-0000-000000001901'),  -- prestador
  ('00000000-0000-0000-0000-000000001902'),  -- morador
  ('00000000-0000-0000-0000-000000001903'),  -- síndico
  ('00000000-0000-0000-0000-000000001904');  -- morador que depois vira prestador
SELECT set_config('teste.vista', id::text, TRUE) FROM condominios WHERE nome = 'Vista';

-- o papel novo existe; outro valor continua recusado
SELECT lives_ok(
  $$ INSERT INTO vinculos (usuario_id, condominio_id, papel)
     VALUES ('00000000-0000-0000-0000-000000001901', current_setting('teste.vista')::int, 'prestador') $$,
  'o vínculo aceita o papel prestador'
);
SELECT throws_ok(
  $$ INSERT INTO vinculos (usuario_id, condominio_id, papel)
     VALUES ('00000000-0000-0000-0000-000000001902', current_setting('teste.vista')::int, 'zelador') $$,
  '23514', NULL, 'um papel fora de morador, síndico e prestador continua recusado'
);

INSERT INTO vinculos (usuario_id, condominio_id, papel) VALUES
  ('00000000-0000-0000-0000-000000001902', current_setting('teste.vista')::int, 'morador'),
  ('00000000-0000-0000-0000-000000001903', current_setting('teste.vista')::int, 'sindico'),
  ('00000000-0000-0000-0000-000000001904', current_setting('teste.vista')::int, 'morador');

-- dois relatos: um do morador e um de quem depois vira prestador
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000001902","role":"authenticated"}';
SELECT set_config('teste.relato_morador', numero, TRUE)
FROM registrar_ocorrencia(current_setting('teste.vista')::int, 'Portaria', 'Relato fictício do morador');
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000001904","role":"authenticated"}';
SELECT set_config('teste.relato_antigo', numero, TRUE)
FROM registrar_ocorrencia(current_setting('teste.vista')::int, 'Garagem', 'Relato fictício de quem virou prestador');
RESET ROLE;
UPDATE vinculos SET papel = 'prestador' WHERE usuario_id = '00000000-0000-0000-0000-000000001904';

-- prestador com a conta ativa
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000001901","role":"authenticated"}';
SELECT is(conta_ativa(), TRUE, 'o prestador está com a conta ativa');
SELECT is((SELECT count(*) FROM ocorrencias), 0::bigint, 'prestador: não lê ocorrência nenhuma');
SELECT is((SELECT count(*) FROM fila_ocorrencias), 0::bigint, 'prestador: a fila vem vazia');
SELECT throws_ok(
  $$ SELECT * FROM registrar_ocorrencia(current_setting('teste.vista')::int, 'Portaria', 'Relato do prestador') $$,
  '42501', NULL, 'prestador: registrar_ocorrencia recusa'
);
SELECT throws_ok(
  $$ INSERT INTO ocorrencias (condominio_id, local, descricao)
     VALUES (current_setting('teste.vista')::int, 'Portaria', 'Gravação direta do prestador') $$,
  '42501', NULL, 'prestador: a gravação direta também é recusada'
);
SELECT is((SELECT count(*) FROM vinculos), 1::bigint, 'prestador: ainda lê o próprio vínculo (a API lê o papel dele)');
SELECT is((SELECT count(*) FROM condominios), 1::bigint, 'prestador: ainda lê o próprio condomínio');

-- quem era morador e virou prestador deixa de ler o relato antigo, que continua gravado
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000001904","role":"authenticated"}';
SELECT is(
  (SELECT count(*) FROM ocorrencias WHERE formatar_numero(id) = current_setting('teste.relato_antigo')),
  0::bigint,
  'ex-morador virou prestador: não lê mais o próprio relato'
);
RESET ROLE;
SELECT is(
  (SELECT count(*) FROM ocorrencias WHERE formatar_numero(id) = current_setting('teste.relato_antigo')),
  1::bigint,
  'o relato antigo continua gravado'
);

-- morador e síndico seguem iguais
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000001902","role":"authenticated"}';
SELECT is(
  (SELECT count(*) FROM ocorrencias WHERE formatar_numero(id) = current_setting('teste.relato_morador')),
  1::bigint,
  'morador: lê o próprio relato'
);
SELECT lives_ok(
  $$ SELECT * FROM registrar_ocorrencia(current_setting('teste.vista')::int, 'Portaria', 'Outro relato do morador') $$,
  'morador: registra'
);
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000001903","role":"authenticated"}';
SELECT is(
  (SELECT count(*) FROM ocorrencias WHERE formatar_numero(id) = current_setting('teste.relato_morador')),
  1::bigint,
  'síndico: lê a fila do condomínio'
);
SELECT lives_ok(
  $$ SELECT * FROM registrar_ocorrencia(current_setting('teste.vista')::int, 'Portaria', 'Relato do síndico') $$,
  'síndico: registra'
);

SELECT * FROM finish();
ROLLBACK;
