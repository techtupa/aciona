-- ORB-60: perfis (nome e telefone) em relação 1:1 com auth.users; cada pessoa lê só o próprio.
BEGIN;
SELECT plan(21);

-- estrutura: chave primária que é também chave estrangeira do Auth; sem e-mail nem nascimento
SELECT has_table('public', 'perfis', 'a tabela perfis existe');
SELECT col_is_pk('public', 'perfis', 'id', 'o id do usuário é a chave primária');
SELECT fk_ok('public', 'perfis', 'id', 'auth', 'users', 'id', 'o id aponta para auth.users');
SELECT hasnt_column('public', 'perfis', 'email', 'o e-mail fica no Auth');
SELECT hasnt_column('public', 'perfis', 'data_nascimento', 'data de nascimento não é exigida');
SELECT is(
  (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.perfis'::regclass),
  TRUE,
  'a RLS está ligada em perfis'
);

-- contas fictícias só deste teste
INSERT INTO auth.users (id) VALUES
  ('00000000-0000-0000-0000-000000001501'),
  ('00000000-0000-0000-0000-000000001502'),
  ('00000000-0000-0000-0000-000000001503');

SELECT lives_ok(
  $$ INSERT INTO perfis (id, nome_completo, telefone)
     VALUES ('00000000-0000-0000-0000-000000001501', 'Pessoa Fictícia Um', '11 90000-0001') $$,
  'perfil com nome e telefone'
);
SELECT lives_ok(
  $$ INSERT INTO perfis (id, nome_completo)
     VALUES ('00000000-0000-0000-0000-000000001502', 'Pessoa Fictícia Dois') $$,
  'o telefone é opcional'
);

-- integridade
SELECT throws_ok(
  $$ INSERT INTO perfis (id, nome_completo) VALUES ('00000000-0000-0000-0000-000000001599', 'Sem Conta') $$,
  '23503', NULL, 'não existe perfil sem conta no Auth'
);
SELECT throws_ok(
  $$ INSERT INTO perfis (id, nome_completo) VALUES ('00000000-0000-0000-0000-000000001501', 'Duplicado') $$,
  '23505', NULL, 'uma conta tem no máximo um perfil'
);
SELECT throws_ok(
  $$ INSERT INTO perfis (id, nome_completo) VALUES ('00000000-0000-0000-0000-000000001503', '') $$,
  '23514', NULL, 'o nome não pode ser vazio'
);
SELECT throws_ok(
  $$ INSERT INTO perfis (id, nome_completo) VALUES ('00000000-0000-0000-0000-000000001503', '   ') $$,
  '23514', NULL, 'o nome não pode ter só espaços'
);
SELECT throws_ok(
  $$ INSERT INTO perfis (id, nome_completo)
     VALUES ('00000000-0000-0000-0000-000000001503', repeat('a', 121)) $$,
  '22001', NULL, 'o nome tem no máximo 120 caracteres'
);
SELECT throws_ok(
  $$ INSERT INTO perfis (id, nome_completo, telefone)
     VALUES ('00000000-0000-0000-0000-000000001503', 'Pessoa Fictícia Três', '') $$,
  '23514', NULL, 'o telefone, quando existe, não pode ser vazio'
);

-- apagar a conta apaga o perfil
DELETE FROM auth.users WHERE id = '00000000-0000-0000-0000-000000001502';
SELECT is(
  (SELECT count(*) FROM perfis WHERE id = '00000000-0000-0000-0000-000000001502'),
  0::bigint,
  'sem a conta, o perfil também some'
);

-- acesso: cada pessoa lê só o próprio perfil e não grava nada
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000001501","role":"authenticated"}';
SELECT is((SELECT count(*) FROM perfis), 1::bigint, 'a pessoa lê um perfil só');
SELECT is(
  (SELECT id FROM perfis),
  '00000000-0000-0000-0000-000000001501'::uuid,
  'e é o dela'
);
SELECT throws_ok(
  $$ INSERT INTO perfis (id, nome_completo) VALUES ('00000000-0000-0000-0000-000000001503', 'Outra') $$,
  '42501', NULL, 'a pessoa não cria perfil pela API'
);
SELECT throws_ok(
  $$ UPDATE perfis SET nome_completo = 'Trocado' $$,
  '42501', NULL, 'a pessoa não muda o perfil pela API'
);
SELECT throws_ok(
  $$ DELETE FROM perfis $$,
  '42501', NULL, 'a pessoa não apaga o perfil pela API'
);

RESET ROLE;
SET LOCAL ROLE anon;
SELECT throws_ok(
  $$ SELECT * FROM perfis $$,
  '42501', NULL, 'sem login, não se lê perfil'
);

SELECT * FROM finish();
ROLLBACK;
