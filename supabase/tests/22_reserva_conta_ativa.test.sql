-- ORB-60: reservar_sugestoes_pendentes (ORB-98) recusa conta banida com token ainda válido,
-- e o prestador não a alcança (a função só aceita o papel sindico).
BEGIN;
SELECT plan(5);

INSERT INTO auth.users (id) VALUES
  ('00000000-0000-0000-0000-000000002101'),  -- síndico do Vista
  ('00000000-0000-0000-0000-000000002102'),  -- morador do Vista, autor do relato
  ('00000000-0000-0000-0000-000000002103');  -- prestador do Vista
SELECT set_config('teste.vista', id::text, TRUE) FROM condominios WHERE nome = 'Vista';
INSERT INTO vinculos (usuario_id, condominio_id, papel) VALUES
  ('00000000-0000-0000-0000-000000002101', current_setting('teste.vista')::int, 'sindico'),
  ('00000000-0000-0000-0000-000000002102', current_setting('teste.vista')::int, 'morador'),
  ('00000000-0000-0000-0000-000000002103', current_setting('teste.vista')::int, 'prestador');

-- As ocorrências do seed ficam fora: este teste controla exatamente quem é elegível.
UPDATE ocorrencias SET sugestao_tentada_em = now()
WHERE condominio_id = current_setting('teste.vista')::int AND sugestao_tentada_em IS NULL;

-- Uma elegível: do Vista, a_classificar, nunca tentada, criada há 20 minutos.
WITH nova AS (
  INSERT INTO ocorrencias (condominio_id, local, descricao, criado_por, criado_em)
  VALUES (current_setting('teste.vista')::int, 'Rampa', 'Relato fictício pendente',
          '00000000-0000-0000-0000-000000002102', now() - interval '20 minutes')
  RETURNING id)
SELECT set_config('teste.pendente', formatar_numero(id), TRUE) FROM nova;

-- ORB-102: o lote também reserva a prioridade. Aqui só a categoria importa, então nenhuma prioridade fica pendente.
UPDATE ocorrencias SET prioridade_tentada_em = now()
WHERE condominio_id = current_setting('teste.vista')::int AND prioridade_tentada_em IS NULL;

-- a equipe bane o síndico; o token continua válido
UPDATE auth.users SET banned_until = now() + interval '1 day' WHERE id = '00000000-0000-0000-0000-000000002101';

SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000002101","role":"authenticated"}';
SELECT throws_ok(
  $$ SELECT * FROM reservar_sugestoes_pendentes(current_setting('teste.vista')::int) $$,
  '42501', 'Só o síndico do condomínio recupera as sugestões pendentes.',
  'síndico com a conta banida não reserva o lote'
);
RESET ROLE;
SELECT is(
  (SELECT sugestao_tentada_em FROM ocorrencias WHERE formatar_numero(id) = current_setting('teste.pendente')),
  NULL::timestamptz,
  'a ocorrência pendente continua sem reserva'
);

-- o prestador, com a conta ativa, não alcança a função
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000002103","role":"authenticated"}';
SELECT throws_ok(
  $$ SELECT * FROM reservar_sugestoes_pendentes(current_setting('teste.vista')::int) $$,
  '42501', 'Só o síndico do condomínio recupera as sugestões pendentes.',
  'prestador com a conta ativa não reserva o lote'
);

-- a equipe desbana o síndico
RESET ROLE;
UPDATE auth.users SET banned_until = NULL WHERE id = '00000000-0000-0000-0000-000000002101';
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000002101","role":"authenticated"}';
SELECT results_eq(
  $$ SELECT numero FROM reservar_sugestoes_pendentes(current_setting('teste.vista')::int) $$,
  $$ VALUES (current_setting('teste.pendente')) $$,
  'desbanido, o síndico reserva a ocorrência pendente'
);
RESET ROLE;
SELECT isnt(
  (SELECT sugestao_tentada_em FROM ocorrencias WHERE formatar_numero(id) = current_setting('teste.pendente')),
  NULL::timestamptz,
  'e a reserva fica marcada'
);

SELECT * FROM finish();
ROLLBACK;
