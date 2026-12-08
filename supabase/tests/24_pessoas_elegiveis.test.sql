-- ORB-60: pessoas_elegiveis. O síndico do condomínio consulta quem tem pelo menos uma área no vínculo,
-- em qualquer papel e mesmo com a conta bloqueada. Nome, papel, áreas e telefone (ORB-65, decisão do PO); nunca e-mail.
BEGIN;
SELECT plan(35);

-- as áreas associadas pelo seed ficam fora: este teste controla exatamente quem é elegível
DELETE FROM vinculos_areas;

-- a função: STABLE, SECURITY DEFINER com search_path vazio, só para quem está logado
SELECT has_function('public', 'pessoas_elegiveis', ARRAY['integer', 'text', 'integer', 'integer'], 'pessoas_elegiveis existe');
SELECT is_definer('public', 'pessoas_elegiveis', ARRAY['integer', 'text', 'integer', 'integer'], 'é SECURITY DEFINER');
SELECT volatility_is('public', 'pessoas_elegiveis', ARRAY['integer', 'text', 'integer', 'integer'], 'stable', 'é STABLE');
SELECT is(
  (SELECT proconfig FROM pg_proc WHERE oid = 'public.pessoas_elegiveis(integer,text,integer,integer)'::regprocedure),
  ARRAY['search_path=""'],
  'o search_path é vazio'
);
SELECT is(has_function_privilege('authenticated', 'public.pessoas_elegiveis(integer,text,integer,integer)', 'EXECUTE'), TRUE,
  'quem está logado executa');
SELECT is(has_function_privilege('anon', 'public.pessoas_elegiveis(integer,text,integer,integer)', 'EXECUTE'), FALSE,
  'anon não executa (nem por PUBLIC)');
SELECT is(
  pg_get_function_result('public.pessoas_elegiveis(integer,text,integer,integer)'::regprocedure),
  'TABLE(usuario_id uuid, nome_completo text, papel text, areas jsonb, telefone text, atende_area boolean)',
  'devolve id, nome, papel, áreas, telefone e a marca da ordem: nunca e-mail'
);

-- Vista: síndico (S), síndico banido (S2), Ana e Bruno prestadores com área (Bruno com a conta bloqueada),
-- Carla moradora com área, Diego morador sem área e Elisa prestadora com área mas sem perfil.
-- Aurora: síndica (T) e Fabio prestador com área.
INSERT INTO auth.users (id, banned_until) VALUES
  ('00000000-0000-0000-0000-000000002401', NULL),                       -- S
  ('00000000-0000-0000-0000-000000002402', NULL),                       -- Ana
  ('00000000-0000-0000-0000-000000002403', now() + interval '1 day'),   -- Bruno, bloqueado
  ('00000000-0000-0000-0000-000000002404', NULL),                       -- Carla
  ('00000000-0000-0000-0000-000000002405', NULL),                       -- Diego
  ('00000000-0000-0000-0000-000000002406', NULL),                       -- Elisa
  ('00000000-0000-0000-0000-000000002407', NULL),                       -- Fabio
  ('00000000-0000-0000-0000-000000002408', NULL),                       -- T
  ('00000000-0000-0000-0000-000000002409', NULL);                       -- S2
SELECT set_config('teste.vista', id::text, TRUE) FROM condominios WHERE nome = 'Vista';
SELECT set_config('teste.aurora', id::text, TRUE) FROM condominios WHERE nome = 'Aurora';
INSERT INTO vinculos (usuario_id, condominio_id, papel) VALUES
  ('00000000-0000-0000-0000-000000002401', current_setting('teste.vista')::int, 'sindico'),
  ('00000000-0000-0000-0000-000000002402', current_setting('teste.vista')::int, 'prestador'),
  ('00000000-0000-0000-0000-000000002403', current_setting('teste.vista')::int, 'prestador'),
  ('00000000-0000-0000-0000-000000002404', current_setting('teste.vista')::int, 'morador'),
  ('00000000-0000-0000-0000-000000002405', current_setting('teste.vista')::int, 'morador'),
  ('00000000-0000-0000-0000-000000002406', current_setting('teste.vista')::int, 'prestador'),
  ('00000000-0000-0000-0000-000000002407', current_setting('teste.aurora')::int, 'prestador'),
  ('00000000-0000-0000-0000-000000002408', current_setting('teste.aurora')::int, 'sindico'),
  ('00000000-0000-0000-0000-000000002409', current_setting('teste.vista')::int, 'sindico');
INSERT INTO perfis (id, nome_completo, telefone) VALUES
  ('00000000-0000-0000-0000-000000002401', 'Sérgio Síndico', '11 90000-2401'),
  ('00000000-0000-0000-0000-000000002402', 'Ana Eletricista', '11 90000-2402'),
  ('00000000-0000-0000-0000-000000002403', 'Bruno Bloqueado', '11 90000-2403'),
  ('00000000-0000-0000-0000-000000002404', 'Carla Moradora', '11 90000-2404'),
  ('00000000-0000-0000-0000-000000002405', 'Diego Sem Área', '11 90000-2405'),
  ('00000000-0000-0000-0000-000000002407', 'Fabio do Aurora', '11 90000-2407'),
  ('00000000-0000-0000-0000-000000002408', 'Tereza Síndica', '11 90000-2408'),
  ('00000000-0000-0000-0000-000000002409', 'Sandro Síndico Bloqueado', '11 90000-2409');
INSERT INTO vinculos_areas (usuario_id, condominio_id, area_id)
SELECT m.usuario_id::uuid, m.condominio::int, a.id
FROM (VALUES
  ('00000000-0000-0000-0000-000000002402', current_setting('teste.vista'),  'eletrica'),
  ('00000000-0000-0000-0000-000000002402', current_setting('teste.vista'),  'hidraulica'),
  ('00000000-0000-0000-0000-000000002403', current_setting('teste.vista'),  'eletrica'),
  ('00000000-0000-0000-0000-000000002404', current_setting('teste.vista'),  'jardinagem-e-areas-externas'),
  ('00000000-0000-0000-0000-000000002406', current_setting('teste.vista'),  'eletrica'),
  ('00000000-0000-0000-0000-000000002407', current_setting('teste.aurora'), 'gas-e-instalacoes')
) AS m (usuario_id, condominio, area)
JOIN areas_atendimento a ON a.slug = m.area;
UPDATE auth.users SET banned_until = now() + interval '1 day' WHERE id = '00000000-0000-0000-0000-000000002409';

-- o síndico do Vista
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000002401","role":"authenticated"}';
SELECT results_eq(
  $$ SELECT nome_completo, papel,
            (SELECT jsonb_agg(x ->> 'nome' ORDER BY ord) FROM jsonb_array_elements(areas) WITH ORDINALITY AS t (x, ord))
     FROM pessoas_elegiveis(current_setting('teste.vista')::int) $$,
  $$ VALUES ('Ana Eletricista', 'prestador', '["Elétrica", "Hidráulica"]'::jsonb),
            ('Bruno Bloqueado', 'prestador', '["Elétrica"]'::jsonb),
            ('Carla Moradora', 'morador', '["Jardinagem e áreas externas"]'::jsonb) $$,
  'o síndico vê quem tem área no Vista, por nome, com papel e áreas'
);
SELECT is(
  (SELECT telefone FROM pessoas_elegiveis(current_setting('teste.vista')::int) WHERE nome_completo = 'Ana Eletricista'),
  '11 90000-2402',
  'o telefone vem do perfil da pessoa'
);
SELECT is(
  (SELECT (areas -> 0 ->> 'id')::int FROM pessoas_elegiveis(current_setting('teste.vista')::int)
   WHERE nome_completo = 'Ana Eletricista'),
  (SELECT id FROM areas_atendimento WHERE slug = 'eletrica'),
  'cada área traz o id do catálogo'
);
SELECT is(
  (SELECT count(*) FROM pessoas_elegiveis(current_setting('teste.vista')::int) WHERE nome_completo = 'Bruno Bloqueado'),
  1::bigint,
  'quem está com a conta bloqueada aparece'
);
SELECT is(
  (SELECT count(*) FROM pessoas_elegiveis(current_setting('teste.vista')::int) WHERE nome_completo = 'Diego Sem Área'),
  0::bigint,
  'quem não tem área não aparece'
);
SELECT is(
  (SELECT count(*) FROM pessoas_elegiveis(current_setting('teste.vista')::int) WHERE papel = 'sindico'),
  0::bigint,
  'o síndico sem área também não aparece'
);
SELECT is(
  (SELECT count(*) FROM pessoas_elegiveis(current_setting('teste.vista')::int) WHERE nome_completo LIKE 'Fabio%'),
  0::bigint,
  'quem é do Aurora não aparece no Vista'
);

-- busca por nome
SELECT results_eq(
  $$ SELECT nome_completo FROM pessoas_elegiveis(current_setting('teste.vista')::int, 'ANA') $$,
  $$ VALUES ('Ana Eletricista') $$,
  'a busca acha parte do nome, sem diferenciar maiúsculas'
);
SELECT is_empty(
  $$ SELECT * FROM pessoas_elegiveis(current_setting('teste.vista')::int, 'Zeca') $$,
  'a busca sem resultado devolve vazio'
);
SELECT is_empty(
  $$ SELECT * FROM pessoas_elegiveis(current_setting('teste.vista')::int, '%') $$,
  'o % da busca não é curinga'
);
SELECT is(
  (SELECT count(*) FROM pessoas_elegiveis(current_setting('teste.vista')::int, '   ')),
  3::bigint,
  'busca em branco é o mesmo que sem busca'
);
SELECT is(
  (SELECT nome_completo FROM pessoas_elegiveis(current_setting('teste.vista')::int) LIMIT 1 OFFSET 1),
  'Bruno Bloqueado',
  'a ordem por nome permite paginar com LIMIT e OFFSET'
);

-- a moradora com área continua com o acesso de morador
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000002404","role":"authenticated"}';
SELECT lives_ok(
  $$ SELECT * FROM registrar_ocorrencia(current_setting('teste.vista')::int, 'Jardim', 'Relato fictício da moradora com área') $$,
  'moradora com área registra ocorrência'
);
SELECT is(
  (SELECT count(*) FROM ocorrencias WHERE local = 'Jardim' AND descricao = 'Relato fictício da moradora com área'),
  1::bigint,
  'moradora com área lê o próprio relato'
);

-- quem não pode: morador, prestador, conta bloqueada, síndico de outro condomínio
SELECT throws_ok(
  $$ SELECT * FROM pessoas_elegiveis(current_setting('teste.vista')::int) $$,
  '42501', 'Só o síndico do condomínio consulta as pessoas elegíveis.', 'o morador não consulta'
);
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000002402","role":"authenticated"}';
SELECT throws_ok(
  $$ SELECT * FROM pessoas_elegiveis(current_setting('teste.vista')::int) $$,
  '42501', 'Só o síndico do condomínio consulta as pessoas elegíveis.', 'o prestador não consulta'
);
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000002409","role":"authenticated"}';
SELECT throws_ok(
  $$ SELECT * FROM pessoas_elegiveis(current_setting('teste.vista')::int) $$,
  '42501', 'Só o síndico do condomínio consulta as pessoas elegíveis.', 'o síndico com a conta bloqueada não consulta'
);
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000002408","role":"authenticated"}';
SELECT throws_ok(
  $$ SELECT * FROM pessoas_elegiveis(current_setting('teste.vista')::int) $$,
  '42501', 'Só o síndico do condomínio consulta as pessoas elegíveis.', 'o síndico do Aurora não consulta o Vista'
);
SELECT results_eq(
  $$ SELECT nome_completo FROM pessoas_elegiveis(current_setting('teste.aurora')::int) $$,
  $$ VALUES ('Fabio do Aurora') $$,
  'o síndico do Aurora vê só quem é do Aurora'
);

-- condomínio que não existe e condomínio nulo recusam do mesmo jeito
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000002401","role":"authenticated"}';
SELECT throws_ok(
  $$ SELECT * FROM pessoas_elegiveis(999999) $$,
  '42501', 'Só o síndico do condomínio consulta as pessoas elegíveis.', 'condomínio que não existe recusa com 42501'
);
SELECT throws_ok(
  $$ SELECT * FROM pessoas_elegiveis(NULL) $$,
  '42501', 'Só o síndico do condomínio consulta as pessoas elegíveis.', 'condomínio nulo recusa com 42501'
);

-- sem login
RESET ROLE;
SET LOCAL ROLE anon;
SELECT throws_ok(
  $$ SELECT * FROM pessoas_elegiveis(current_setting('teste.vista')::int) $$,
  '42501', NULL, 'quem não está logado não executa'
);

-- o síndico bloqueado volta a consultar depois do unban
RESET ROLE;
UPDATE auth.users SET banned_until = NULL WHERE id = '00000000-0000-0000-0000-000000002409';
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000002409","role":"authenticated"}';
SELECT is(
  (SELECT count(*) FROM pessoas_elegiveis(current_setting('teste.vista')::int)),
  3::bigint,
  'depois do unban, o síndico volta a consultar'
);

-- só áreas ativas contam: uma área inativa sai da lista, e quem só tem áreas inativas não é elegível
RESET ROLE;
INSERT INTO auth.users (id) VALUES ('00000000-0000-0000-0000-000000002410');
INSERT INTO vinculos (usuario_id, condominio_id, papel)
VALUES ('00000000-0000-0000-0000-000000002410', current_setting('teste.vista')::int, 'prestador');
INSERT INTO perfis (id, nome_completo) VALUES ('00000000-0000-0000-0000-000000002410', 'Gabi do Gás');
INSERT INTO vinculos_areas (usuario_id, condominio_id, area_id)
SELECT '00000000-0000-0000-0000-000000002410', current_setting('teste.vista')::int, a.id
FROM areas_atendimento a WHERE a.slug = 'gas-e-instalacoes';
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000002401","role":"authenticated"}';
SELECT is(
  (SELECT count(*) FROM pessoas_elegiveis(current_setting('teste.vista')::int) WHERE nome_completo = 'Gabi do Gás'),
  1::bigint,
  'com uma área ativa, a pessoa aparece'
);
SELECT is(
  (SELECT telefone FROM pessoas_elegiveis(current_setting('teste.vista')::int) WHERE nome_completo = 'Gabi do Gás'),
  NULL,
  'sem telefone no perfil, o telefone vem nulo'
);
RESET ROLE;
UPDATE areas_atendimento SET ativo = FALSE WHERE slug IN ('gas-e-instalacoes', 'hidraulica');
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000002401","role":"authenticated"}';
SELECT is(
  (SELECT count(*) FROM pessoas_elegiveis(current_setting('teste.vista')::int) WHERE nome_completo = 'Gabi do Gás'),
  0::bigint,
  'quem só tem áreas inativas não é elegível'
);
SELECT results_eq(
  $$ SELECT x ->> 'nome' FROM pessoas_elegiveis(current_setting('teste.vista')::int) AS p,
            jsonb_array_elements(p.areas) AS x WHERE p.nome_completo = 'Ana Eletricista' $$,
  $$ VALUES ('Elétrica') $$,
  'a área inativa sai da lista de áreas de quem ainda tem outra ativa'
);
RESET ROLE;
UPDATE areas_atendimento SET ativo = TRUE WHERE slug IN ('gas-e-instalacoes', 'hidraulica');
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000002401","role":"authenticated"}';
SELECT is(
  (SELECT jsonb_array_length(areas) FROM pessoas_elegiveis(current_setting('teste.vista')::int)
   WHERE nome_completo = 'Ana Eletricista'),
  2,
  'reativada, a área volta para a lista'
);

SELECT * FROM finish();
ROLLBACK;
