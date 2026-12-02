-- ORB-60: registrar_sugestao_categoria recusa o prestador, também no caminho de quem registrou o relato.
-- Morador e síndico seguem gravando a sugestão.
BEGIN;
SELECT plan(5);

INSERT INTO auth.users (id) VALUES
  ('00000000-0000-0000-0000-000000002001'),  -- morador que depois vira prestador
  ('00000000-0000-0000-0000-000000002002'),  -- prestador desde o início
  ('00000000-0000-0000-0000-000000002003'),  -- morador
  ('00000000-0000-0000-0000-000000002004');  -- síndico
SELECT set_config('teste.vista', id::text, TRUE) FROM condominios WHERE nome = 'Vista';
INSERT INTO vinculos (usuario_id, condominio_id, papel) VALUES
  ('00000000-0000-0000-0000-000000002001', current_setting('teste.vista')::int, 'morador'),
  ('00000000-0000-0000-0000-000000002002', current_setting('teste.vista')::int, 'prestador'),
  ('00000000-0000-0000-0000-000000002003', current_setting('teste.vista')::int, 'morador'),
  ('00000000-0000-0000-0000-000000002004', current_setting('teste.vista')::int, 'sindico');

-- dois moradores registram um relato cada
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000002001","role":"authenticated"}';
SELECT set_config('teste.antigo', numero, TRUE)
FROM registrar_ocorrencia(current_setting('teste.vista')::int, 'Rampa', 'Relato fictício de quem vira prestador');
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000002003","role":"authenticated"}';
SELECT set_config('teste.morador', numero, TRUE)
FROM registrar_ocorrencia(current_setting('teste.vista')::int, 'Portaria', 'Relato fictício do morador');
RESET ROLE;

-- o primeiro morador passa a prestador
UPDATE vinculos SET papel = 'prestador' WHERE usuario_id = '00000000-0000-0000-0000-000000002001';

SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000002001","role":"authenticated"}';
SELECT throws_ok(
  $$ SELECT * FROM registrar_sugestao_categoria(current_setting('teste.antigo'), 'eletrica', 'Lâmpada queimada.', 'modelo-teste') $$,
  '42501', 'Sua conta não tem acesso a esta ocorrência.',
  'ex-morador que virou prestador não grava sugestão no relato antigo'
);
RESET ROLE;
SELECT results_eq(
  $$ SELECT classificacao::text, sugestao_tentativas::int
     FROM ocorrencias WHERE formatar_numero(id) = current_setting('teste.antigo') $$,
  $$ VALUES ('a_classificar'::text, 0) $$,
  'o relato antigo continua intacto'
);

SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000002002","role":"authenticated"}';
SELECT throws_ok(
  $$ SELECT * FROM registrar_sugestao_categoria(current_setting('teste.morador'), 'eletrica', 'Lâmpada queimada.', 'modelo-teste') $$,
  '42501', 'Sua conta não tem acesso a esta ocorrência.',
  'prestador não grava sugestão no relato de outra pessoa'
);

-- morador e síndico seguem gravando
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000002003","role":"authenticated"}';
SELECT is(
  (SELECT classificacao FROM registrar_sugestao_categoria(current_setting('teste.morador'), 'eletrica', 'Lâmpada queimada.', 'modelo-teste')),
  'sugerida',
  'morador grava a sugestão no próprio relato'
);
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000002004","role":"authenticated"}';
SELECT lives_ok(
  $$ SELECT * FROM registrar_sugestao_categoria(current_setting('teste.antigo'), 'eletrica', 'Lâmpada queimada.', 'modelo-teste') $$,
  'síndico grava a sugestão em relato do condomínio'
);

SELECT * FROM finish();
ROLLBACK;
