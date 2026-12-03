-- ORB-57: definir_responsavel. O síndico do condomínio, com a conta ativa, associa ou substitui o responsável
-- de uma área. O pedido traz o que o cliente viu (designacao_atual_id) e o banco recusa se mudou (23505).
-- Só quem tem a área ativa no vínculo daquele condomínio é elegível. Nada disso toca nas ocorrências.
BEGIN;
SELECT plan(43);

-- as áreas associadas pelo seed ficam fora: este teste controla exatamente quem é elegível
DELETE FROM vinculos_areas;

-- as designações do seed ficam fora: este teste controla exatamente quem é responsável
-- (o gatilho do histórico barra o DELETE, então ele sai de cena só dentro desta transação, que termina em ROLLBACK)
ALTER TABLE designacoes_responsavel DISABLE TRIGGER trg_designacoes_responsavel_historico;
DELETE FROM designacoes_responsavel;
ALTER TABLE designacoes_responsavel ENABLE TRIGGER trg_designacoes_responsavel_historico;
SELECT set_config('teste.ocorrencias',
  (SELECT md5(coalesce(string_agg(o::text, '|' ORDER BY o.id), '')) FROM ocorrencias o), TRUE);

SELECT has_function('public', 'definir_responsavel', ARRAY['integer', 'integer', 'uuid', 'integer'],
  'definir_responsavel existe');
SELECT is_definer('public', 'definir_responsavel', ARRAY['integer', 'integer', 'uuid', 'integer'],
  'é SECURITY DEFINER');
SELECT volatility_is('public', 'definir_responsavel', ARRAY['integer', 'integer', 'uuid', 'integer'], 'volatile',
  'é VOLATILE: grava');
SELECT is(
  (SELECT proconfig FROM pg_proc
   WHERE oid = 'public.definir_responsavel(integer,integer,uuid,integer)'::regprocedure),
  ARRAY['search_path=""'],
  'o search_path é vazio'
);
SELECT is(has_function_privilege('authenticated', 'public.definir_responsavel(integer,integer,uuid,integer)', 'EXECUTE'),
  TRUE, 'quem está logado executa');
SELECT is(has_function_privilege('anon', 'public.definir_responsavel(integer,integer,uuid,integer)', 'EXECUTE'),
  FALSE, 'anon não executa (nem por PUBLIC)');
SELECT is(
  pg_get_function_result('public.definir_responsavel(integer,integer,uuid,integer)'::regprocedure),
  'TABLE(designacao_id integer, usuario_id uuid, nome_completo text, papel text, desde timestamp with time zone, designado_por uuid, designado_por_nome text, alterado boolean)',
  'devolve a designação com nome, papel, autor e se houve mudança: nunca telefone nem e-mail'
);

-- Vista: Sérgio (síndico), Sandra (síndica banida), Ana (prestadora: Elétrica, Hidráulica, Elevadores),
-- Bruno (prestador: Elétrica, Elevadores), Carla (moradora banida: Jardinagem), Dora (moradora sem área).
-- Aurora: Tânia (síndica), Elisa (prestadora: Elétrica). Ulisses é síndico dos dois. Zé não tem vínculo.
INSERT INTO auth.users (id, banned_until) VALUES
  ('00000000-0000-0000-0000-000000002701', NULL),                      -- Sérgio
  ('00000000-0000-0000-0000-000000002702', now() + interval '1 day'),  -- Sandra, bloqueada
  ('00000000-0000-0000-0000-000000002703', NULL),                      -- Tânia
  ('00000000-0000-0000-0000-000000002704', NULL),                      -- Ulisses
  ('00000000-0000-0000-0000-000000002705', NULL),                      -- Ana
  ('00000000-0000-0000-0000-000000002706', NULL),                      -- Bruno
  ('00000000-0000-0000-0000-000000002707', now() + interval '1 day'),  -- Carla, bloqueada
  ('00000000-0000-0000-0000-000000002708', NULL),                      -- Dora
  ('00000000-0000-0000-0000-000000002709', NULL),                      -- Elisa
  ('00000000-0000-0000-0000-000000002710', NULL);                      -- Zé
SELECT set_config('teste.vista', id::text, TRUE) FROM condominios WHERE nome = 'Vista';
SELECT set_config('teste.aurora', id::text, TRUE) FROM condominios WHERE nome = 'Aurora';
SELECT set_config('teste.eletrica', id::text, TRUE) FROM areas_atendimento WHERE slug = 'eletrica';
SELECT set_config('teste.hidraulica', id::text, TRUE) FROM areas_atendimento WHERE slug = 'hidraulica';
SELECT set_config('teste.elevadores', id::text, TRUE) FROM areas_atendimento WHERE slug = 'elevadores';
SELECT set_config('teste.jardinagem', id::text, TRUE) FROM areas_atendimento WHERE slug = 'jardinagem-e-areas-externas';
INSERT INTO perfis (id, nome_completo) VALUES
  ('00000000-0000-0000-0000-000000002701', 'Sérgio Síndico'),
  ('00000000-0000-0000-0000-000000002705', 'Ana Prestadora'),
  ('00000000-0000-0000-0000-000000002706', 'Bruno Prestador'),
  ('00000000-0000-0000-0000-000000002707', 'Carla Moradora'),
  ('00000000-0000-0000-0000-000000002709', 'Elisa Prestadora');
INSERT INTO vinculos (usuario_id, condominio_id, papel) VALUES
  ('00000000-0000-0000-0000-000000002701', current_setting('teste.vista')::int, 'sindico'),
  ('00000000-0000-0000-0000-000000002702', current_setting('teste.vista')::int, 'sindico'),
  ('00000000-0000-0000-0000-000000002703', current_setting('teste.aurora')::int, 'sindico'),
  ('00000000-0000-0000-0000-000000002704', current_setting('teste.vista')::int, 'sindico'),
  ('00000000-0000-0000-0000-000000002704', current_setting('teste.aurora')::int, 'sindico'),
  ('00000000-0000-0000-0000-000000002705', current_setting('teste.vista')::int, 'prestador'),
  ('00000000-0000-0000-0000-000000002706', current_setting('teste.vista')::int, 'prestador'),
  ('00000000-0000-0000-0000-000000002707', current_setting('teste.vista')::int, 'morador'),
  ('00000000-0000-0000-0000-000000002708', current_setting('teste.vista')::int, 'morador'),
  ('00000000-0000-0000-0000-000000002709', current_setting('teste.aurora')::int, 'prestador');
INSERT INTO vinculos_areas (usuario_id, condominio_id, area_id) VALUES
  ('00000000-0000-0000-0000-000000002705', current_setting('teste.vista')::int, current_setting('teste.eletrica')::int),
  ('00000000-0000-0000-0000-000000002705', current_setting('teste.vista')::int, current_setting('teste.hidraulica')::int),
  ('00000000-0000-0000-0000-000000002705', current_setting('teste.vista')::int, current_setting('teste.elevadores')::int),
  ('00000000-0000-0000-0000-000000002706', current_setting('teste.vista')::int, current_setting('teste.eletrica')::int),
  ('00000000-0000-0000-0000-000000002706', current_setting('teste.vista')::int, current_setting('teste.elevadores')::int),
  ('00000000-0000-0000-0000-000000002707', current_setting('teste.vista')::int, current_setting('teste.jardinagem')::int),
  ('00000000-0000-0000-0000-000000002709', current_setting('teste.aurora')::int, current_setting('teste.eletrica')::int);

-- Sérgio associa a Ana à Elétrica do Vista
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000002701","role":"authenticated"}';
SELECT is(
  (SELECT alterado FROM definir_responsavel(current_setting('teste.vista')::int, current_setting('teste.eletrica')::int,
     '00000000-0000-0000-0000-000000002705', NULL)),
  TRUE, 'associar a primeira vez muda');
SELECT is(
  (SELECT alterado FROM definir_responsavel(current_setting('teste.vista')::int, current_setting('teste.eletrica')::int,
     '00000000-0000-0000-0000-000000002705', NULL)),
  FALSE, 'repetir o mesmo pedido não muda nada');
SELECT is(
  (SELECT nome_completo || '/' || papel || '/' || designado_por_nome
   FROM definir_responsavel(current_setting('teste.vista')::int, current_setting('teste.eletrica')::int,
     '00000000-0000-0000-0000-000000002705', NULL)),
  'Ana Prestadora/prestador/Sérgio Síndico',
  'a resposta traz o nome, o papel no condomínio e quem designou');
RESET ROLE;
SELECT is(
  (SELECT count(*) FROM designacoes_responsavel
   WHERE condominio_id = current_setting('teste.vista')::int AND area_id = current_setting('teste.eletrica')::int),
  1::bigint, 'repetir não duplica: uma linha só');
SELECT is(
  (SELECT count(*) FROM designacoes_responsavel
   WHERE condominio_id = current_setting('teste.vista')::int AND area_id = current_setting('teste.eletrica')::int
     AND fim_em IS NULL AND usuario_id = '00000000-0000-0000-0000-000000002705'
     AND designado_por = '00000000-0000-0000-0000-000000002701'),
  1::bigint, 'aberta, da Ana, designada pelo Sérgio');
SELECT set_config('teste.d_ana', id::text, TRUE) FROM designacoes_responsavel
WHERE condominio_id = current_setting('teste.vista')::int AND area_id = current_setting('teste.eletrica')::int;

-- associar achando que a área está vazia, ou com a versão errada, é conflito
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000002701","role":"authenticated"}';
SELECT throws_ok(
  $$ SELECT * FROM definir_responsavel(current_setting('teste.vista')::int, current_setting('teste.eletrica')::int,
       '00000000-0000-0000-0000-000000002706', NULL) $$,
  '23505', NULL, 'associar a outra pessoa sem ter visto o responsável atual é conflito');
SELECT throws_ok(
  $$ SELECT * FROM definir_responsavel(current_setting('teste.vista')::int, current_setting('teste.eletrica')::int,
       '00000000-0000-0000-0000-000000002706', 999999) $$,
  '23505', NULL, 'substituir com uma versão que não existe é conflito');

-- substituir: a Ana sai e o Bruno entra
SELECT is(
  (SELECT alterado FROM definir_responsavel(current_setting('teste.vista')::int, current_setting('teste.eletrica')::int,
     '00000000-0000-0000-0000-000000002706', current_setting('teste.d_ana')::int)),
  TRUE, 'substituir com a versão certa muda');
RESET ROLE;
SELECT is(
  (SELECT count(*) FROM designacoes_responsavel
   WHERE condominio_id = current_setting('teste.vista')::int AND area_id = current_setting('teste.eletrica')::int),
  2::bigint, 'o histórico guarda a Ana e o Bruno');
SELECT is(
  (SELECT count(*) FROM designacoes_responsavel d
   WHERE d.id = current_setting('teste.d_ana')::int AND d.fim_motivo = 'substituida'
     AND d.encerrado_por = '00000000-0000-0000-0000-000000002701'
     AND d.fim_em = (SELECT n.inicio_em FROM designacoes_responsavel n
                     WHERE n.condominio_id = d.condominio_id AND n.area_id = d.area_id AND n.fim_em IS NULL)),
  1::bigint, 'a da Ana fecha como substituída, por quem trocou, no instante em que a do Bruno começa');
SELECT is(
  (SELECT count(*) FROM designacoes_responsavel
   WHERE condominio_id = current_setting('teste.vista')::int AND area_id = current_setting('teste.eletrica')::int
     AND fim_em IS NULL AND usuario_id = '00000000-0000-0000-0000-000000002706'
     AND designado_por = '00000000-0000-0000-0000-000000002701'),
  1::bigint, 'a aberta é a do Bruno, designada pelo Sérgio');

SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000002701","role":"authenticated"}';
SELECT is(
  (SELECT alterado FROM definir_responsavel(current_setting('teste.vista')::int, current_setting('teste.eletrica')::int,
     '00000000-0000-0000-0000-000000002706', current_setting('teste.d_ana')::int)),
  FALSE, 'repetir a substituição (clique duplo, nova tentativa) não muda nada');
RESET ROLE;
SELECT is(
  (SELECT count(*) FROM designacoes_responsavel
   WHERE condominio_id = current_setting('teste.vista')::int AND area_id = current_setting('teste.eletrica')::int),
  2::bigint, 'repetir a substituição não acrescenta linha');

SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000002701","role":"authenticated"}';
SELECT throws_ok(
  $$ SELECT * FROM definir_responsavel(current_setting('teste.vista')::int, current_setting('teste.eletrica')::int,
       '00000000-0000-0000-0000-000000002705', current_setting('teste.d_ana')::int) $$,
  '23505', NULL, 'trocar de volta com a versão antiga, que já foi substituída, é conflito');
RESET ROLE;
SELECT is(
  (SELECT count(*) FROM designacoes_responsavel
   WHERE condominio_id = current_setting('teste.vista')::int AND area_id = current_setting('teste.eletrica')::int
     AND fim_em IS NULL AND usuario_id = '00000000-0000-0000-0000-000000002706'),
  1::bigint, 'o conflito não muda o responsável: continua o Bruno');

-- uma pessoa em mais de uma área
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000002701","role":"authenticated"}';
SELECT is(
  (SELECT alterado FROM definir_responsavel(current_setting('teste.vista')::int, current_setting('teste.elevadores')::int,
     '00000000-0000-0000-0000-000000002706', NULL)),
  TRUE, 'a mesma pessoa responde por outra área');
RESET ROLE;
SELECT is(
  (SELECT count(*) FROM designacoes_responsavel
   WHERE usuario_id = '00000000-0000-0000-0000-000000002706' AND fim_em IS NULL),
  2::bigint, 'o Bruno tem duas áreas abertas');
SELECT set_config('teste.d_elev', id::text, TRUE) FROM designacoes_responsavel
WHERE condominio_id = current_setting('teste.vista')::int AND area_id = current_setting('teste.elevadores')::int;

-- quem não é elegível para a área não é aceito, e o motivo é o mesmo para qualquer um
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000002701","role":"authenticated"}';
SELECT throws_ok(
  $$ SELECT * FROM definir_responsavel(current_setting('teste.vista')::int, current_setting('teste.hidraulica')::int,
       '00000000-0000-0000-0000-000000002708', NULL) $$,
  '22023', NULL, 'quem não tem área nenhuma não é aceito');
SELECT throws_ok(
  $$ SELECT * FROM definir_responsavel(current_setting('teste.vista')::int, current_setting('teste.jardinagem')::int,
       '00000000-0000-0000-0000-000000002705', NULL) $$,
  '22023', NULL, 'quem tem outras áreas, mas não esta, não é aceito');
SELECT throws_ok(
  $$ SELECT * FROM definir_responsavel(current_setting('teste.vista')::int, current_setting('teste.eletrica')::int,
       '00000000-0000-0000-0000-000000002709', current_setting('teste.d_ana')::int) $$,
  '22023', NULL, 'quem só atende em outro condomínio não é aceito');
SELECT throws_ok(
  $$ SELECT * FROM definir_responsavel(current_setting('teste.vista')::int, current_setting('teste.eletrica')::int,
       '00000000-0000-0000-0000-000000002799', NULL) $$,
  '22023', NULL, 'pessoa que não existe não é aceita');
SELECT throws_ok(
  $$ SELECT * FROM definir_responsavel(current_setting('teste.vista')::int, current_setting('teste.eletrica')::int,
       NULL, NULL) $$,
  '22023', NULL, 'sem pessoa não é aceito');

-- conta bloqueada pode ser escolhida: a designação não concede acesso
SELECT is(
  (SELECT alterado FROM definir_responsavel(current_setting('teste.vista')::int, current_setting('teste.jardinagem')::int,
     '00000000-0000-0000-0000-000000002707', NULL)),
  TRUE, 'a moradora com a conta bloqueada pode ser a responsável');

-- área que não existe
SELECT throws_ok(
  $$ SELECT * FROM definir_responsavel(current_setting('teste.vista')::int, 999999,
       '00000000-0000-0000-0000-000000002705', NULL) $$,
  'P0002', NULL, 'área que não existe é recusada');

-- área inativa: nada novo, e a designação que já existe fica como está
RESET ROLE;
UPDATE areas_atendimento SET ativo = FALSE WHERE id = current_setting('teste.elevadores')::int;
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000002701","role":"authenticated"}';
SELECT throws_ok(
  $$ SELECT * FROM definir_responsavel(current_setting('teste.vista')::int, current_setting('teste.elevadores')::int,
       '00000000-0000-0000-0000-000000002705', current_setting('teste.d_elev')::int) $$,
  '23514', NULL, 'área inativa não aceita responsável, nem em substituição');
RESET ROLE;
SELECT is(
  (SELECT count(*) FROM designacoes_responsavel
   WHERE id = current_setting('teste.d_elev')::int AND fim_em IS NULL),
  1::bigint, 'inativar a área não fecha nem apaga a designação aberta');

-- quem não é síndico do condomínio, ou está com a conta bloqueada, não define nada
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000002708","role":"authenticated"}';
SELECT throws_ok(
  $$ SELECT * FROM definir_responsavel(current_setting('teste.vista')::int, current_setting('teste.hidraulica')::int,
       '00000000-0000-0000-0000-000000002705', NULL) $$,
  '42501', NULL, 'morador recusado');
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000002705","role":"authenticated"}';
SELECT throws_ok(
  $$ SELECT * FROM definir_responsavel(current_setting('teste.vista')::int, current_setting('teste.hidraulica')::int,
       '00000000-0000-0000-0000-000000002705', NULL) $$,
  '42501', NULL, 'prestador recusado, mesmo escolhendo a si mesmo');
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000002703","role":"authenticated"}';
SELECT throws_ok(
  $$ SELECT * FROM definir_responsavel(current_setting('teste.vista')::int, current_setting('teste.hidraulica')::int,
       '00000000-0000-0000-0000-000000002705', NULL) $$,
  '42501', NULL, 'síndica de outro condomínio recusada');
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000002702","role":"authenticated"}';
SELECT throws_ok(
  $$ SELECT * FROM definir_responsavel(current_setting('teste.vista')::int, current_setting('teste.hidraulica')::int,
       '00000000-0000-0000-0000-000000002705', NULL) $$,
  '42501', NULL, 'síndica com a conta bloqueada recusada');
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000002710","role":"authenticated"}';
SELECT throws_ok(
  $$ SELECT * FROM definir_responsavel(current_setting('teste.vista')::int, current_setting('teste.hidraulica')::int,
       '00000000-0000-0000-0000-000000002705', NULL) $$,
  '42501', NULL, 'quem não tem vínculo recusado');
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000002701","role":"authenticated"}';
SELECT throws_ok(
  $$ SELECT * FROM definir_responsavel(999999, current_setting('teste.hidraulica')::int,
       '00000000-0000-0000-0000-000000002705', NULL) $$,
  '42501', NULL, 'condomínio que não existe é recusado como quem não é síndico');

-- isolamento: a síndica do Aurora define lá, e o síndico dos dois define no Vista sem mexer no Aurora
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000002703","role":"authenticated"}';
SELECT is(
  (SELECT alterado FROM definir_responsavel(current_setting('teste.aurora')::int, current_setting('teste.eletrica')::int,
     '00000000-0000-0000-0000-000000002709', NULL)),
  TRUE, 'a síndica do Aurora define o responsável do Aurora');
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000002704","role":"authenticated"}';
SELECT is(
  (SELECT alterado FROM definir_responsavel(current_setting('teste.vista')::int, current_setting('teste.hidraulica')::int,
     '00000000-0000-0000-0000-000000002705', NULL)),
  TRUE, 'o síndico dos dois define no Vista');
RESET ROLE;
SELECT is(
  (SELECT count(*) FROM designacoes_responsavel
   WHERE condominio_id = current_setting('teste.aurora')::int AND fim_em IS NULL
     AND usuario_id = '00000000-0000-0000-0000-000000002709'),
  1::bigint, 'o Aurora continua como estava');

-- as ocorrências não mudaram
SELECT is(
  (SELECT md5(coalesce(string_agg(o::text, '|' ORDER BY o.id), '')) FROM ocorrencias o),
  current_setting('teste.ocorrencias'),
  'nenhuma ocorrência mudou');

SELECT * FROM finish();
ROLLBACK;
