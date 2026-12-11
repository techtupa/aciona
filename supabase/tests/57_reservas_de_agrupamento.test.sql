-- ORB-149: dois grupos que perderam a revisão não impedem uma nova proposta entre os sobreviventes.
BEGIN;
SELECT plan(6);
SELECT set_config('teste.vista', id::text, true) FROM condominios WHERE nome = 'Vista';
INSERT INTO auth.users (id) VALUES ('00000000-0000-0000-0000-000000005701');
INSERT INTO vinculos (usuario_id, condominio_id, papel) VALUES
  ('00000000-0000-0000-0000-000000005701', current_setting('teste.vista')::int, 'sindico');
INSERT INTO ocorrencias (id, condominio_id, local, descricao)
SELECT n, current_setting('teste.vista')::int, 'Garagem', 'Água no piso.' FROM generate_series(57001,57004) n;
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000005701","role":"authenticated"}';
SELECT set_config('teste.a', sugestao_id::text, true) FROM registrar_sugestao_agrupamento(
  current_setting('teste.vista')::int, ARRAY['AC-57001','AC-57002'], 'Primeiro par', 'Água no piso.');
SELECT set_config('teste.b', sugestao_id::text, true) FROM registrar_sugestao_agrupamento(
  current_setting('teste.vista')::int, ARRAY['AC-57003','AC-57004'], 'Segundo par', 'Água no piso.');
CREATE TEMP VIEW reservas AS SELECT numero, em_sugestao_pendente FROM candidatos_agrupamento(current_setting('teste.vista')::int)
WHERE numero IN ('AC-57001','AC-57003') ORDER BY numero;
SELECT results_eq('TABLE reservas', $$ VALUES ('AC-57001', true), ('AC-57003', true) $$, 'os pares válidos reservam os relatos');
RESET ROLE;
UPDATE ocorrencias SET status = 'resolvida' WHERE id IN (57002,57004);
SET LOCAL ROLE authenticated;
SELECT is_empty($$ SELECT id FROM sugestoes_pendentes(current_setting('teste.vista')::int)
  WHERE id IN (current_setting('teste.a')::int, current_setting('teste.b')::int) $$, 'nenhum dos pares antigos tem revisão');
SELECT results_eq('TABLE reservas', $$ VALUES ('AC-57001', false), ('AC-57003', false) $$, 'ambos os sobreviventes ficam disponíveis');
SELECT is((SELECT alterado FROM registrar_sugestao_agrupamento(current_setting('teste.vista')::int,
  ARRAY['AC-57001','AC-57003'], 'Novo par', 'Água no piso.')), true, 'registra o novo par');
SELECT results_eq($$ SELECT e->>'numero' FROM sugestoes_pendentes(current_setting('teste.vista')::int) s,
  jsonb_array_elements(s.relatos) e WHERE s.titulo = 'Novo par' ORDER BY 1 $$,
  $$ VALUES ('AC-57001'), ('AC-57003') $$, 'a nova revisão contém só os dois sobreviventes');
SELECT results_eq('TABLE reservas', $$ VALUES ('AC-57001', true), ('AC-57003', true) $$, 'o novo par volta a reservar os relatos');
SELECT * FROM finish();
ROLLBACK;
