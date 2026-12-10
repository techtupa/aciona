-- ORB-144: andamento_das_ocorrencias(p_ids INT[]) e minhas_ocorrencias(p_condominio_id INT), compartilhando
-- a auxiliar interna eventos_visiveis_ao_morador(INT). Devolvem dados apenas das ocorrências que a pessoa
-- registrou, com vínculo de morador ou síndico e conta ativa. Contam só eventos de encaminhamento e conclusao;
-- sem eventos, ultima_atualizacao é o criado_em. Para quem não passa, nenhuma linha e nenhum erro (decisão 0001).
BEGIN;
SELECT plan(41);

SELECT has_function('public', 'eventos_visiveis_ao_morador', ARRAY['integer'], 'eventos_visiveis_ao_morador existe');
SELECT is(has_function_privilege('authenticated', 'public.eventos_visiveis_ao_morador(integer)', 'EXECUTE'), FALSE,
  'auxiliar interna não tem EXECUTE para authenticated');
SELECT is(has_function_privilege('anon', 'public.eventos_visiveis_ao_morador(integer)', 'EXECUTE'), FALSE,
  'auxiliar interna não tem EXECUTE para anon');

SELECT has_function('public', 'andamento_das_ocorrencias', ARRAY['integer[]'], 'andamento_das_ocorrencias existe');
SELECT is_definer('public', 'andamento_das_ocorrencias', ARRAY['integer[]'], 'é SECURITY DEFINER');
SELECT volatility_is('public', 'andamento_das_ocorrencias', ARRAY['integer[]'], 'stable', 'é STABLE: só lê');
SELECT is(
  (SELECT proconfig FROM pg_proc WHERE oid = 'public.andamento_das_ocorrencias(integer[])'::regprocedure),
  ARRAY['search_path=""'],
  'o search_path é vazio'
);
SELECT is(has_function_privilege('authenticated', 'public.andamento_das_ocorrencias(integer[])', 'EXECUTE'), TRUE,
  'quem está logado executa');
SELECT is(has_function_privilege('anon', 'public.andamento_das_ocorrencias(integer[])', 'EXECUTE'), FALSE,
  'anon não executa (nem por PUBLIC)');
SELECT is(
  pg_get_function_result('public.andamento_das_ocorrencias(integer[])'::regprocedure),
  'TABLE(id integer, ultima_atualizacao timestamp with time zone, conclusao jsonb)',
  'devolve id, ultima_atualizacao e conclusao'
);

SELECT has_function('public', 'minhas_ocorrencias', ARRAY['integer'], 'minhas_ocorrencias existe');
SELECT is_definer('public', 'minhas_ocorrencias', ARRAY['integer'], 'minhas_ocorrencias é SECURITY DEFINER');
SELECT volatility_is('public', 'minhas_ocorrencias', ARRAY['integer'], 'stable', 'minhas_ocorrencias é STABLE: só lê');
SELECT is(
  (SELECT proconfig FROM pg_proc WHERE oid = 'public.minhas_ocorrencias(integer)'::regprocedure),
  ARRAY['search_path=""'],
  'minhas_ocorrencias tem search_path vazio'
);
SELECT is(has_function_privilege('authenticated', 'public.minhas_ocorrencias(integer)', 'EXECUTE'), TRUE,
  'quem está logado executa minhas_ocorrencias');
SELECT is(has_function_privilege('anon', 'public.minhas_ocorrencias(integer)', 'EXECUTE'), FALSE,
  'anon não executa minhas_ocorrencias (nem por PUBLIC)');
SELECT is(
  pg_get_function_result('public.minhas_ocorrencias(integer)'::regprocedure),
  'TABLE(id integer, numero text, local text, resumo text, status text, criado_em timestamp with time zone, ultima_atualizacao timestamp with time zone)',
  'minhas_ocorrencias devolve id, numero, local, resumo, status, criado_em e ultima_atualizacao'
);

-- Vista: Sérgio (síndico), Marta (moradora autora), Bruno (outro morador), Carla (moradora que perde o vínculo),
-- Diego (morador que vira prestador), Elisa (moradora bloqueada). Aurora: Aline (moradora de outro condomínio).
INSERT INTO auth.users (id, banned_until) VALUES
  ('00000000-0000-0000-0000-000000005301', NULL),                      -- Sérgio
  ('00000000-0000-0000-0000-000000005302', NULL),                      -- Marta
  ('00000000-0000-0000-0000-000000005303', NULL),                      -- Bruno
  ('00000000-0000-0000-0000-000000005304', NULL),                      -- Carla
  ('00000000-0000-0000-0000-000000005305', NULL),                      -- Diego
  ('00000000-0000-0000-0000-000000005306', now() + interval '1 day'),  -- Elisa, bloqueada
  ('00000000-0000-0000-0000-000000005307', NULL);                      -- Aline (Aurora)
SELECT set_config('teste.vista', id::text, TRUE) FROM condominios WHERE nome = 'Vista';
SELECT set_config('teste.aurora', id::text, TRUE) FROM condominios WHERE nome = 'Aurora';
INSERT INTO vinculos (usuario_id, condominio_id, papel) VALUES
  ('00000000-0000-0000-0000-000000005301', current_setting('teste.vista')::int, 'sindico'),
  ('00000000-0000-0000-0000-000000005302', current_setting('teste.vista')::int, 'morador'),
  ('00000000-0000-0000-0000-000000005303', current_setting('teste.vista')::int, 'morador'),
  ('00000000-0000-0000-0000-000000005304', current_setting('teste.vista')::int, 'morador'),
  ('00000000-0000-0000-0000-000000005305', current_setting('teste.vista')::int, 'prestador'),
  ('00000000-0000-0000-0000-000000005306', current_setting('teste.vista')::int, 'morador'),
  ('00000000-0000-0000-0000-000000005307', current_setting('teste.aurora')::int, 'morador');

-- Ocorrências da Marta: registrada (sem eventos), encaminhada, concluída e resolvida antiga (sem eventos)
WITH nova AS (
  INSERT INTO ocorrencias (condominio_id, local, descricao, criado_por, criado_em, atualizado_em, status)
  VALUES (current_setting('teste.vista')::int, 'Hall', 'Lâmpada apagada', '00000000-0000-0000-0000-000000005302',
          '2026-12-01 10:00-03', '2026-12-01 12:00-03', 'registrada')
  RETURNING id)
SELECT set_config('teste.sem_eventos', id::text, TRUE) FROM nova;

WITH nova AS (
  INSERT INTO ocorrencias (condominio_id, local, descricao, criado_por, criado_em, status)
  VALUES (current_setting('teste.vista')::int, 'Portão', 'Portão travando', '00000000-0000-0000-0000-000000005302',
          '2026-12-02 09:00-03', 'em_andamento')
  RETURNING id)
SELECT set_config('teste.encaminhada', id::text, TRUE) FROM nova;
INSERT INTO eventos_ocorrencia (ocorrencia_id, tipo, autor_id, responsavel_id, criado_em) VALUES
  (current_setting('teste.encaminhada')::int, 'encaminhamento', '00000000-0000-0000-0000-000000005301',
   '00000000-0000-0000-0000-000000005305', '2026-12-02 11:00-03'),
  (current_setting('teste.encaminhada')::int, 'encaminhamento', '00000000-0000-0000-0000-000000005301',
   '00000000-0000-0000-0000-000000005301', '2026-12-02 14:30-03');

WITH nova AS (
  INSERT INTO ocorrencias (condominio_id, local, descricao, criado_por, criado_em, status)
  VALUES (current_setting('teste.vista')::int, 'Rampa', 'Água na rampa', '00000000-0000-0000-0000-000000005302',
          '2026-12-03 08:00-03', 'resolvida')
  RETURNING id)
SELECT set_config('teste.concluida', id::text, TRUE) FROM nova;
INSERT INTO eventos_ocorrencia (ocorrencia_id, tipo, autor_id, responsavel_id, nota, criado_em) VALUES
  (current_setting('teste.concluida')::int, 'encaminhamento', '00000000-0000-0000-0000-000000005301',
   '00000000-0000-0000-0000-000000005305', NULL, '2026-12-03 10:00-03'),
  (current_setting('teste.concluida')::int, 'conclusao', '00000000-0000-0000-0000-000000005301',
   NULL, 'Canaleta desobstruída.', '2026-12-03 16:20-03');

WITH nova AS (
  INSERT INTO ocorrencias (condominio_id, local, descricao, criado_por, criado_em, status)
  VALUES (current_setting('teste.vista')::int, 'Piscina', 'Ralo entupido', '00000000-0000-0000-0000-000000005302',
          '2026-12-04 07:00-03', 'resolvida')
  RETURNING id)
SELECT set_config('teste.resolvida_antiga', id::text, TRUE) FROM nova;

-- Ocorrências de outros autores: Sérgio (síndico), Carla (perde vínculo), Diego (virou prestador), Elisa (bloqueada)
WITH nova AS (
  INSERT INTO ocorrencias (condominio_id, local, descricao, criado_por, criado_em, status)
  VALUES (current_setting('teste.vista')::int, 'Entrada', 'Câmera desligada', '00000000-0000-0000-0000-000000005301',
          '2026-12-05 09:00-03', 'registrada')
  RETURNING id)
SELECT set_config('teste.do_sindico', id::text, TRUE) FROM nova;

WITH nova AS (
  INSERT INTO ocorrencias (condominio_id, local, descricao, criado_por, criado_em, status)
  VALUES (current_setting('teste.vista')::int, 'Garagem', 'Vazamento', '00000000-0000-0000-0000-000000005304',
          '2026-12-05 10:00-03', 'registrada')
  RETURNING id)
SELECT set_config('teste.da_carla', id::text, TRUE) FROM nova;
DELETE FROM vinculos WHERE usuario_id = '00000000-0000-0000-0000-000000005304';

WITH nova AS (
  INSERT INTO ocorrencias (condominio_id, local, descricao, criado_por, criado_em, status)
  VALUES (current_setting('teste.vista')::int, 'Escada', 'Corrimão solto', '00000000-0000-0000-0000-000000005305',
          '2026-12-05 11:00-03', 'registrada')
  RETURNING id)
SELECT set_config('teste.do_diego', id::text, TRUE) FROM nova;

WITH nova AS (
  INSERT INTO ocorrencias (condominio_id, local, descricao, criado_por, criado_em, status)
  VALUES (current_setting('teste.vista')::int, 'Quadra', 'Rede rasgada', '00000000-0000-0000-0000-000000005306',
          '2026-12-05 12:00-03', 'registrada')
  RETURNING id)
SELECT set_config('teste.da_elisa', id::text, TRUE) FROM nova;

-- Casos da autora (Marta)
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000005302","role":"authenticated"}';

SELECT results_eq(
  $$ SELECT id, ultima_atualizacao, conclusao
     FROM andamento_das_ocorrencias(ARRAY[current_setting('teste.sem_eventos')::int]) $$,
  $$ VALUES (current_setting('teste.sem_eventos')::int, '2026-12-01 10:00-03'::timestamptz, NULL::jsonb) $$,
  'sem eventos: ultima_atualizacao é o criado_em (ignora atualizado_em) e conclusao é nula'
);

SELECT results_eq(
  $$ SELECT id, ultima_atualizacao, conclusao
     FROM andamento_das_ocorrencias(ARRAY[current_setting('teste.encaminhada')::int]) $$,
  $$ VALUES (current_setting('teste.encaminhada')::int, '2026-12-02 14:30-03'::timestamptz, NULL::jsonb) $$,
  'encaminhada: ultima_atualizacao é a data do último encaminhamento e conclusao é nula'
);

SELECT results_eq(
  $$ SELECT id, ultima_atualizacao, conclusao
     FROM andamento_das_ocorrencias(ARRAY[current_setting('teste.concluida')::int]) $$,
  $$ VALUES (current_setting('teste.concluida')::int, '2026-12-03 16:20-03'::timestamptz,
             jsonb_build_object('nota', 'Canaleta desobstruída.', 'criado_em', '2026-12-03 16:20-03'::timestamptz)) $$,
  'concluída: ultima_atualizacao é a data da conclusão, e conclusao traz só nota e criado_em, sem autor'
);

SELECT results_eq(
  $$ SELECT id, ultima_atualizacao, conclusao
     FROM andamento_das_ocorrencias(ARRAY[current_setting('teste.resolvida_antiga')::int]) $$,
  $$ VALUES (current_setting('teste.resolvida_antiga')::int, '2026-12-04 07:00-03'::timestamptz, NULL::jsonb) $$,
  'resolvida sem conclusão: ultima_atualizacao é o criado_em e conclusao é nula'
);

SELECT results_eq(
  $$ SELECT id FROM andamento_das_ocorrencias(ARRAY[
       current_setting('teste.sem_eventos')::int,
       current_setting('teste.sem_eventos')::int,
       current_setting('teste.concluida')::int,
       current_setting('teste.do_sindico')::int,
       999999
     ]) ORDER BY id $$,
  $$ VALUES (current_setting('teste.sem_eventos')::int), (current_setting('teste.concluida')::int) $$,
  'lista com ids alheios, inexistentes e repetidos: devolve só as próprias, uma vez cada'
);

SELECT is(
  (SELECT count(*) FROM andamento_das_ocorrencias(NULL))
    + (SELECT count(*) FROM andamento_das_ocorrencias('{}'::int[])),
  0::bigint,
  'p_ids nulo ou vazio devolve zero linhas'
);

-- Síndico que registrou recebe; síndico que não registrou não recebe
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000005301","role":"authenticated"}';
SELECT results_eq(
  $$ SELECT id, ultima_atualizacao, conclusao
     FROM andamento_das_ocorrencias(ARRAY[current_setting('teste.do_sindico')::int]) $$,
  $$ VALUES (current_setting('teste.do_sindico')::int, '2026-12-05 09:00-03'::timestamptz, NULL::jsonb) $$,
  'o síndico que registrou recebe a linha'
);
SELECT is(
  (SELECT count(*) FROM andamento_das_ocorrencias(ARRAY[current_setting('teste.concluida')::int])),
  0::bigint,
  'síndico que não registrou não recebe linha'
);

-- Bloqueios: nenhuma linha e nenhum erro
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000005303","role":"authenticated"}';
SELECT is(
  (SELECT count(*) FROM andamento_das_ocorrencias(ARRAY[current_setting('teste.concluida')::int])),
  0::bigint,
  'outro morador do mesmo condomínio não recebe linha'
);

SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000005307","role":"authenticated"}';
SELECT is(
  (SELECT count(*) FROM andamento_das_ocorrencias(ARRAY[current_setting('teste.concluida')::int])),
  0::bigint,
  'moradora de outro condomínio não recebe linha'
);

SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000005304","role":"authenticated"}';
SELECT is(
  (SELECT count(*) FROM andamento_das_ocorrencias(ARRAY[current_setting('teste.da_carla')::int])),
  0::bigint,
  'autora com vínculo removido não recebe linha'
);

SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000005305","role":"authenticated"}';
SELECT is(
  (SELECT count(*) FROM andamento_das_ocorrencias(ARRAY[current_setting('teste.do_diego')::int])),
  0::bigint,
  'autor que virou prestador não recebe linha'
);

SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000005306","role":"authenticated"}';
SELECT is(
  (SELECT count(*) FROM andamento_das_ocorrencias(ARRAY[current_setting('teste.da_elisa')::int])),
  0::bigint,
  'autora com conta bloqueada não recebe linha'
);

SELECT lives_ok(
  $$ SELECT * FROM andamento_das_ocorrencias(ARRAY[current_setting('teste.da_elisa')::int]) $$,
  'a recusa por acesso ou bloqueio não lança erro'
);

-- Casos adicionais para minhas_ocorrencias: registrada mais nova que a concluída (mas concluída depois),
-- e duas empatadas na mesma ultima_atualizacao (uma com descrição > 120 caracteres para testar resumo).
RESET ROLE;
WITH nova AS (
  INSERT INTO ocorrencias (condominio_id, local, descricao, criado_por, criado_em, status)
  VALUES (current_setting('teste.vista')::int, 'Elevador', 'Botão do 3º andar falhando',
          '00000000-0000-0000-0000-000000005302', '2026-12-03 15:00-03', 'registrada')
  RETURNING id)
SELECT set_config('teste.registrada_mais_nova', id::text, TRUE) FROM nova;

WITH nova AS (
  INSERT INTO ocorrencias (condominio_id, local, descricao, criado_por, criado_em, status)
  VALUES (current_setting('teste.vista')::int, 'Garagem A', repeat('x', 140),
          '00000000-0000-0000-0000-000000005302', '2026-12-06 10:00-03', 'registrada')
  RETURNING id)
SELECT set_config('teste.empate_menor', id::text, TRUE) FROM nova;

WITH nova AS (
  INSERT INTO ocorrencias (condominio_id, local, descricao, criado_por, criado_em, status)
  VALUES (current_setting('teste.vista')::int, 'Garagem B', 'Empate com id maior',
          '00000000-0000-0000-0000-000000005302', '2026-12-06 10:00-03', 'registrada')
  RETURNING id)
SELECT set_config('teste.empate_maior', id::text, TRUE) FROM nova;

SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000005302","role":"authenticated"}';

-- Ordem por ultima_atualizacao DESC, id DESC: concluída (03/12 16:20) fica acima de registrada_mais_nova (03/12 15:00)
SELECT results_eq(
  $$ SELECT id FROM minhas_ocorrencias(current_setting('teste.vista')::int)
     ORDER BY ultima_atualizacao DESC, id DESC $$,
  $$ VALUES
       (current_setting('teste.empate_maior')::int),
       (current_setting('teste.empate_menor')::int),
       (current_setting('teste.resolvida_antiga')::int),
       (current_setting('teste.concluida')::int),
       (current_setting('teste.registrada_mais_nova')::int),
       (current_setting('teste.encaminhada')::int),
       (current_setting('teste.sem_eventos')::int) $$,
  'minhas_ocorrencias ordena por ultima_atualizacao DESC (concluída recente acima de registrada mais nova) e desempata por id DESC'
);

SELECT results_eq(
  $$ SELECT id FROM minhas_ocorrencias(current_setting('teste.vista')::int)
     WHERE ultima_atualizacao = '2026-12-06 10:00-03'::timestamptz
     ORDER BY ultima_atualizacao DESC, id DESC $$,
  $$ VALUES (current_setting('teste.empate_maior')::int), (current_setting('teste.empate_menor')::int) $$,
  'empate em ultima_atualizacao desempata pelo maior id'
);

SELECT results_eq(
  $$ SELECT numero, local, char_length(resumo), status, criado_em, ultima_atualizacao
     FROM minhas_ocorrencias(current_setting('teste.vista')::int)
     WHERE id = current_setting('teste.empate_menor')::int $$,
  $$ VALUES (
       formatar_numero(current_setting('teste.empate_menor')::int),
       'Garagem A', 120, 'registrada',
       '2026-12-06 10:00-03'::timestamptz, '2026-12-06 10:00-03'::timestamptz) $$,
  'minhas_ocorrencias formata numero, limita resumo a 120 caracteres e devolve os campos esperados'
);

SELECT is(
  (SELECT count(*) FROM minhas_ocorrencias(current_setting('teste.aurora')::int)),
  0::bigint,
  'minhas_ocorrencias em outro condomínio não devolve linhas'
);

-- Síndico que registrou recebe só a própria ocorrência
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000005301","role":"authenticated"}';
SELECT results_eq(
  $$ SELECT id FROM minhas_ocorrencias(current_setting('teste.vista')::int)
     ORDER BY ultima_atualizacao DESC, id DESC $$,
  $$ VALUES (current_setting('teste.do_sindico')::int) $$,
  'minhas_ocorrencias: síndico recebe só o relato que registrou, não os de outros moradores'
);

-- Recusas em minhas_ocorrencias: 0 linhas e sem erro
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000005303","role":"authenticated"}';
SELECT is(
  (SELECT count(*) FROM minhas_ocorrencias(current_setting('teste.vista')::int)),
  0::bigint,
  'minhas_ocorrencias: outro morador sem relatos próprios não vê os da Marta'
);

SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000005307","role":"authenticated"}';
SELECT is(
  (SELECT count(*) FROM minhas_ocorrencias(current_setting('teste.vista')::int)),
  0::bigint,
  'minhas_ocorrencias: moradora de outro condomínio não vê nada do Vista'
);

SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000005304","role":"authenticated"}';
SELECT is(
  (SELECT count(*) FROM minhas_ocorrencias(current_setting('teste.vista')::int)),
  0::bigint,
  'minhas_ocorrencias: autora com vínculo removido não recebe linhas'
);

SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000005305","role":"authenticated"}';
SELECT is(
  (SELECT count(*) FROM minhas_ocorrencias(current_setting('teste.vista')::int)),
  0::bigint,
  'minhas_ocorrencias: autor que virou prestador não recebe linhas'
);

SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000005306","role":"authenticated"}';
SELECT is(
  (SELECT count(*) FROM minhas_ocorrencias(current_setting('teste.vista')::int)),
  0::bigint,
  'minhas_ocorrencias: autora com conta bloqueada não recebe linhas'
);

RESET ROLE;
SELECT * FROM finish();
ROLLBACK;
