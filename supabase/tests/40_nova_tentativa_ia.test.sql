-- ORB-102: nova tentativa das sugestões de IA após falha temporária e prioridade no lote da fila.
-- Colunas de falha, gravação da falha, reserva de tarefas (numero, tipo, tentativa) em quatro grupos,
-- intervalo de 10 minutos, limite de 5 com categoria primeiro, retomada, prioridade esperando a categoria,
-- fim depois da segunda tentativa, reserva órfã de volta depois de 30 min, resolvidas fora e Vista × Aurora.
BEGIN;
SELECT plan(39);

INSERT INTO auth.users (id) VALUES
  ('00000000-0000-0000-0000-000000010201'),  -- morador do Vista
  ('00000000-0000-0000-0000-000000010203'),  -- síndico do Vista
  ('00000000-0000-0000-0000-000000010204');  -- síndico do Aurora

SELECT set_config('teste.vista', id::text, TRUE) FROM condominios WHERE nome = 'Vista';
SELECT set_config('teste.aurora', id::text, TRUE) FROM condominios WHERE nome = 'Aurora';

INSERT INTO vinculos (usuario_id, condominio_id, papel) VALUES
  ('00000000-0000-0000-0000-000000010201', current_setting('teste.vista')::int, 'morador'),
  ('00000000-0000-0000-0000-000000010203', current_setting('teste.vista')::int, 'sindico'),
  ('00000000-0000-0000-0000-000000010204', current_setting('teste.aurora')::int, 'sindico');

-- As ocorrências do seed ficam fora: este teste controla exatamente quem entra no lote.
UPDATE ocorrencias SET
  sugestao_tentada_em = COALESCE(sugestao_tentada_em, now()),
  prioridade_tentada_em = COALESCE(prioridade_tentada_em, now())
WHERE condominio_id IN (current_setting('teste.vista')::int, current_setting('teste.aurora')::int);

-- Uma ocorrência fictícia com o estado das duas sugestões. Tempos em minutos atrás; nulo = nunca.
CREATE FUNCTION pg_temp.nova(
  p_condominio TEXT, p_criada INT,
  p_decidida BOOLEAN, p_cat_tentativas INT, p_cat_falha TEXT, p_cat_ha INT,
  p_prioridade TEXT, p_pri_tentativas INT, p_pri_falha TEXT, p_pri_ha INT,
  p_status TEXT DEFAULT 'registrada'
) RETURNS TEXT LANGUAGE sql AS $$
  INSERT INTO public.ocorrencias (
    condominio_id, local, descricao, criado_por, criado_em, status,
    classificacao, categoria, classificada_em,
    sugestao_tentativas, sugestao_tentada_em, sugestao_falha,
    sugestao_prioridade, prioridade_motivo, prioridade_sugerida_em, prioridade_base,
    prioridade_tentativas, prioridade_tentada_em, prioridade_falha)
  VALUES (
    current_setting('teste.' || p_condominio)::int, 'Local fictício', 'Relato fictício',
    '00000000-0000-0000-0000-000000010201', now() - make_interval(mins => p_criada), p_status,
    CASE WHEN p_decidida THEN 'corrigida' ELSE 'a_classificar' END,
    CASE WHEN p_decidida THEN 'estrutura' END,
    CASE WHEN p_decidida THEN now() END,
    p_cat_tentativas, now() - make_interval(mins => p_cat_ha), p_cat_falha,
    p_prioridade, CASE WHEN p_prioridade IS NOT NULL THEN 'Motivo fictício.' END,
    CASE WHEN p_prioridade IS NOT NULL THEN now() END,
    CASE WHEN p_prioridade IS NOT NULL THEN md5('relato fictício') END,
    p_pri_tentativas, now() - make_interval(mins => p_pri_ha), p_pri_falha)
  RETURNING public.formatar_numero(id);
$$;

-- Vista. Categoria: c1 e c2 nunca tentadas; t10 e t9 com falha temporária há 10 e 9 min; perm com falha
-- permanente; duas com 2 tentativas; info sem categoria por falta de informação; res resolvida.
-- Prioridade: p3 nunca tentada (categoria decidida); p10 e p9 com falha temporária há 10 e 9 min;
-- pperm permanente; pduas com 2 tentativas; humana em revisão humana.
SELECT set_config('teste.c1', pg_temp.nova('vista', 30, FALSE, 0, NULL, NULL, NULL, 0, NULL, NULL), TRUE);
SELECT set_config('teste.c2', pg_temp.nova('vista', 29, FALSE, 0, NULL, NULL, NULL, 0, NULL, NULL), TRUE);
SELECT set_config('teste.recente', pg_temp.nova('vista', 1, FALSE, 0, NULL, NULL, NULL, 0, NULL, NULL), TRUE);
SELECT set_config('teste.t10', pg_temp.nova('vista', 40, FALSE, 1, 'temporaria', 10, NULL, 0, NULL, NULL), TRUE);
SELECT set_config('teste.t9', pg_temp.nova('vista', 41, FALSE, 1, 'temporaria', 9, 'baixa', 1, NULL, 30), TRUE);
SELECT set_config('teste.perm', pg_temp.nova('vista', 60, FALSE, 1, 'permanente', 50, 'baixa', 1, NULL, 30), TRUE);
SELECT set_config('teste.duas', pg_temp.nova('vista', 61, FALSE, 2, 'temporaria', 50, 'baixa', 1, NULL, 30), TRUE);
SELECT set_config('teste.info', pg_temp.nova('vista', 62, FALSE, 1, NULL, 50, 'baixa', 1, NULL, 30), TRUE);
SELECT set_config('teste.res', pg_temp.nova('vista', 63, FALSE, 0, NULL, NULL, NULL, 0, NULL, NULL, 'resolvida'), TRUE);
SELECT set_config('teste.p3', pg_temp.nova('vista', 50, TRUE, 0, NULL, NULL, NULL, 0, NULL, NULL), TRUE);
SELECT set_config('teste.p10', pg_temp.nova('vista', 70, TRUE, 0, NULL, NULL, NULL, 1, 'temporaria', 10), TRUE);
SELECT set_config('teste.p9', pg_temp.nova('vista', 71, TRUE, 0, NULL, NULL, NULL, 1, 'temporaria', 9), TRUE);
SELECT set_config('teste.pperm', pg_temp.nova('vista', 72, TRUE, 0, NULL, NULL, NULL, 1, 'permanente', 50), TRUE);
SELECT set_config('teste.pduas', pg_temp.nova('vista', 73, TRUE, 0, NULL, NULL, NULL, 2, 'temporaria', 50), TRUE);
SELECT set_config('teste.humana', pg_temp.nova('vista', 74, TRUE, 0, NULL, NULL, 'revisao_humana', 1, NULL, 50), TRUE);

-- Aurora: 7 prioridades nunca tentadas, com a categoria decidida, criadas de 90 a 84 min atrás.
SELECT set_config('teste.a' || n, pg_temp.nova('aurora', 91 - n, TRUE, 0, NULL, NULL, NULL, 0, NULL, NULL), TRUE)
FROM generate_series(1, 7) AS n;

-- Para a gravação: registradas há 1 minuto, fora de qualquer lote.
SELECT set_config('teste.r1', pg_temp.nova('vista', 1, FALSE, 0, NULL, NULL, NULL, 0, NULL, NULL), TRUE);
SELECT set_config('teste.r2', pg_temp.nova('vista', 1, FALSE, 0, NULL, NULL, NULL, 0, NULL, NULL), TRUE);
SELECT set_config('teste.base_r1', base_do_relato(id_do_numero(current_setting('teste.r1'))), TRUE);

-- 1. Colunas
SELECT has_column('ocorrencias', 'sugestao_falha', 'ocorrencias tem o motivo da última falha da categoria');
SELECT has_column('ocorrencias', 'prioridade_falha', 'ocorrencias tem o motivo da última falha da prioridade');
SELECT is(has_column_privilege('authenticated', 'ocorrencias', 'sugestao_falha', 'UPDATE'), FALSE,
  'ninguém grava a falha da categoria direto');
SELECT is(has_column_privilege('authenticated', 'ocorrencias', 'prioridade_falha', 'UPDATE'), FALSE,
  'ninguém grava a falha da prioridade direto');
SELECT throws_ok(
  $$ UPDATE ocorrencias SET prioridade_falha = 'outra' WHERE id = id_do_numero(current_setting('teste.r1')) $$,
  '23514', NULL, 'a falha só aceita temporaria ou permanente');
SELECT throws_ok(
  $$ UPDATE ocorrencias SET prioridade_falha = 'temporaria' WHERE id = id_do_numero(current_setting('teste.t9')) $$,
  '23514', NULL, 'não há falha junto com uma prioridade sugerida');

-- 2. Assinaturas e quem executa
SELECT has_function('public', 'registrar_sugestao_categoria', ARRAY['text', 'text', 'text', 'text', 'text'],
  'a gravação da categoria recebe a falha');
SELECT hasnt_function('public', 'registrar_sugestao_categoria', ARRAY['text', 'text', 'text', 'text'],
  'a assinatura antiga da categoria saiu');
SELECT has_function('public', 'registrar_sugestao_prioridade', ARRAY['text', 'text', 'text', 'text', 'text', 'text', 'text'],
  'a gravação da prioridade recebe a falha');
SELECT hasnt_function('public', 'registrar_sugestao_prioridade', ARRAY['text', 'text', 'text', 'text', 'text', 'text'],
  'a assinatura antiga da prioridade saiu');
SELECT is(has_function_privilege('anon', 'public.registrar_sugestao_categoria(text,text,text,text,text)', 'EXECUTE'), FALSE,
  'anon não grava a categoria');
SELECT is(has_function_privilege('authenticated', 'public.registrar_sugestao_categoria(text,text,text,text,text)', 'EXECUTE'), TRUE,
  'authenticated grava a categoria');
SELECT is(has_function_privilege('anon', 'public.registrar_sugestao_prioridade(text,text,text,text,text,text,text)', 'EXECUTE'), FALSE,
  'anon não grava a prioridade');
SELECT is(has_function_privilege('authenticated', 'public.registrar_sugestao_prioridade(text,text,text,text,text,text,text)', 'EXECUTE'), TRUE,
  'authenticated grava a prioridade');
SELECT is(has_function_privilege('anon', 'public.reservar_sugestoes_pendentes(integer,integer)', 'EXECUTE'), FALSE,
  'anon não reserva');
SELECT is(has_function_privilege('authenticated', 'public.reservar_sugestoes_pendentes(integer,integer)', 'EXECUTE'), TRUE,
  'authenticated chama a reserva (a função confere o síndico)');

-- 3. Quem não reserva
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000010201","role":"authenticated"}';
SELECT throws_ok(
  $$ SELECT * FROM reservar_sugestoes_pendentes(current_setting('teste.vista')::int) $$,
  '42501', 'Só o síndico do condomínio recupera as sugestões pendentes.', 'o morador não reserva');
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000010204","role":"authenticated"}';
SELECT throws_ok(
  $$ SELECT * FROM reservar_sugestoes_pendentes(current_setting('teste.vista')::int) $$,
  '42501', 'Só o síndico do condomínio recupera as sugestões pendentes.', 'o síndico do Aurora não reserva no Vista');
RESET ROLE;
SELECT results_eq(
  $$ SELECT sugestao_tentada_em IS NULL, prioridade_tentada_em IS NULL FROM ocorrencias
     WHERE id IN (id_do_numero(current_setting('teste.c1')), id_do_numero(current_setting('teste.p3'))) ORDER BY id $$,
  $$ VALUES (TRUE, TRUE), (TRUE, TRUE) $$,
  'a reserva recusada não marca nada');

-- 4. Vista: grupos, intervalo, limite e ordem
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000010203","role":"authenticated"}';
SELECT results_eq(
  $$ SELECT numero, tipo, tentativa FROM reservar_sugestoes_pendentes(current_setting('teste.vista')::int) $$,
  $$ VALUES (current_setting('teste.c1'), 'categoria', 1), (current_setting('teste.c2'), 'categoria', 1),
            (current_setting('teste.t10'), 'categoria', 2),
            (current_setting('teste.p3'), 'prioridade', 1), (current_setting('teste.t10'), 'prioridade', 1) $$,
  '1ª abertura: categorias primeiro (nunca tentadas, depois a falha de 10 min), e a prioridade das que já têm categoria tentada, até 5');
SELECT results_eq(
  $$ SELECT numero, tipo, tentativa FROM reservar_sugestoes_pendentes(current_setting('teste.vista')::int) $$,
  $$ VALUES (current_setting('teste.p10'), 'prioridade', 2) $$,
  '2ª abertura: a prioridade com falha há 10 min; a de c1 e c2 espera a categoria ser gravada');
RESET ROLE;
SELECT results_eq(
  $$ SELECT sugestao_tentativas, sugestao_tentada_em = now(), prioridade_tentativas, prioridade_tentada_em IS NULL
     FROM ocorrencias WHERE id = id_do_numero(current_setting('teste.c1')) $$,
  $$ VALUES (0, TRUE, 0, TRUE) $$,
  'a reserva só marca a data da categoria reservada, sem somar tentativa');

-- a categoria de c1 falha de novo, temporária: a prioridade dela entra; a de c2 continua esperando
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000010203","role":"authenticated"}';
SELECT * FROM registrar_sugestao_categoria(current_setting('teste.c1'), NULL, NULL, 'modelo-teste', 'temporaria');
SELECT results_eq(
  $$ SELECT numero, tipo, tentativa FROM reservar_sugestoes_pendentes(current_setting('teste.vista')::int) $$,
  $$ VALUES (current_setting('teste.c1'), 'prioridade', 1) $$,
  'com a categoria tentada, mesmo com falha, a prioridade entra na abertura seguinte');
SELECT is_empty(
  $$ SELECT * FROM reservar_sugestoes_pendentes(current_setting('teste.vista')::int) $$,
  'sem mais tarefas: recente, 9 min, permanente, 2 tentativas, falta de informação, revisão humana e resolvida ficaram fora');

-- a tentativa extra de t10 também falha: a categoria fica com 2 tentativas, para tratamento manual
SELECT * FROM registrar_sugestao_categoria(current_setting('teste.t10'), NULL, NULL, 'modelo-teste', 'temporaria');
RESET ROLE;
SELECT results_eq(
  $$ SELECT classificacao::text, sugestao_tentativas, sugestao_falha::text FROM ocorrencias
     WHERE id = id_do_numero(current_setting('teste.t10')) $$,
  $$ VALUES ('a_classificar', 2, 'temporaria') $$,
  'a segunda falha soma a tentativa e deixa a categoria a classificar');

-- Reserva órfã (revisão do #76): reservada e nunca gravada (a API caiu, a sessão expirou no meio do lote).
-- Volta depois de 30 minutos, com o contador como estava: não conta como tentativa extra.
-- o1: categoria reservada há 31 min, prioridade nunca tentada; o29: categoria reservada há 29 min;
-- o2: prioridade reservada há 31 min; o2_29: prioridade reservada há 29 min.
SELECT set_config('teste.o1', pg_temp.nova('vista', 120, FALSE, 0, NULL, 31, NULL, 0, NULL, NULL), TRUE);
SELECT set_config('teste.o29', pg_temp.nova('vista', 121, FALSE, 0, NULL, 29, 'baixa', 1, NULL, 50), TRUE);
SELECT set_config('teste.o2', pg_temp.nova('vista', 110, TRUE, 0, NULL, NULL, NULL, 0, NULL, 31), TRUE);
SELECT set_config('teste.o2_29', pg_temp.nova('vista', 111, TRUE, 0, NULL, NULL, NULL, 0, NULL, 29), TRUE);
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000010203","role":"authenticated"}';
SELECT results_eq(
  $$ SELECT numero, tipo, tentativa FROM reservar_sugestoes_pendentes(current_setting('teste.vista')::int) $$,
  $$ VALUES (current_setting('teste.o1'), 'categoria', 1),
            (current_setting('teste.o1'), 'prioridade', 1), (current_setting('teste.o2'), 'prioridade', 1) $$,
  'reservadas e não gravadas há mais de 30 min voltam, ainda como 1ª tentativa; as de 29 min, não');
SELECT is_empty(
  $$ SELECT * FROM reservar_sugestoes_pendentes(current_setting('teste.vista')::int) $$,
  'a reserva órfã recuperada não se repete na abertura seguinte');
RESET ROLE;
SELECT results_eq(
  $$ SELECT sugestao_tentativas, sugestao_tentada_em = now(), prioridade_tentativas, prioridade_tentada_em = now()
     FROM ocorrencias WHERE id = id_do_numero(current_setting('teste.o1')) $$,
  $$ VALUES (0, TRUE, 0, TRUE) $$,
  'recuperar a reserva órfã só renova a marca, sem somar tentativa');

-- 5. Aurora: 7 pendentes saem em 5 + 2, das mais antigas para as mais novas
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000010204","role":"authenticated"}';
SELECT results_eq(
  $$ SELECT numero, tipo FROM reservar_sugestoes_pendentes(current_setting('teste.aurora')::int) $$,
  $$ VALUES (current_setting('teste.a1'), 'prioridade'), (current_setting('teste.a2'), 'prioridade'),
            (current_setting('teste.a3'), 'prioridade'), (current_setting('teste.a4'), 'prioridade'),
            (current_setting('teste.a5'), 'prioridade') $$,
  'Aurora, 1ª abertura: as 5 mais antigas, só do Aurora');
SELECT results_eq(
  $$ SELECT numero, tipo FROM reservar_sugestoes_pendentes(current_setting('teste.aurora')::int) $$,
  $$ VALUES (current_setting('teste.a6'), 'prioridade'), (current_setting('teste.a7'), 'prioridade') $$,
  'Aurora, 2ª abertura: as 2 que sobraram');
SELECT is_empty(
  $$ SELECT * FROM reservar_sugestoes_pendentes(current_setting('teste.aurora')::int) $$,
  'Aurora, 3ª abertura: nada se repete');

-- 6. Gravação da falha da categoria
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000010203","role":"authenticated"}';
SELECT * FROM registrar_sugestao_categoria(current_setting('teste.r1'), NULL, NULL, 'modelo-teste', 'temporaria');
RESET ROLE;
SELECT results_eq(
  $$ SELECT sugestao_tentativas, sugestao_falha::text FROM ocorrencias WHERE id = id_do_numero(current_setting('teste.r1')) $$,
  $$ VALUES (1, 'temporaria') $$,
  'a tentativa sem categoria grava a falha');
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000010203","role":"authenticated"}';
SELECT * FROM registrar_sugestao_categoria(current_setting('teste.r1'), 'hidraulica', 'Motivo fictício.', 'modelo-teste');
RESET ROLE;
SELECT results_eq(
  $$ SELECT classificacao::text, sugestao_tentativas, sugestao_falha::text FROM ocorrencias WHERE id = id_do_numero(current_setting('teste.r1')) $$,
  $$ VALUES ('sugerida', 2, NULL::text) $$,
  'a tentativa que dá certo limpa a falha');
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000010203","role":"authenticated"}';
SELECT throws_ok(
  $$ SELECT * FROM registrar_sugestao_categoria(current_setting('teste.r2'), 'hidraulica', 'Motivo.', 'modelo-teste', 'temporaria') $$,
  '22023', NULL, 'categoria e falha juntas são recusadas');
SELECT throws_ok(
  $$ SELECT * FROM registrar_sugestao_categoria(current_setting('teste.r2'), NULL, NULL, 'modelo-teste', 'outra') $$,
  '22023', NULL, 'falha fora da lista é recusada na categoria');

-- 7. Gravação da falha da prioridade
SELECT * FROM registrar_sugestao_prioridade(current_setting('teste.r1'), NULL, NULL, 'modelo-teste', NULL, NULL, 'permanente');
RESET ROLE;
SELECT results_eq(
  $$ SELECT prioridade_tentativas, prioridade_falha::text FROM ocorrencias WHERE id = id_do_numero(current_setting('teste.r1')) $$,
  $$ VALUES (1, 'permanente') $$,
  'a tentativa sem nível grava a falha');
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000010203","role":"authenticated"}';
SELECT * FROM registrar_sugestao_prioridade(current_setting('teste.r1'), 'alta', 'Motivo fictício.', 'modelo-teste',
  current_setting('teste.base_r1'), NULL);
RESET ROLE;
SELECT results_eq(
  $$ SELECT sugestao_prioridade::text, prioridade_tentativas, prioridade_falha::text FROM ocorrencias WHERE id = id_do_numero(current_setting('teste.r1')) $$,
  $$ VALUES ('alta', 2, NULL::text) $$,
  'a sugestão que dá certo limpa a falha');
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000010203","role":"authenticated"}';
SELECT throws_ok(
  $$ SELECT * FROM registrar_sugestao_prioridade(current_setting('teste.r2'), 'alta', 'Motivo.', 'modelo-teste',
       md5('x'), NULL, 'temporaria') $$,
  '22023', NULL, 'nível e falha juntos são recusados');
SELECT throws_ok(
  $$ SELECT * FROM registrar_sugestao_prioridade(current_setting('teste.r2'), NULL, NULL, 'modelo-teste', NULL, NULL, 'outra') $$,
  '22023', NULL, 'falha fora da lista é recusada na prioridade');
RESET ROLE;

SELECT * FROM finish();
ROLLBACK;
