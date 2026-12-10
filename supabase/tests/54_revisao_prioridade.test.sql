-- ORB-135: revisão de prioridade dos relatos avulsos, prioridade vigente, ordenação da fila e histórico.
BEGIN;
SELECT plan(77);

-- 1. Assinaturas, segurança e privilégios
SELECT has_function('public', 'prioridade_vigente_da_ocorrencia', ARRAY['integer'],
  'prioridade_vigente_da_ocorrencia existe');
SELECT is_definer('public', 'prioridade_vigente_da_ocorrencia', ARRAY['integer'],
  'prioridade_vigente_da_ocorrencia é SECURITY DEFINER');
SELECT volatility_is('public', 'prioridade_vigente_da_ocorrencia', ARRAY['integer'], 'stable',
  'prioridade_vigente_da_ocorrencia é STABLE');
SELECT is(
  (SELECT proconfig FROM pg_proc WHERE oid = 'public.prioridade_vigente_da_ocorrencia(integer)'::regprocedure),
  ARRAY['search_path=""'],
  'prioridade_vigente_da_ocorrencia tem search_path vazio');
SELECT is(has_function_privilege('authenticated', 'public.prioridade_vigente_da_ocorrencia(integer)', 'EXECUTE'), TRUE,
  'authenticated executa prioridade_vigente_da_ocorrencia');
SELECT is(has_function_privilege('anon', 'public.prioridade_vigente_da_ocorrencia(integer)', 'EXECUTE'), FALSE,
  'anon não executa prioridade_vigente_da_ocorrencia');

SELECT has_function('public', 'revisar_prioridade', ARRAY['text', 'text', 'text', 'integer'],
  'revisar_prioridade existe');
SELECT is_definer('public', 'revisar_prioridade', ARRAY['text', 'text', 'text', 'integer'],
  'revisar_prioridade é SECURITY DEFINER');
SELECT volatility_is('public', 'revisar_prioridade', ARRAY['text', 'text', 'text', 'integer'], 'volatile',
  'revisar_prioridade é VOLATILE');
SELECT is(
  (SELECT proconfig FROM pg_proc WHERE oid = 'public.revisar_prioridade(text,text,text,integer)'::regprocedure),
  ARRAY['search_path=""'],
  'revisar_prioridade tem search_path vazio');
SELECT is(has_function_privilege('authenticated', 'public.revisar_prioridade(text,text,text,integer)', 'EXECUTE'), TRUE,
  'authenticated executa revisar_prioridade');
SELECT is(has_function_privilege('anon', 'public.revisar_prioridade(text,text,text,integer)', 'EXECUTE'), FALSE,
  'anon não executa revisar_prioridade');

-- Usuários de teste:
-- Vista: Sérgio (síndico), Otávio (síndico que sai do Auth), Sofia (síndica sem perfil), Sandra (síndica bloqueada),
--        Marta (moradora autora), Inácio (outro morador), Pedro (prestador). Aurora: Tânia (síndica).
INSERT INTO auth.users (id, banned_until) VALUES
  ('00000000-0000-0000-0000-000000005201', NULL),
  ('00000000-0000-0000-0000-000000005202', NULL),
  ('00000000-0000-0000-0000-000000005203', NULL),
  ('00000000-0000-0000-0000-000000005204', now() + interval '1 day'),
  ('00000000-0000-0000-0000-000000005205', NULL),
  ('00000000-0000-0000-0000-000000005206', NULL),
  ('00000000-0000-0000-0000-000000005207', NULL),
  ('00000000-0000-0000-0000-000000005208', NULL);
SELECT set_config('teste.vista', id::text, TRUE) FROM condominios WHERE nome = 'Vista';
SELECT set_config('teste.aurora', id::text, TRUE) FROM condominios WHERE nome = 'Aurora';
INSERT INTO perfis (id, nome_completo) VALUES
  ('00000000-0000-0000-0000-000000005201', 'Sérgio Síndico'),
  ('00000000-0000-0000-0000-000000005202', 'Otávio Síndico'),
  ('00000000-0000-0000-0000-000000005205', 'Marta Moradora');
INSERT INTO vinculos (usuario_id, condominio_id, papel) VALUES
  ('00000000-0000-0000-0000-000000005201', current_setting('teste.vista')::int, 'sindico'),
  ('00000000-0000-0000-0000-000000005202', current_setting('teste.vista')::int, 'sindico'),
  ('00000000-0000-0000-0000-000000005203', current_setting('teste.vista')::int, 'sindico'),
  ('00000000-0000-0000-0000-000000005204', current_setting('teste.vista')::int, 'sindico'),
  ('00000000-0000-0000-0000-000000005205', current_setting('teste.vista')::int, 'morador'),
  ('00000000-0000-0000-0000-000000005206', current_setting('teste.vista')::int, 'morador'),
  ('00000000-0000-0000-0000-000000005207', current_setting('teste.vista')::int, 'prestador'),
  ('00000000-0000-0000-0000-000000005208', current_setting('teste.aurora')::int, 'sindico');

-- 2. Restrições e imutabilidade em eventos_ocorrencia
WITH nova AS (
  INSERT INTO ocorrencias (condominio_id, local, descricao, criado_por)
  VALUES (current_setting('teste.vista')::int, 'Hall', 'Teste de restrições', '00000000-0000-0000-0000-000000005205')
  RETURNING id)
SELECT set_config('teste.chk', id::text, TRUE) FROM nova;

SELECT throws_ok(
  $$ INSERT INTO eventos_ocorrencia (ocorrencia_id, tipo, autor_id, nota)
     VALUES (current_setting('teste.chk')::int, 'prioridade', '00000000-0000-0000-0000-000000005201', 'Motivo.') $$,
  '23514', NULL, 'evento prioridade exige prioridade_nova');
SELECT throws_ok(
  $$ INSERT INTO eventos_ocorrencia (ocorrencia_id, tipo, autor_id, nota, prioridade_nova)
     VALUES (current_setting('teste.chk')::int, 'prioridade', '00000000-0000-0000-0000-000000005201', 'Motivo.', 'revisao_humana') $$,
  '23514', NULL, 'prioridade_nova não aceita revisao_humana');
SELECT throws_ok(
  $$ INSERT INTO eventos_ocorrencia (ocorrencia_id, tipo, autor_id, nota, prioridade_anterior, prioridade_nova)
     VALUES (current_setting('teste.chk')::int, 'prioridade', '00000000-0000-0000-0000-000000005201', 'Motivo.', 'revisao_humana', 'alta') $$,
  '23514', NULL, 'prioridade_anterior não aceita revisao_humana');
SELECT throws_ok(
  $$ INSERT INTO eventos_ocorrencia (ocorrencia_id, tipo, autor_id, prioridade_nova)
     VALUES (current_setting('teste.chk')::int, 'prioridade', '00000000-0000-0000-0000-000000005201', 'alta') $$,
  '23514', NULL, 'evento prioridade exige justificativa (nota)');
SELECT throws_ok(
  $$ INSERT INTO eventos_ocorrencia (ocorrencia_id, tipo, autor_id, responsavel_id, nota, prioridade_nova)
     VALUES (current_setting('teste.chk')::int, 'prioridade', '00000000-0000-0000-0000-000000005201',
             '00000000-0000-0000-0000-000000005201', 'Motivo.', 'alta') $$,
  '23514', NULL, 'evento prioridade não tem responsável');
SELECT throws_ok(
  $$ INSERT INTO eventos_ocorrencia (ocorrencia_id, tipo, autor_id, nota, prioridade_nova)
     VALUES (current_setting('teste.chk')::int, 'prioridade', '00000000-0000-0000-0000-000000005201', ' Motivo.', 'alta') $$,
  '23514', NULL, 'justificativa não começa com espaço');
SELECT throws_ok(
  $$ INSERT INTO eventos_ocorrencia (ocorrencia_id, tipo, autor_id, nota, prioridade_nova)
     VALUES (current_setting('teste.chk')::int, 'prioridade', '00000000-0000-0000-0000-000000005201', repeat('a', 1001), 'alta') $$,
  '23514', NULL, 'justificativa tem no máximo 1000 caracteres');
SELECT throws_ok(
  $$ INSERT INTO eventos_ocorrencia (ocorrencia_id, tipo, autor_id, responsavel_id, prioridade_nova)
     VALUES (current_setting('teste.chk')::int, 'encaminhamento', '00000000-0000-0000-0000-000000005201',
             '00000000-0000-0000-0000-000000005201', 'alta') $$,
  '23514', NULL, 'encaminhamento não aceita prioridade_nova');
SELECT throws_ok(
  $$ INSERT INTO eventos_ocorrencia (ocorrencia_id, tipo, autor_id, nota, prioridade_anterior)
     VALUES (current_setting('teste.chk')::int, 'conclusao', '00000000-0000-0000-0000-000000005201', 'Feito.', 'baixa') $$,
  '23514', NULL, 'conclusão não aceita prioridade_anterior');

SELECT lives_ok(
  $$ INSERT INTO eventos_ocorrencia (ocorrencia_id, tipo, autor_id, nota, prioridade_anterior, prioridade_nova)
     VALUES (current_setting('teste.chk')::int, 'prioridade', '00000000-0000-0000-0000-000000005202', 'Inicial.', NULL, 'media') $$,
  'evento prioridade aceita prioridade_anterior nula');
SELECT lives_ok(
  $$ INSERT INTO eventos_ocorrencia (ocorrencia_id, tipo, autor_id, nota, prioridade_anterior, prioridade_nova)
     VALUES (current_setting('teste.chk')::int, 'prioridade', '00000000-0000-0000-0000-000000005201', 'Confirmada.', 'media', 'media') $$,
  'evento prioridade aceita prioridade_anterior igual à prioridade_nova');

SELECT throws_ok(
  $$ UPDATE eventos_ocorrencia SET prioridade_nova = 'alta'
     WHERE ocorrencia_id = current_setting('teste.chk')::int $$,
  '23001', NULL, 'proteger_historico_ocorrencia barra mudança em prioridade_nova');
SELECT throws_ok(
  $$ UPDATE eventos_ocorrencia SET autor_id = NULL, prioridade_anterior = 'baixa'
     WHERE ocorrencia_id = current_setting('teste.chk')::int $$,
  '23001', NULL, 'tirar autor_id não abre caminho para alterar prioridade_anterior');
SELECT lives_ok(
  $$ DELETE FROM auth.users WHERE id = '00000000-0000-0000-0000-000000005202' $$,
  'apagar o autor de um evento prioridade não é barrado pelo histórico');
SELECT is(
  (SELECT autor_id IS NULL AND prioridade_nova = 'media'
   FROM eventos_ocorrencia WHERE ocorrencia_id = current_setting('teste.chk')::int AND nota = 'Inicial.'),
  TRUE,
  'o evento permanece com autor_id nulo após apagar a conta do Auth');

-- 3. Ocorrências controladas para testar precedência, ordenação e revisão
-- Recriar Otávio para testes de histórico depois? Não precisa, usamos Sofia (sem perfil) e Sérgio.
-- Criamos ocorrências no Vista (todas criadas em datas controladas) e uma no Aurora.
WITH novas AS (
  INSERT INTO ocorrencias (condominio_id, local, descricao, criado_por, criado_em, status)
  VALUES
    (current_setting('teste.vista')::int, 'Corredor', 'Vazamento com IA media', '00000000-0000-0000-0000-000000005205', '2026-12-10 08:00-03', 'registrada'),
    (current_setting('teste.vista')::int, 'Hall', 'Confirmar IA media', '00000000-0000-0000-0000-000000005205', '2026-12-10 08:01-03', 'registrada'),
    (current_setting('teste.vista')::int, 'Garagem', 'Sem sugestao da IA', '00000000-0000-0000-0000-000000005205', '2026-12-10 08:02-03', 'registrada'),
    (current_setting('teste.vista')::int, 'Prédio', 'IA revisao humana', '00000000-0000-0000-0000-000000005205', '2026-12-10 08:03-03', 'registrada'),
    (current_setting('teste.vista')::int, 'Portão', 'IA desatualizada', '00000000-0000-0000-0000-000000005205', '2026-12-10 08:04-03', 'registrada'),
    (current_setting('teste.vista')::int, 'Elevador', 'Em atendimento avulsa', '00000000-0000-0000-0000-000000005205', '2026-12-10 08:05-03', 'em_andamento'),
    (current_setting('teste.vista')::int, 'Piscina', 'Resolvida', '00000000-0000-0000-0000-000000005205', '2026-12-10 08:06-03', 'resolvida'),
    (current_setting('teste.vista')::int, 'Subsolo', 'Em incidente', '00000000-0000-0000-0000-000000005205', '2026-12-10 08:07-03', 'registrada'),
    (current_setting('teste.vista')::int, 'Subsolo 2', 'Segundo do incidente', '00000000-0000-0000-0000-000000005205', '2026-12-10 08:08-03', 'registrada'),
    (current_setting('teste.vista')::int, 'Bloco B', 'IA posterior preserva humana', '00000000-0000-0000-0000-000000005205', '2026-12-10 08:09-03', 'registrada'),
    (current_setting('teste.vista')::int, 'Terraço', 'Sem prioridade na fila', '00000000-0000-0000-0000-000000005205', '2026-12-10 08:11-03', 'registrada'),
    (current_setting('teste.aurora')::int, 'Hall Aurora', 'Do Aurora', NULL, '2026-12-10 08:10-03', 'registrada')
  RETURNING id, local)
SELECT
  set_config('teste.ia_media', (SELECT formatar_numero(id) FROM novas WHERE local = 'Corredor'), TRUE),
  set_config('teste.confirmar_ia', (SELECT formatar_numero(id) FROM novas WHERE local = 'Hall'), TRUE),
  set_config('teste.sem_ia', (SELECT formatar_numero(id) FROM novas WHERE local = 'Garagem'), TRUE),
  set_config('teste.rev_humana', (SELECT formatar_numero(id) FROM novas WHERE local = 'Prédio'), TRUE),
  set_config('teste.desatualizada', (SELECT formatar_numero(id) FROM novas WHERE local = 'Portão'), TRUE),
  set_config('teste.em_and', (SELECT formatar_numero(id) FROM novas WHERE local = 'Elevador'), TRUE),
  set_config('teste.resolvida', (SELECT formatar_numero(id) FROM novas WHERE local = 'Piscina'), TRUE),
  set_config('teste.inc_1', (SELECT formatar_numero(id) FROM novas WHERE local = 'Subsolo'), TRUE),
  set_config('teste.inc_2', (SELECT formatar_numero(id) FROM novas WHERE local = 'Subsolo 2'), TRUE),
  set_config('teste.ia_depois', (SELECT formatar_numero(id) FROM novas WHERE local = 'Bloco B'), TRUE),
  set_config('teste.sem_pri', (SELECT formatar_numero(id) FROM novas WHERE local = 'Terraço'), TRUE),
  set_config('teste.aurora_oc', (SELECT formatar_numero(id) FROM novas WHERE local = 'Hall Aurora'), TRUE);

-- Coloca inc_1 e inc_2 em um incidente
INSERT INTO sugestoes_agrupamento (condominio_id, estado, titulo, motivo, base_decidida, decidida_em)
VALUES (current_setting('teste.vista')::int, 'confirmada', 'Alagamento subsolo', 'Dois relatos.', 'b', now());
INSERT INTO incidentes (condominio_id, sugestao_id, titulo, motivo, confirmado_por)
VALUES (current_setting('teste.vista')::int, currval(pg_get_serial_sequence('sugestoes_agrupamento', 'id')),
        'Alagamento subsolo', 'Dois relatos.', '00000000-0000-0000-0000-000000005201');
INSERT INTO incidente_ocorrencias (incidente_id, ocorrencia_id, condominio_id)
VALUES
  (currval(pg_get_serial_sequence('incidentes', 'id')), id_do_numero(current_setting('teste.inc_1')), current_setting('teste.vista')::int),
  (currval(pg_get_serial_sequence('incidentes', 'id')), id_do_numero(current_setting('teste.inc_2')), current_setting('teste.vista')::int);

-- Grava sugestões da IA nas ocorrências de teste
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000005201","role":"authenticated"}';
SELECT * FROM registrar_sugestao_prioridade(
  current_setting('teste.ia_media'), 'media', 'Vazamento no corredor.', 'm',
  base_do_relato(substr(current_setting('teste.ia_media'), 4)::int));
SELECT * FROM registrar_sugestao_prioridade(
  current_setting('teste.confirmar_ia'), 'media', 'Lâmpada apagada.', 'm',
  base_do_relato(substr(current_setting('teste.confirmar_ia'), 4)::int));
SELECT * FROM registrar_sugestao_prioridade(
  current_setting('teste.rev_humana'), 'revisao_humana', 'Falta informação.', 'm',
  base_do_relato(substr(current_setting('teste.rev_humana'), 4)::int));
SELECT * FROM registrar_sugestao_prioridade(
  current_setting('teste.desatualizada'), 'alta', 'Portão aberto.', 'm',
  base_do_relato(substr(current_setting('teste.desatualizada'), 4)::int));
SELECT * FROM registrar_sugestao_prioridade(
  current_setting('teste.em_and'), 'baixa', 'Elevador com barulho leve.', 'm',
  base_do_relato(substr(current_setting('teste.em_and'), 4)::int));
RESET ROLE;
-- Deixa sugestão de teste.desatualizada desatualizada alterando descrição
UPDATE ocorrencias SET descricao = 'Portão trocado por outro modelo.' WHERE id = substr(current_setting('teste.desatualizada'), 4)::int;

-- 4. Leituras de prioridade_vigente_da_ocorrencia e fila_ocorrencias (antes de revisões)
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000005201","role":"authenticated"}';

SELECT results_eq(
  $$ SELECT prioridade_vigente, prioridade_origem, peso_vigente, decisao, versao
     FROM prioridade_vigente_da_ocorrencia(substr(current_setting('teste.sem_ia'), 4)::int) $$,
  $$ VALUES (NULL::text, NULL::text, 0::smallint, NULL::jsonb, NULL::int) $$,
  'sem sugestão nem decisão: prioridade_vigente nula e peso 0');

SELECT results_eq(
  $$ SELECT prioridade_vigente, prioridade_origem, peso_vigente, decisao, versao,
            sugestao_prioridade, prioridade_motivo, prioridade_desatualizada, em_incidente
     FROM prioridade_vigente_da_ocorrencia(substr(current_setting('teste.ia_media'), 4)::int) $$,
  $$ VALUES ('media'::text, 'ia'::text, 2::smallint, NULL::jsonb, NULL::int,
             'media'::text, 'Vazamento no corredor.'::text, FALSE, FALSE) $$,
  'sugestão válida da IA vale como vigente com origem ia e peso 2');

SELECT is(
  (SELECT em_incidente FROM prioridade_vigente_da_ocorrencia(substr(current_setting('teste.inc_1'), 4)::int)),
  TRUE,
  'prioridade_vigente_da_ocorrencia informa em_incidente = TRUE para relato agrupado');

SELECT results_eq(
  $$ SELECT numero, prioridade_vigente, prioridade_origem, peso_vigente
     FROM fila_ocorrencias
     WHERE numero IN (current_setting('teste.rev_humana'), current_setting('teste.desatualizada'))
     ORDER BY numero $$,
  $$ SELECT numero, NULL::text, NULL::text, 0::smallint
     FROM fila_ocorrencias
     WHERE numero IN (current_setting('teste.rev_humana'), current_setting('teste.desatualizada'))
     ORDER BY numero $$,
  'revisao_humana e sugestão desatualizada ficam sem prioridade vigente (peso 0)');

-- Acesso à leitura silenciosa e à fila para quem não é síndico ativo
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000005205","role":"authenticated"}';
SELECT is_empty(
  $$ SELECT * FROM prioridade_vigente_da_ocorrencia(substr(current_setting('teste.ia_media'), 4)::int) $$,
  'moradora autora não recebe linha de prioridade_vigente_da_ocorrencia, sem erro');
SELECT results_eq(
  $$ SELECT numero, prioridade_vigente, prioridade_origem, peso_vigente
     FROM fila_ocorrencias WHERE numero = current_setting('teste.ia_media') $$,
  $$ VALUES (current_setting('teste.ia_media'), NULL::text, NULL::text, 0::smallint) $$,
  'na fila, a moradora vê o relato com prioridade_vigente e origem nulas e peso 0');

SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000005206","role":"authenticated"}';
SELECT is_empty(
  $$ SELECT * FROM prioridade_vigente_da_ocorrencia(substr(current_setting('teste.ia_media'), 4)::int) $$,
  'outro morador não recebe linha');
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000005207","role":"authenticated"}';
SELECT is_empty(
  $$ SELECT * FROM prioridade_vigente_da_ocorrencia(substr(current_setting('teste.ia_media'), 4)::int) $$,
  'prestador não recebe linha');
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000005208","role":"authenticated"}';
SELECT is_empty(
  $$ SELECT * FROM prioridade_vigente_da_ocorrencia(substr(current_setting('teste.ia_media'), 4)::int) $$,
  'síndica do Aurora não recebe linha de relato do Vista');
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000005204","role":"authenticated"}';
SELECT is_empty(
  $$ SELECT * FROM prioridade_vigente_da_ocorrencia(substr(current_setting('teste.ia_media'), 4)::int) $$,
  'síndica bloqueada não recebe linha');
SELECT is_empty(
  $$ SELECT numero FROM fila_ocorrencias $$,
  'síndica bloqueada não vê linhas na fila');

-- 5. Revisões de prioridade pelo síndico ativo do Vista
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000005201","role":"authenticated"}';

-- 5a. Alterar nível sugerido pela IA (media -> alta)
SELECT results_eq(
  $$ SELECT numero, alterado, sugestao_prioridade, prioridade_vigente, prioridade_origem,
            decisao ->> 'nivel', decisao ->> 'justificativa', decisao -> 'autor' ->> 'nome_completo',
            versao IS NOT NULL
     FROM revisar_prioridade(current_setting('teste.ia_media'), 'alta', 'Água avançando pelo corredor.', NULL) $$,
  $$ VALUES (current_setting('teste.ia_media'), TRUE, 'media'::text, 'alta'::text, 'sindico'::text,
             'alta', 'Água avançando pelo corredor.', 'Sérgio Síndico', TRUE) $$,
  'revisar sobre sugestão da IA grava decisão manual, mantém sugestão da IA e devolve nova versão');
SELECT set_config('teste.v1_media',
  (SELECT versao::text FROM prioridade_vigente_da_ocorrencia(substr(current_setting('teste.ia_media'), 4)::int)), TRUE);

-- 5b. Confirmar mesmo nível sugerido pela IA (media -> media) grava decisão humana e evento no histórico
SELECT results_eq(
  $$ SELECT alterado, prioridade_vigente, prioridade_origem, decisao ->> 'justificativa',
            (historico -> 1 -> 'prioridade_anterior' ->> 'nivel'),
            (historico -> 1 -> 'prioridade_nova' ->> 'nivel')
     FROM revisar_prioridade(current_setting('teste.confirmar_ia'), 'media', 'Concordo com a IA.', NULL) $$,
  $$ VALUES (TRUE, 'media'::text, 'sindico'::text, 'Concordo com a IA.', 'media', 'media') $$,
  'confirmar o mesmo nível sugerido pela IA grava decisão manual e evento com anterior e nova iguais');
SELECT set_config('teste.v1_conf',
  (SELECT versao::text FROM prioridade_vigente_da_ocorrencia(substr(current_setting('teste.confirmar_ia'), 4)::int)), TRUE);

-- 5c. Sem sugestão, revisao_humana e sugestão desatualizada gravam prioridade_anterior = NULL
SELECT results_eq(
  $$ SELECT alterado, (historico -> 1 ->> 'prioridade_anterior') IS NULL, (historico -> 1 -> 'prioridade_nova' ->> 'nivel')
     FROM revisar_prioridade(current_setting('teste.sem_ia'), 'baixa', 'Só conservação.', NULL) $$,
  $$ VALUES (TRUE, TRUE, 'baixa') $$,
  'revisar sem sugestão grava prioridade_anterior nula');
SELECT results_eq(
  $$ SELECT alterado, (historico -> 1 ->> 'prioridade_anterior') IS NULL
     FROM revisar_prioridade(current_setting('teste.rev_humana'), 'media', 'Esclarecido com a portaria.', NULL) $$,
  $$ VALUES (TRUE, TRUE) $$,
  'revisar sobre revisao_humana grava prioridade_anterior nula');
SELECT results_eq(
  $$ SELECT alterado, (historico -> 1 ->> 'prioridade_anterior') IS NULL
     FROM revisar_prioridade(current_setting('teste.desatualizada'), 'urgente', 'Portão travado aberto.', NULL) $$,
  $$ VALUES (TRUE, TRUE) $$,
  'revisar sobre sugestão desatualizada grava prioridade_anterior nula');

-- 5d. Em atendimento avulsa pode revisar
SELECT results_eq(
  $$ SELECT alterado, prioridade_vigente, (historico -> 1 -> 'prioridade_anterior' ->> 'nivel')
     FROM revisar_prioridade(current_setting('teste.em_and'), 'alta', 'Barulho aumentou.', NULL) $$,
  $$ VALUES (TRUE, 'alta'::text, 'baixa') $$,
  'ocorrência em_andamento avulsa pode ser revisada');

-- 5e. Nova revisão sobre decisão humana para nível diferente (alta -> urgente)
SELECT results_eq(
  $$ SELECT alterado, prioridade_vigente, (historico -> 2 -> 'prioridade_anterior' ->> 'nivel'),
            (historico -> 2 -> 'prioridade_nova' ->> 'nivel'),
            versao <> current_setting('teste.v1_media')::int
     FROM revisar_prioridade(current_setting('teste.ia_media'), 'urgente', 'Chegou ao quadro elétrico.', current_setting('teste.v1_media')::int) $$,
  $$ VALUES (TRUE, 'urgente'::text, 'alta', 'urgente', TRUE) $$,
  'revisar decisão humana para outro nível grava segundo evento e atualiza a versão');
SELECT set_config('teste.v2_media',
  (SELECT versao::text FROM prioridade_vigente_da_ocorrencia(substr(current_setting('teste.ia_media'), 4)::int)), TRUE);

-- 5f. Salvar mesmo nível que já é do síndico mantém decisão e justificativa existentes (alterado: false)
SELECT results_eq(
  $$ SELECT alterado, decisao ->> 'justificativa', versao, jsonb_array_length(historico)
     FROM revisar_prioridade(current_setting('teste.ia_media'), 'urgente', 'Outra justificativa qualquer.', current_setting('teste.v2_media')::int) $$,
  $$ VALUES (FALSE, 'Chegou ao quadro elétrico.', current_setting('teste.v2_media')::int, 3) $$,
  'salvar mesmo nível já decidido pelo síndico mantém decisão, justificativa e histórico');

-- 5g. Reenvio idêntico no 1º evento (versao = NULL) e no 2º evento (versao = v1) devolve alterado: false
SELECT results_eq(
  $$ SELECT alterado, versao, jsonb_array_length(historico)
     FROM revisar_prioridade(current_setting('teste.confirmar_ia'), 'media', 'Concordo com a IA.', NULL) $$,
  $$ VALUES (FALSE, current_setting('teste.v1_conf')::int, 2) $$,
  'reenvio idêntico do primeiro evento (versao null) devolve alterado false sem duplicar');
SELECT results_eq(
  $$ SELECT alterado, versao, jsonb_array_length(historico)
     FROM revisar_prioridade(current_setting('teste.ia_media'), 'urgente', 'Chegou ao quadro elétrico.', current_setting('teste.v1_media')::int) $$,
  $$ VALUES (FALSE, current_setting('teste.v2_media')::int, 3) $$,
  'reenvio idêntico do segundo evento (versao anterior ao último) devolve alterado false sem duplicar');

-- 5h. Conflito de versão (23505)
SELECT throws_ok(
  $$ SELECT * FROM revisar_prioridade(current_setting('teste.ia_media'), 'baixa', 'Abaixando.', NULL) $$,
  '23505', NULL, 'versao null após decisão existente dá 23505');
SELECT throws_ok(
  $$ SELECT * FROM revisar_prioridade(current_setting('teste.ia_media'), 'urgente', 'Chegou ao quadro elétrico.', 999999) $$,
  '23505', NULL, 'versao desconhecida mesmo com nível e justificativa do último evento dá 23505');
SELECT throws_ok(
  $$ SELECT * FROM revisar_prioridade(current_setting('teste.ia_media'), 'alta', 'Tentativa antiga.', current_setting('teste.v1_media')::int) $$,
  '23505', NULL, 'versao antiga com outro nível ou justificativa dá 23505');
-- Volta ao nível v1 ('alta') em v3 e verifica que enviar da primeira versao (NULL) dá 23505 mesmo com nível/justificativa iguais ao v3
SELECT * FROM revisar_prioridade(current_setting('teste.ia_media'), 'alta', 'Água avançando pelo corredor.', current_setting('teste.v2_media')::int);
SELECT throws_ok(
  $$ SELECT * FROM revisar_prioridade(current_setting('teste.ia_media'), 'alta', 'Água avançando pelo corredor.', NULL) $$,
  '23505', NULL, 'aba na versão null tentando repetir nível/justificativa após 3 decisões dá 23505');

-- 5i. Ocorrência não revisável (55000)
SELECT throws_ok(
  $$ SELECT * FROM revisar_prioridade(current_setting('teste.resolvida'), 'alta', 'Reabrindo.', NULL) $$,
  '55000', NULL, 'ocorrência resolvida não pode ter prioridade revisada');
SELECT throws_ok(
  $$ SELECT * FROM revisar_prioridade(current_setting('teste.inc_1'), 'alta', 'Em incidente.', NULL) $$,
  '55000', NULL, 'ocorrência em incidente não pode ter prioridade revisada');

-- 5j. Validação de parâmetros no banco (22023)
SELECT throws_ok(
  $$ SELECT * FROM revisar_prioridade(current_setting('teste.ia_depois'), 'critica', 'Motivo.', NULL) $$,
  '22023', NULL, 'nível fora dos quatro é recusado');
SELECT throws_ok(
  $$ SELECT * FROM revisar_prioridade(current_setting('teste.ia_depois'), 'revisao_humana', 'Motivo.', NULL) $$,
  '22023', NULL, 'revisao_humana é recusada na revisão humana');
SELECT throws_ok(
  $$ SELECT * FROM revisar_prioridade(current_setting('teste.ia_depois'), NULL, 'Motivo.', NULL) $$,
  '22023', NULL, 'nível nulo é recusado');
SELECT throws_ok(
  $$ SELECT * FROM revisar_prioridade(current_setting('teste.ia_depois'), 'alta', '', NULL) $$,
  '22023', NULL, 'justificativa vazia é recusada');
SELECT throws_ok(
  $$ SELECT * FROM revisar_prioridade(current_setting('teste.ia_depois'), 'alta', E' \n\t ', NULL) $$,
  '22023', NULL, 'justificativa só com espaços é recusada');
SELECT throws_ok(
  $$ SELECT * FROM revisar_prioridade(current_setting('teste.ia_depois'), 'alta', NULL, NULL) $$,
  '22023', NULL, 'justificativa nula é recusada');
SELECT throws_ok(
  $$ SELECT * FROM revisar_prioridade(current_setting('teste.ia_depois'), 'alta', repeat('a', 1001), NULL) $$,
  '22023', NULL, 'justificativa acima de 1000 caracteres é recusada');
SELECT throws_ok(
  $$ SELECT * FROM revisar_prioridade(current_setting('teste.ia_depois'), 'alta', 'Motivo.', 0) $$,
  '22023', NULL, 'versao zero é recusada');
SELECT throws_ok(
  $$ SELECT * FROM revisar_prioridade(current_setting('teste.ia_depois'), 'alta', 'Motivo.', -5) $$,
  '22023', NULL, 'versao negativa é recusada');
SELECT results_eq(
  $$ SELECT alterado, decisao ->> 'justificativa' = repeat('a', 1000)
     FROM revisar_prioridade(current_setting('teste.ia_depois'), 'media', E'  ' || repeat('a', 1000) || E'\n ', NULL) $$,
  $$ VALUES (TRUE, TRUE) $$,
  'justificativa com 1000 caracteres e espaços nas pontas é aparada e aceita');

-- 6. Preservação da decisão humana em análise posterior da IA e após edição do relato
SELECT * FROM registrar_sugestao_prioridade(
  current_setting('teste.ia_depois'), 'urgente', 'Sugestão tardia da IA.', 'm',
  base_do_relato(substr(current_setting('teste.ia_depois'), 4)::int));
SELECT results_eq(
  $$ SELECT sugestao_prioridade::text, prioridade_vigente, prioridade_origem
     FROM fila_ocorrencias WHERE numero = current_setting('teste.ia_depois') $$,
  $$ VALUES ('urgente'::text, 'media'::text, 'sindico'::text) $$,
  'análise posterior da IA grava a sugestão mas preserva a decisão humana como vigente');

RESET ROLE;
UPDATE ocorrencias SET descricao = 'Texto alterado depois da decisão humana.'
WHERE id = substr(current_setting('teste.ia_depois'), 4)::int;
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000005201","role":"authenticated"}';
SELECT results_eq(
  $$ SELECT prioridade_desatualizada, prioridade_vigente, prioridade_origem
     FROM fila_ocorrencias WHERE numero = current_setting('teste.ia_depois') $$,
  $$ VALUES (TRUE, 'media'::text, 'sindico'::text) $$,
  'edição posterior do relato marca sugestão desatualizada mas mantém a decisão humana vigente');

-- 7. Ordenação da fila do síndico (peso_vigente DESC, criado_em DESC, id DESC)
-- Entre nossas ocorrências avulsas abertas:
--   teste.desatualizada (urgente, peso 4, 08:04)
--   teste.ia_media      (alta,    peso 3, 08:00)
--   teste.em_and        (alta,    peso 3, 08:05) -> mais recente que ia_media, vem antes!
--   teste.ia_depois     (media,   peso 2, 08:09)
--   teste.rev_humana    (media,   peso 2, 08:03)
--   teste.confirmar_ia  (media,   peso 2, 08:01)
--   teste.sem_ia        (baixa,   peso 1, 08:02)
SELECT results_eq(
  $$ SELECT numero FROM fila_ocorrencias
     WHERE numero IN (
       current_setting('teste.desatualizada'), current_setting('teste.ia_media'), current_setting('teste.em_and'),
       current_setting('teste.ia_depois'), current_setting('teste.rev_humana'), current_setting('teste.confirmar_ia'),
       current_setting('teste.sem_ia'), current_setting('teste.sem_pri')
     )
     ORDER BY peso_vigente DESC, criado_em DESC, id DESC $$,
  $$ VALUES
     (current_setting('teste.desatualizada')),
     (current_setting('teste.em_and')),
     (current_setting('teste.ia_media')),
     (current_setting('teste.ia_depois')),
     (current_setting('teste.rev_humana')),
     (current_setting('teste.confirmar_ia')),
     (current_setting('teste.sem_ia')),
     (current_setting('teste.sem_pri')) $$,
  'fila ordenada por peso_vigente DESC, criado_em DESC, id DESC (sem prioridade por último mesmo mais recente)');

-- 8. Controle de acesso em revisar_prioridade
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000005205","role":"authenticated"}';
SELECT throws_ok(
  $$ SELECT * FROM revisar_prioridade(current_setting('teste.sem_ia'), 'alta', 'Autora.', NULL) $$,
  '42501', NULL, 'moradora autora recebe 42501');

SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000005206","role":"authenticated"}';
SELECT throws_ok(
  $$ SELECT * FROM revisar_prioridade(current_setting('teste.sem_ia'), 'alta', 'Outro morador.', NULL) $$,
  'P0002', NULL, 'outro morador recebe P0002 sem revelar que o número existe');

SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000005207","role":"authenticated"}';
SELECT throws_ok(
  $$ SELECT * FROM revisar_prioridade(current_setting('teste.sem_ia'), 'alta', 'Prestador.', NULL) $$,
  'P0002', NULL, 'prestador recebe P0002');

SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000005208","role":"authenticated"}';
SELECT throws_ok(
  $$ SELECT * FROM revisar_prioridade(current_setting('teste.sem_ia'), 'alta', 'Aurora.', NULL) $$,
  'P0002', NULL, 'síndica de outro condomínio recebe P0002');

SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000005204","role":"authenticated"}';
SELECT throws_ok(
  $$ SELECT * FROM revisar_prioridade(current_setting('teste.sem_ia'), 'alta', 'Bloqueada.', NULL) $$,
  'P0002', NULL, 'síndica bloqueada recebe P0002');

SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000005201","role":"authenticated"}';
SELECT throws_ok(
  $$ SELECT * FROM revisar_prioridade('AC-999999', 'alta', 'Inexistente.', NULL) $$,
  'P0002', NULL, 'número inexistente recebe P0002');

-- 9. Histórico no formato completo (ordem, nomes, sem perfil e autor apagado)
SELECT results_eq(
  $$ SELECT jsonb_path_query_array(historico, '$[*].tipo')
     FROM historico_da_ocorrencia(substr(current_setting('teste.ia_media'), 4)::int) $$,
  $$ VALUES ('["registro", "prioridade", "prioridade", "prioridade"]'::jsonb) $$,
  'historico_da_ocorrencia traz registro e os eventos prioridade em ordem');

SELECT results_eq(
  $$ SELECT historico -> 1 -> 'prioridade_anterior',
            historico -> 1 -> 'prioridade_nova',
            historico -> 1 ->> 'justificativa',
            historico -> 1 -> 'autor' ->> 'nome_completo'
     FROM historico_da_ocorrencia(substr(current_setting('teste.rev_humana'), 4)::int) $$,
  $$ VALUES ('null'::jsonb, '{"nivel": "media", "nome": "Média"}'::jsonb,
             'Esclarecido com a portaria.', 'Sérgio Síndico') $$,
  'evento prioridade no histórico traz anterior nulo, nova com nome acentuado, justificativa e autor');

-- Síndica sem perfil (Sofia) revisa em_and; depois sai do Auth
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000005203","role":"authenticated"}';
SELECT * FROM revisar_prioridade(
  current_setting('teste.em_and'), 'urgente', 'Sem perfil.',
  (SELECT versao FROM prioridade_vigente_da_ocorrencia(substr(current_setting('teste.em_and'), 4)::int)));
SELECT is(
  (SELECT historico -> 2 -> 'autor' ->> 'nome_completo' IS NULL
      AND historico -> 2 -> 'autor' ->> 'usuario_id' = '00000000-0000-0000-0000-000000005203'
   FROM historico_da_ocorrencia(substr(current_setting('teste.em_and'), 4)::int)),
  TRUE,
  'autor sem perfil traz usuario_id e nome_completo nulo no histórico');

RESET ROLE;
DELETE FROM auth.users WHERE id = '00000000-0000-0000-0000-000000005203';
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000005201","role":"authenticated"}';
SELECT is(
  (SELECT (historico -> 2 ->> 'autor') IS NULL AND decisao ->> 'autor' IS NULL
   FROM historico_da_ocorrencia(substr(current_setting('teste.em_and'), 4)::int),
        prioridade_vigente_da_ocorrencia(substr(current_setting('teste.em_and'), 4)::int)),
  TRUE,
  'autor apagado do Auth traz autor nulo no histórico e na decisão vigente');

RESET ROLE;
SELECT * FROM finish();
ROLLBACK;
