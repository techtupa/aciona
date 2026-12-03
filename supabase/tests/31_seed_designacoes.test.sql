-- ORB-57: o seed local traz responsáveis de demonstração. No Vista, a Elétrica é do prestador (conta bloqueada,
-- que pode ser responsável mesmo assim) e a Jardinagem da moradora; a Hidráulica fica sem responsável.
-- O Aurora não tem nenhum, para mostrar o estado vazio. Vale só para o banco local (seed.sql).
BEGIN;
SELECT plan(9);

SELECT is((SELECT count(*) FROM designacoes_responsavel), 2::bigint, 'o seed designa só dois responsáveis');
SELECT is(
  (SELECT count(*) FROM designacoes_responsavel d
   JOIN condominios c ON c.id = d.condominio_id AND c.nome = 'Vista'
   JOIN areas_atendimento a ON a.id = d.area_id AND a.slug = 'eletrica'
   WHERE d.usuario_id = '00000000-0000-0000-0000-0000000000a7'
     AND d.designado_por = '00000000-0000-0000-0000-0000000000a2' AND d.fim_em IS NULL),
  1::bigint, 'a Elétrica do Vista é do prestador, designado pelo síndico do Vista');
SELECT is(
  (SELECT count(*) FROM designacoes_responsavel d
   JOIN condominios c ON c.id = d.condominio_id AND c.nome = 'Vista'
   JOIN areas_atendimento a ON a.id = d.area_id AND a.slug = 'jardinagem-e-areas-externas'
   WHERE d.usuario_id = '00000000-0000-0000-0000-0000000000a1' AND d.fim_em IS NULL),
  1::bigint, 'a Jardinagem do Vista é da moradora');
SELECT is(
  (SELECT count(*) FROM designacoes_responsavel d JOIN condominios c ON c.id = d.condominio_id AND c.nome = 'Aurora'),
  0::bigint, 'o Aurora não tem responsável');

-- o síndico do Vista vê os dois e a Hidráulica sem ninguém
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a2","role":"authenticated"}';
SELECT is(
  (SELECT nome_completo || '/' || papel FROM listar_responsaveis(
     (SELECT id FROM condominios WHERE nome = 'Vista')) WHERE area_slug = 'eletrica'),
  'Paulo Prestador Vista/prestador', 'a listagem do Vista mostra o prestador na Elétrica');
SELECT is(
  (SELECT count(*) FROM listar_responsaveis((SELECT id FROM condominios WHERE nome = 'Vista')) WHERE usuario_id IS NOT NULL),
  2::bigint, 'a listagem do Vista traz os dois responsáveis');
SELECT is(
  (SELECT usuario_id IS NULL FROM listar_responsaveis((SELECT id FROM condominios WHERE nome = 'Vista'))
   WHERE area_slug = 'hidraulica'),
  TRUE, 'a Hidráulica do Vista está sem responsável');

-- o síndico do Aurora vê o Aurora vazio e não consulta o Vista
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a4","role":"authenticated"}';
SELECT is(
  (SELECT count(*) FROM listar_responsaveis((SELECT id FROM condominios WHERE nome = 'Aurora')) WHERE usuario_id IS NOT NULL),
  0::bigint, 'a listagem do Aurora não tem responsável');
SELECT throws_ok(
  $$ SELECT * FROM listar_responsaveis((SELECT id FROM condominios WHERE nome = 'Vista')) $$,
  '42501', NULL, 'o síndico do Aurora não consulta o Vista');
RESET ROLE;

SELECT * FROM finish();
ROLLBACK;
