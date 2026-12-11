-- ORB-149: a última lista revisada é exatamente o conjunto que vira incidente.

BEGIN;
SELECT plan(15);
SELECT set_config('teste.vista', id::text, true) FROM condominios WHERE nome = 'Vista';
INSERT INTO auth.users (id) VALUES ('00000000-0000-0000-0000-000000005501');
INSERT INTO vinculos (usuario_id, condominio_id, papel) VALUES
  ('00000000-0000-0000-0000-000000005501', current_setting('teste.vista')::int, 'sindico');
INSERT INTO ocorrencias (id, condominio_id, local, descricao)
SELECT n, current_setting('teste.vista')::int, 'Garagem, vaga ' || n, 'Água no piso da garagem.'
FROM unnest(ARRAY[55360,55361,55362,55366]) n;
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000005501","role":"authenticated"}';
SELECT set_config('teste.s', sugestao_id::text, true) FROM registrar_sugestao_agrupamento(
  current_setting('teste.vista')::int, ARRAY['AC-55360','AC-55361','AC-55362'], 'Alagamento na garagem', 'Água na garagem.');
SELECT * FROM registrar_sugestao_agrupamento(current_setting('teste.vista')::int, ARRAY['AC-55362','AC-55366'],
  'Alagamento na garagem', 'Dois relatos. Pelo menos um não está em sugestão pendente.');
CREATE TEMP VIEW revisao AS SELECT * FROM sugestoes_pendentes(current_setting('teste.vista')::int)
WHERE id = current_setting('teste.s')::int;
SELECT is((SELECT motivo FROM revisao), 'Os 4 relatos indicam Garagem como local.', 'o motivo descreve o conjunto ampliado, não a regra do modelo');
SELECT set_config('teste.antiga', base, true) FROM revisao;
RESET ROLE;
UPDATE ocorrencias SET status = 'resolvida' WHERE id = 55366;
SET LOCAL ROLE authenticated;
SELECT throws_ok(format('SELECT * FROM confirmar_sugestao_agrupamento(%s,%s,%L)',
  current_setting('teste.vista'), current_setting('teste.s'), current_setting('teste.antiga')),
  '23505', 'A sugestão mudou. Atualize e revise de novo.', 'recusa a revisão anterior à resolução');
SELECT is_empty('SELECT id FROM incidentes WHERE sugestao_id = current_setting(''teste.s'')::int', 'sem incidente antes da nova decisão');
SELECT is_empty('SELECT ocorrencia_id FROM incidente_ocorrencias WHERE ocorrencia_id BETWEEN 55360 AND 55366', 'sem vínculos parciais');
-- Uma aba aberta antes da migração podia ter visto quatro relatos, inclusive o resolvido.
SELECT isnt((SELECT base FROM revisao),
  (SELECT md5(jsonb_agg(jsonb_build_array(o.id, o.status, NULL, base_do_relato(o.id)) ORDER BY o.id)::text)
   FROM ocorrencias o WHERE o.id IN (55360,55361,55362,55366)), 'a base antiga não autoriza um conjunto diferente');
SELECT set_config('teste.revisada', to_jsonb(r)::text, true) FROM revisao r;
SELECT results_eq($$ SELECT e->>'numero' FROM jsonb_array_elements(current_setting('teste.revisada')::jsonb->'relatos') e ORDER BY 1 $$,
  $$ VALUES ('AC-55360'), ('AC-55361'), ('AC-55362') $$, 'revisão mostra só os três abertos');
SELECT is(current_setting('teste.revisada')::jsonb->>'motivo', 'Os 3 relatos indicam Garagem como local.', 'motivo recalculado na releitura');
-- Falha no meio da confirmação, depois do INSERT do incidente e antes do fim da RPC.
RESET ROLE;
CREATE FUNCTION pg_temp.falha_de_vinculo() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Falha simulada na gravação do vínculo.';
END;
$$;
CREATE TRIGGER teste_interromper_confirmacao BEFORE INSERT ON incidente_ocorrencias
FOR EACH ROW EXECUTE FUNCTION pg_temp.falha_de_vinculo();
SET LOCAL ROLE authenticated;
SELECT throws_ok(format('SELECT * FROM confirmar_sugestao_agrupamento(%s,%s,%L)', current_setting('teste.vista'),
  current_setting('teste.s'), current_setting('teste.revisada')::jsonb->>'base'),
  'P0001', 'Falha simulada na gravação do vínculo.', 'simula falha após iniciar a escrita');
SELECT is_empty('SELECT id FROM incidentes WHERE sugestao_id = current_setting(''teste.s'')::int', 'falha não deixa incidente');
SELECT is_empty('SELECT ocorrencia_id FROM incidente_ocorrencias WHERE ocorrencia_id BETWEEN 55360 AND 55366', 'falha não deixa vínculo');
SELECT is((SELECT base FROM revisao), current_setting('teste.revisada')::jsonb->>'base', 'sugestão continua disponível para revisão');
RESET ROLE;
DROP TRIGGER teste_interromper_confirmacao ON incidente_ocorrencias;
SET LOCAL ROLE authenticated;
SELECT set_config('teste.incidente', incidente->>'id', true) FROM confirmar_sugestao_agrupamento(current_setting('teste.vista')::int,
  current_setting('teste.s')::int, current_setting('teste.revisada')::jsonb->>'base');
SELECT is((SELECT motivo FROM incidentes WHERE id = current_setting('teste.incidente')::int), current_setting('teste.revisada')::jsonb->>'motivo', 'incidente preserva o motivo revisado');
SELECT results_eq($$ SELECT formatar_numero(ocorrencia_id) FROM incidente_ocorrencias WHERE incidente_id = current_setting('teste.incidente')::int ORDER BY 1 $$,
  $$ SELECT e->>'numero' FROM jsonb_array_elements(current_setting('teste.revisada')::jsonb->'relatos') e ORDER BY 1 $$, 'vínculos iguais à revisão');
SELECT is_empty('SELECT ocorrencia_id FROM incidente_ocorrencias WHERE ocorrencia_id = 55366', 'não vincula o resolvido');
SELECT is((SELECT alterado FROM confirmar_sugestao_agrupamento(current_setting('teste.vista')::int,
  current_setting('teste.s')::int, current_setting('teste.revisada')::jsonb->>'base')), false, 'reenvio sem novo incidente');
SELECT * FROM finish();
ROLLBACK;
