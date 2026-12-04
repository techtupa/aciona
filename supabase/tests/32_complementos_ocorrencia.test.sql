-- ORB-83: complementos_ocorrencia. Perguntas e respostas complementares separadas da descrição,
-- com limite de até 2 pares, pergunta até 160, resposta até 500, reenvio idempotente, RLS e bloqueios.
BEGIN;
SELECT plan(55);

-- 1. Estrutura, RLS e privilégios mínimos
SELECT has_table('public', 'complementos_ocorrencia', 'a tabela complementos_ocorrencia existe');
SELECT col_is_pk('public', 'complementos_ocorrencia', 'id', 'a chave primária é id');
SELECT fk_ok('public', 'complementos_ocorrencia', 'ocorrencia_id', 'public', 'ocorrencias', 'id',
  'ocorrencia_id aponta para ocorrencias');
SELECT is(
  (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.complementos_ocorrencia'::regclass),
  TRUE,
  'a RLS está ligada em complementos_ocorrencia'
);
SELECT is(has_table_privilege('anon', 'public.complementos_ocorrencia', 'SELECT,INSERT,UPDATE,DELETE'), FALSE,
  'anon não tem privilégio na tabela');
SELECT is(has_table_privilege('authenticated', 'public.complementos_ocorrencia', 'UPDATE,DELETE'), FALSE,
  'quem está logado não atualiza nem apaga complementos');
SELECT is(has_column_privilege('authenticated', 'public.complementos_ocorrencia', 'id', 'INSERT'), FALSE,
  'quem está logado não define id no INSERT direto');
SELECT is(has_column_privilege('authenticated', 'public.complementos_ocorrencia', 'criado_em', 'INSERT'), FALSE,
  'quem está logado não define criado_em no INSERT direto');
SELECT is(has_column_privilege('authenticated', 'public.complementos_ocorrencia', 'pergunta', 'INSERT'), TRUE,
  'quem está logado pode inserir nas colunas permitidas');
SELECT is(
  has_function_privilege('authenticated', 'public.registrar_ocorrencia(integer,text,text,text,text,uuid,jsonb)', 'EXECUTE'),
  TRUE,
  'quem está logado executa registrar_ocorrencia com 7 parâmetros'
);
SELECT is(
  has_function_privilege('anon', 'public.registrar_ocorrencia(integer,text,text,text,text,uuid,jsonb)', 'EXECUTE'),
  FALSE,
  'anon não executa registrar_ocorrencia'
);
SELECT is(
  (SELECT count(*) FROM pg_proc WHERE proname = 'registrar_ocorrencia' AND pronamespace = 'public'::regnamespace),
  1::bigint,
  'existe apenas uma assinatura de registrar_ocorrencia (sem sobrecarga ambígua)'
);

-- 2. Contas e vínculos fictícios
INSERT INTO auth.users (id) VALUES
  ('00000000-0000-0000-0000-000000003201'), -- morador Vista
  ('00000000-0000-0000-0000-000000003202'), -- outro morador Vista
  ('00000000-0000-0000-0000-000000003203'), -- síndico Vista
  ('00000000-0000-0000-0000-000000003204'), -- síndico Aurora
  ('00000000-0000-0000-0000-000000003205'); -- prestador Vista

SELECT set_config('teste.vista', id::text, TRUE) FROM condominios WHERE nome = 'Vista';
SELECT set_config('teste.aurora', id::text, TRUE) FROM condominios WHERE nome = 'Aurora';

INSERT INTO vinculos (usuario_id, condominio_id, papel) VALUES
  ('00000000-0000-0000-0000-000000003201', current_setting('teste.vista')::int, 'morador'),
  ('00000000-0000-0000-0000-000000003202', current_setting('teste.vista')::int, 'morador'),
  ('00000000-0000-0000-0000-000000003203', current_setting('teste.vista')::int, 'sindico'),
  ('00000000-0000-0000-0000-000000003204', current_setting('teste.aurora')::int, 'sindico'),
  ('00000000-0000-0000-0000-000000003205', current_setting('teste.vista')::int, 'prestador');

-- 3. Retrocompatibilidade e gravação com 1 e 2 complementos (preservando a descrição intacta)
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000003201","role":"authenticated"}';

SELECT lives_ok(
  $$ SELECT * FROM registrar_ocorrencia(
       current_setting('teste.vista')::int, 'Portaria', 'Relato sem complementos',
       p_id_solicitacao => '00000000-0000-0000-0000-000000003211') $$,
  'registrar_ocorrencia sem p_complementos continua funcionando'
);
SELECT lives_ok(
  $$ SELECT * FROM registrar_ocorrencia(
       current_setting('teste.vista')::int, 'Portaria', 'Relato com lista vazia',
       p_id_solicitacao => '00000000-0000-0000-0000-000000003212',
       p_complementos => '[]'::jsonb) $$,
  'registrar_ocorrencia com lista vazia funciona'
);

RESET ROLE;
SELECT set_config('teste.oc_sem', id::text, TRUE) FROM ocorrencias
WHERE id_solicitacao = '00000000-0000-0000-0000-000000003211';
SELECT set_config('teste.oc_vazia', id::text, TRUE) FROM ocorrencias
WHERE id_solicitacao = '00000000-0000-0000-0000-000000003212';
SELECT is(
  (SELECT count(*) FROM complementos_ocorrencia
   WHERE ocorrencia_id IN (current_setting('teste.oc_sem')::int, current_setting('teste.oc_vazia')::int)),
  0::bigint,
  'ocorrencias sem complementos ou com lista vazia não gravam linhas em complementos_ocorrencia'
);

SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000003201","role":"authenticated"}';
CREATE TEMP TABLE envio_duplo AS
SELECT * FROM registrar_ocorrencia(
  current_setting('teste.vista')::int,
  'Rampa da garagem',
  'Tem água na rampa da garagem',
  p_categoria => NULL,
  p_origem => 'formulario',
  p_id_solicitacao => '00000000-0000-0000-0000-000000003213',
  p_complementos => jsonb_build_array(
    jsonb_build_object('pergunta', '  ' || repeat('p', 160) || '  ', 'resposta', '  ' || repeat('r', 500) || '  '),
    jsonb_build_object('pergunta', 'Quando começou?', 'resposta', 'Há uma hora.')
  )
);
SELECT ok(
  (SELECT numero ~ '^AC-[0-9]{4,}$' AND NOT ja_existia FROM envio_duplo),
  'registro com 2 complementos nos limites (160 e 500) devolve número e ja_existia falso'
);

RESET ROLE;
SELECT set_config('teste.oc_dupla', id::text, TRUE) FROM ocorrencias
WHERE id_solicitacao = '00000000-0000-0000-0000-000000003213';
SELECT results_eq(
  $$ SELECT descricao FROM ocorrencias WHERE id = current_setting('teste.oc_dupla')::int $$,
  $$ VALUES ('Tem água na rampa da garagem') $$,
  'ocorrencias.descricao permanece exatamente como escrita pelo morador'
);
SELECT results_eq(
  $$ SELECT ordem, pergunta::text, resposta::text
     FROM complementos_ocorrencia
     WHERE ocorrencia_id = current_setting('teste.oc_dupla')::int
     ORDER BY ordem $$,
  $$ VALUES
    (1::smallint, repeat('p', 160), repeat('r', 500)),
    (2::smallint, 'Quando começou?', 'Há uma hora.') $$,
  'complementos_ocorrencia guarda ordem 1 e 2, com espaços removidos e textos nos limites'
);

-- Reenvio idempotente não duplica nem sobrescreve os complementos já gravados
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000003201","role":"authenticated"}';
SELECT results_eq(
  $$ SELECT * FROM registrar_ocorrencia(
       current_setting('teste.vista')::int,
       'Rampa da garagem',
       'Tem água na rampa da garagem',
       p_id_solicitacao => '00000000-0000-0000-0000-000000003213',
       p_complementos => '[{"pergunta":"Outra?","resposta":"Outra resposta."}]'::jsonb) $$,
  $$ SELECT numero, TRUE FROM envio_duplo $$,
  'reenvio com mesmo id_solicitacao devolve o mesmo número e ja_existia verdadeiro'
);

RESET ROLE;
SELECT results_eq(
  $$ SELECT ordem, pergunta::text, resposta::text
     FROM complementos_ocorrencia
     WHERE ocorrencia_id = current_setting('teste.oc_dupla')::int
     ORDER BY ordem $$,
  $$ VALUES
    (1::smallint, repeat('p', 160), repeat('r', 500)),
    (2::smallint, 'Quando começou?', 'Há uma hora.') $$,
  'reenvio idempotente não duplica nem sobrescreve os complementos originais'
);

-- Registro com 1 complemento
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000003201","role":"authenticated"}';
SELECT ok(
  (SELECT NOT ja_existia FROM registrar_ocorrencia(
     current_setting('teste.vista')::int,
     'Elevador social',
     'Porta faz barulho ao fechar',
     p_id_solicitacao => '00000000-0000-0000-0000-000000003214',
     p_complementos => '[{"pergunta":"Em qual andar?","resposta":"No 3º andar."}]'::jsonb)),
  'registro com 1 complemento devolve ja_existia falso'
);

RESET ROLE;
SELECT set_config('teste.oc_simples', id::text, TRUE) FROM ocorrencias
WHERE id_solicitacao = '00000000-0000-0000-0000-000000003214';
SELECT is(
  (SELECT count(*) FROM complementos_ocorrencia WHERE ocorrencia_id = current_setting('teste.oc_simples')::int),
  1::bigint,
  'registro com 1 complemento grava exatamente uma linha em complementos_ocorrencia'
);

-- 4. Recusas na validação de p_complementos em registrar_ocorrencia
RESET ROLE;
SELECT set_config('teste.total_antes_recusas', count(*)::text, TRUE) FROM ocorrencias;

SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000003201","role":"authenticated"}';

SELECT throws_ok(
  $$ SELECT * FROM registrar_ocorrencia(current_setting('teste.vista')::int, 'Portaria', 'Relato',
       p_complementos => '{"pergunta":"A?","resposta":"B"}'::jsonb) $$,
  '23514', NULL, 'recusa p_complementos que não é lista JSON'
);
SELECT throws_ok(
  $$ SELECT * FROM registrar_ocorrencia(current_setting('teste.vista')::int, 'Portaria', 'Relato',
       p_complementos => '[{"pergunta":"1?","resposta":"a"},{"pergunta":"2?","resposta":"b"},{"pergunta":"3?","resposta":"c"}]'::jsonb) $$,
  '23514', NULL, 'recusa mais de 2 complementos'
);
SELECT throws_ok(
  $$ SELECT * FROM registrar_ocorrencia(current_setting('teste.vista')::int, 'Portaria', 'Relato',
       p_complementos => '["texto"]'::jsonb) $$,
  '23514', NULL, 'recusa item que não é objeto JSON'
);
SELECT throws_ok(
  $$ SELECT * FROM registrar_ocorrencia(current_setting('teste.vista')::int, 'Portaria', 'Relato',
       p_complementos => '[{"resposta":"Sim"}]'::jsonb) $$,
  '23514', NULL, 'recusa complemento sem pergunta'
);
SELECT throws_ok(
  $$ SELECT * FROM registrar_ocorrencia(current_setting('teste.vista')::int, 'Portaria', 'Relato',
       p_complementos => '[{"pergunta":"Continua?"}]'::jsonb) $$,
  '23514', NULL, 'recusa complemento sem resposta'
);
SELECT throws_ok(
  $$ SELECT * FROM registrar_ocorrencia(current_setting('teste.vista')::int, 'Portaria', 'Relato',
       p_complementos => '[{"pergunta":"Continua?","resposta":123}]'::jsonb) $$,
  '23514', NULL, 'recusa resposta que não é texto'
);
SELECT throws_ok(
  $$ SELECT * FROM registrar_ocorrencia(current_setting('teste.vista')::int, 'Portaria', 'Relato',
       p_complementos => '[{"pergunta":"   ","resposta":"Sim"}]'::jsonb) $$,
  '23514', NULL, 'recusa pergunta só com espaços'
);
SELECT throws_ok(
  $$ SELECT * FROM registrar_ocorrencia(current_setting('teste.vista')::int, 'Portaria', 'Relato',
       p_complementos => '[{"pergunta":"Continua?","resposta":" \n "}]'::jsonb) $$,
  '23514', NULL, 'recusa resposta só com espaços'
);
SELECT throws_ok(
  $$ SELECT * FROM registrar_ocorrencia(current_setting('teste.vista')::int, 'Portaria', 'Relato',
       p_complementos => jsonb_build_array(jsonb_build_object('pergunta', repeat('p', 161), 'resposta', 'Sim'))) $$,
  '23514', NULL, 'recusa pergunta acima de 160 caracteres'
);
SELECT throws_ok(
  $$ SELECT * FROM registrar_ocorrencia(current_setting('teste.vista')::int, 'Portaria', 'Relato',
       p_complementos => jsonb_build_array(jsonb_build_object('pergunta', 'Onde?', 'resposta', repeat('r', 501)))) $$,
  '23514', NULL, 'recusa resposta acima de 500 caracteres'
);

RESET ROLE;
SELECT is(
  (SELECT count(*) FROM ocorrencias),
  current_setting('teste.total_antes_recusas')::bigint,
  'nenhuma ocorrência é gravada quando p_complementos falha'
);

-- 5. Restrições diretas na tabela
SELECT throws_ok(
  $$ INSERT INTO complementos_ocorrencia (ocorrencia_id, ordem, pergunta, resposta)
     VALUES (current_setting('teste.oc_simples')::int, 3, 'Pergunta?', 'Resposta') $$,
  '23514', NULL, 'tabela recusa ordem 3'
);
SELECT throws_ok(
  $$ INSERT INTO complementos_ocorrencia (ocorrencia_id, ordem, pergunta, resposta)
     VALUES (current_setting('teste.oc_simples')::int, 1, 'Outra?', 'Outra resposta') $$,
  '23505', NULL, 'tabela recusa ordem repetida na mesma ocorrência'
);
SELECT throws_ok(
  $$ INSERT INTO complementos_ocorrencia (ocorrencia_id, ordem, pergunta, resposta)
     VALUES (current_setting('teste.oc_simples')::int, 2, repeat('p', 161), 'Resposta') $$,
  '22001', NULL, 'tabela recusa pergunta acima de 160 caracteres'
);
SELECT throws_ok(
  $$ INSERT INTO complementos_ocorrencia (ocorrencia_id, ordem, pergunta, resposta)
     VALUES (current_setting('teste.oc_simples')::int, 2, 'Pergunta?', repeat('r', 501)) $$,
  '22001', NULL, 'tabela recusa resposta acima de 500 caracteres'
);
SELECT throws_ok(
  $$ INSERT INTO complementos_ocorrencia (ocorrencia_id, ordem, pergunta, resposta)
     VALUES (current_setting('teste.oc_simples')::int, 2, 'Pergunta?', '   ') $$,
  '23514', NULL, 'tabela recusa resposta só com espaços'
);

-- 6. RLS, isolamento entre moradores/condomínios, prestador e conta banida
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000003201","role":"authenticated"}';
SELECT is(
  (SELECT count(*) FROM complementos_ocorrencia
   WHERE ocorrencia_id IN (current_setting('teste.oc_dupla')::int, current_setting('teste.oc_simples')::int)),
  3::bigint,
  'morador vê os complementos das próprias ocorrências'
);

SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000003203","role":"authenticated"}';
SELECT is(
  (SELECT count(*) FROM complementos_ocorrencia
   WHERE ocorrencia_id IN (current_setting('teste.oc_dupla')::int, current_setting('teste.oc_simples')::int)),
  3::bigint,
  'síndico do Vista vê os complementos das ocorrências do Vista'
);
SELECT lives_ok(
  $$ SELECT * FROM registrar_ocorrencia(
       current_setting('teste.vista')::int, 'Portaria', 'Relato do síndico',
       p_complementos => '[{"pergunta":"Desde quando?","resposta":"Desde cedo."}]'::jsonb) $$,
  'síndico também pode registrar relato próprio com complemento'
);

SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000003202","role":"authenticated"}';
SELECT is(
  (SELECT count(*) FROM complementos_ocorrencia
   WHERE ocorrencia_id IN (current_setting('teste.oc_dupla')::int, current_setting('teste.oc_simples')::int)),
  0::bigint,
  'outro morador do Vista não vê complementos de relatos de terceiros'
);
SELECT throws_ok(
  $$ INSERT INTO complementos_ocorrencia (ocorrencia_id, ordem, pergunta, resposta)
     VALUES (current_setting('teste.oc_simples')::int, 2, 'Invasão?', 'Não') $$,
  '42501', NULL, 'outro morador do Vista não insere complemento em ocorrência alheia'
);

SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000003203","role":"authenticated"}';
SELECT throws_ok(
  $$ INSERT INTO complementos_ocorrencia (ocorrencia_id, ordem, pergunta, resposta)
     VALUES (current_setting('teste.oc_simples')::int, 2, 'Edição?', 'Não') $$,
  '42501', NULL, 'síndico não insere complemento em ocorrência criada por morador'
);

RESET ROLE;
UPDATE ocorrencias SET status = 'em_andamento' WHERE id = current_setting('teste.oc_simples')::int;
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000003201","role":"authenticated"}';
SELECT throws_ok(
  $$ INSERT INTO complementos_ocorrencia (ocorrencia_id, ordem, pergunta, resposta)
     VALUES (current_setting('teste.oc_simples')::int, 2, 'Tardia?', 'Sim') $$,
  '42501', NULL, 'morador não insere complemento direto em ocorrência que não está mais registrada'
);

RESET ROLE;
UPDATE ocorrencias SET criado_em = now() - interval '1 second'
WHERE id = current_setting('teste.oc_sem')::int;
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000003201","role":"authenticated"}';
SELECT throws_ok(
  $$ INSERT INTO complementos_ocorrencia (ocorrencia_id, ordem, pergunta, resposta)
     VALUES (current_setting('teste.oc_sem')::int, 1, 'Tardia?', 'Sim') $$,
  '42501', NULL, 'morador não insere complemento direto em ocorrência existente de outra transação'
);

SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000003204","role":"authenticated"}';
SELECT is(
  (SELECT count(*) FROM complementos_ocorrencia
   WHERE ocorrencia_id IN (current_setting('teste.oc_dupla')::int, current_setting('teste.oc_simples')::int)),
  0::bigint,
  'síndico do Aurora não vê complementos do Vista'
);

SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000003205","role":"authenticated"}';
SELECT is(
  (SELECT count(*) FROM complementos_ocorrencia
   WHERE ocorrencia_id IN (current_setting('teste.oc_dupla')::int, current_setting('teste.oc_simples')::int)),
  0::bigint,
  'prestador ativo não vê complementos de ocorrências'
);
SELECT throws_ok(
  $$ SELECT * FROM registrar_ocorrencia(
       current_setting('teste.vista')::int, 'Portaria', 'Relato do prestador',
       p_complementos => '[{"pergunta":"Onde?","resposta":"Aqui."}]'::jsonb) $$,
  '42501', NULL, 'prestador ativo não registra ocorrência com complementos'
);

SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000003201","role":"authenticated"}';
SELECT throws_ok(
  $$ UPDATE complementos_ocorrencia SET resposta = 'Alterada'
     WHERE ocorrencia_id = current_setting('teste.oc_dupla')::int $$,
  '42501', NULL, 'morador não atualiza complementos já gravados'
);
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000003203","role":"authenticated"}';
SELECT throws_ok(
  $$ DELETE FROM complementos_ocorrencia
     WHERE ocorrencia_id = current_setting('teste.oc_dupla')::int $$,
  '42501', NULL, 'síndico não apaga complementos já gravados'
);

-- Conta bloqueada (banned_until no futuro) com token ainda válido não lê nem registra
RESET ROLE;
UPDATE auth.users SET banned_until = now() + interval '1 day'
WHERE id IN ('00000000-0000-0000-0000-000000003201', '00000000-0000-0000-0000-000000003203');

SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000003201","role":"authenticated"}';
SELECT is(
  (SELECT count(*) FROM complementos_ocorrencia WHERE ocorrencia_id = current_setting('teste.oc_dupla')::int),
  0::bigint,
  'morador banido não vê os próprios complementos'
);
SELECT throws_ok(
  $$ SELECT * FROM registrar_ocorrencia(
       current_setting('teste.vista')::int, 'Portaria', 'Relato banido',
       p_complementos => '[{"pergunta":"Onde?","resposta":"Portaria"}]'::jsonb) $$,
  '42501', NULL, 'morador banido não registra ocorrência com complementos'
);

SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000003203","role":"authenticated"}';
SELECT is(
  (SELECT count(*) FROM complementos_ocorrencia WHERE ocorrencia_id = current_setting('teste.oc_dupla')::int),
  0::bigint,
  'síndico banido não vê complementos da fila'
);

-- ON DELETE CASCADE ao apagar ocorrência como dono da tabela
RESET ROLE;
DELETE FROM ocorrencias WHERE id = current_setting('teste.oc_dupla')::int;
SELECT is(
  (SELECT count(*) FROM complementos_ocorrencia WHERE ocorrencia_id = current_setting('teste.oc_dupla')::int),
  0::bigint,
  'apagar a ocorrência remove os complementos vinculados em cascata'
);

SELECT * FROM finish();
ROLLBACK;
