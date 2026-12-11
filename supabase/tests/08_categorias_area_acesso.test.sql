-- ORB-55 / ORB-77: usuários autenticados não podem alterar categorias.
BEGIN;
SELECT plan(1);

SELECT is(
  has_table_privilege('authenticated', 'public.categorias', 'UPDATE'),
  FALSE,
  'authenticated não pode atualizar categorias'
);

SELECT * FROM finish();
ROLLBACK;