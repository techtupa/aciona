-- ORB-149: a rejeição impede que o conjunto revisado volte, não o histórico de vínculos.
BEGIN;
SELECT plan(8);
SELECT set_config('teste.vista', id::text, true) FROM condominios WHERE nome = 'Vista';
INSERT INTO auth.users (id) VALUES ('00000000-0000-0000-0000-000000005601');
INSERT INTO vinculos (usuario_id, condominio_id, papel) VALUES
  ('00000000-0000-0000-0000-000000005601', current_setting('teste.vista')::int, 'sindico');
INSERT INTO ocorrencias (id, condominio_id, local, descricao)
SELECT n, current_setting('teste.vista')::int, 'Garagem, vaga ' || n, 'Água no piso da garagem.'
FROM unnest(ARRAY[56360,56361,56362,56366,56367]) n;

SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000005601","role":"authenticated"}';
SELECT set_config('teste.s', sugestao_id::text, true) FROM registrar_sugestao_agrupamento(
  current_setting('teste.vista')::int, ARRAY['AC-56360','AC-56361','AC-56362','AC-56366'],
  'Alagamento na garagem', 'Água na garagem.');
RESET ROLE;
UPDATE ocorrencias SET status = 'resolvida' WHERE id = 56366;
SET LOCAL ROLE authenticated;
SELECT set_config('teste.revisada', to_jsonb(s)::text, true)
FROM sugestoes_pendentes(current_setting('teste.vista')::int) s WHERE id = current_setting('teste.s')::int;
SELECT results_eq($$ SELECT e->>'numero' FROM jsonb_array_elements(current_setting('teste.revisada')::jsonb->'relatos') e ORDER BY 1 $$,
  $$ VALUES ('AC-56360'), ('AC-56361'), ('AC-56362') $$, 'a revisão não inclui o relato resolvido');
SELECT is((SELECT alterado FROM rejeitar_sugestao_agrupamento(current_setting('teste.vista')::int,
  current_setting('teste.s')::int, current_setting('teste.revisada')::jsonb->>'base')), true, 'rejeita a revisão dos três abertos');
SELECT results_eq(
  $$ SELECT ocorrencia_id FROM sugestao_agrupamento_ocorrencias WHERE sugestao_id = current_setting('teste.s')::int ORDER BY ocorrencia_id $$,
  $$ VALUES (56360), (56361), (56362), (56366) $$, 'a rejeição preserva os quatro vínculos históricos');
SELECT is_empty(
  $$ SELECT id FROM sugestoes_pendentes(current_setting('teste.vista')::int) WHERE id = current_setting('teste.s')::int $$,
  'a sugestão rejeitada sai da lista de pendentes do síndico');
SELECT is((SELECT alterado FROM rejeitar_sugestao_agrupamento(current_setting('teste.vista')::int,
  current_setting('teste.s')::int, current_setting('teste.revisada')::jsonb->>'base')), false, 'reenvio da rejeição não muda a decisão');
SELECT results_eq($$ SELECT * FROM registrar_sugestao_agrupamento(current_setting('teste.vista')::int,
  ARRAY['AC-56362','AC-56360','AC-56361'], 'Alagamento na garagem', 'Água na garagem.') $$,
  $$ VALUES (NULL::int, false) $$, 'não registra novamente os três protocolos rejeitados');

-- A comparação também vale para a revisão que resultaria do crescimento de uma pendente.
SELECT is((SELECT alterado FROM registrar_sugestao_agrupamento(current_setting('teste.vista')::int,
  ARRAY['AC-56360','AC-56361','AC-56367'], 'Alagamento na garagem', 'Água na garagem.')), true, 'um conjunto diferente pode ser sugerido');
RESET ROLE;
UPDATE ocorrencias SET status = 'resolvida' WHERE id = 56367;
SET LOCAL ROLE authenticated;
SELECT results_eq($$ SELECT * FROM registrar_sugestao_agrupamento(current_setting('teste.vista')::int,
  ARRAY['AC-56361','AC-56362'], 'Alagamento na garagem', 'Água na garagem.') $$,
  $$ VALUES (NULL::int, false) $$, 'não recria o conjunto rejeitado ao ampliar uma pendente com vínculo resolvido');

SELECT * FROM finish();
ROLLBACK;
