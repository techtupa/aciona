-- ORB-116: eventos_ocorrencia. Histórico de cada ocorrência, só de inserção: quem, quando e para quem foi.
-- Nada se apaga nem se reescreve (só o autor some, quando a conta sai do Auth), e nenhum acesso direto pela API.
BEGIN;
SELECT plan(22);

SELECT has_table('public', 'eventos_ocorrencia', 'a tabela eventos_ocorrencia existe');
SELECT columns_are('public', 'eventos_ocorrencia',
  ARRAY['id', 'ocorrencia_id', 'tipo', 'autor_id', 'responsavel_id', 'criado_em', 'nota',
        'prioridade_anterior', 'prioridade_nova'],
  'guarda a ocorrência, o tipo, o autor, o responsável, a data, a nota (ORB-133) e os níveis de prioridade (ORB-135)');
SELECT col_is_pk('public', 'eventos_ocorrencia', 'id', 'a chave é o id do evento');
SELECT has_index('public', 'eventos_ocorrencia', 'idx_eventos_ocorrencia_data', ARRAY['ocorrencia_id', 'criado_em'],
  'há índice por ocorrência e data');
SELECT is(
  (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.eventos_ocorrencia'::regclass),
  TRUE,
  'a RLS está ligada em eventos_ocorrencia'
);
SELECT is(has_table_privilege('anon', 'public.eventos_ocorrencia', 'SELECT,INSERT,UPDATE,DELETE'), FALSE,
  'anon não tem privilégio na tabela');
SELECT is(has_table_privilege('authenticated', 'public.eventos_ocorrencia', 'SELECT,INSERT,UPDATE,DELETE'), FALSE,
  'quem está logado não tem privilégio direto na tabela');

INSERT INTO auth.users (id) VALUES
  ('00000000-0000-0000-0000-000000003501'),  -- autor
  ('00000000-0000-0000-0000-000000003502'),  -- responsável
  ('00000000-0000-0000-0000-000000003503');  -- outra pessoa
WITH nova AS (
  INSERT INTO ocorrencias (condominio_id, local, descricao)
  SELECT id, 'Hall', 'Lâmpada apagada' FROM condominios WHERE nome = 'Vista'
  RETURNING id)
SELECT set_config('teste.ocorrencia', id::text, TRUE) FROM nova;

SELECT lives_ok(
  $$ INSERT INTO eventos_ocorrencia (ocorrencia_id, tipo, autor_id, responsavel_id)
     VALUES (current_setting('teste.ocorrencia')::int, 'encaminhamento',
             '00000000-0000-0000-0000-000000003501', '00000000-0000-0000-0000-000000003502') $$,
  'o encaminhamento entra no histórico'
);
SELECT is(
  (SELECT criado_em IS NOT NULL FROM eventos_ocorrencia WHERE ocorrencia_id = current_setting('teste.ocorrencia')::int),
  TRUE,
  'nasce com a data'
);
SELECT throws_ok(
  $$ INSERT INTO eventos_ocorrencia (ocorrencia_id, tipo, autor_id, responsavel_id)
     VALUES (current_setting('teste.ocorrencia')::int, 'outro_tipo',
             '00000000-0000-0000-0000-000000003501', '00000000-0000-0000-0000-000000003502') $$,
  '23514', NULL, 'o tipo é um dos conhecidos'
);

-- o histórico não se apaga nem se reescreve
SELECT throws_ok(
  $$ DELETE FROM eventos_ocorrencia WHERE ocorrencia_id = current_setting('teste.ocorrencia')::int $$,
  '23001', NULL, 'ninguém apaga um evento'
);
SELECT throws_ok(
  $$ UPDATE eventos_ocorrencia SET responsavel_id = '00000000-0000-0000-0000-000000003503'
     WHERE ocorrencia_id = current_setting('teste.ocorrencia')::int $$,
  '23001', NULL, 'o responsável de um evento não muda'
);
SELECT throws_ok(
  $$ UPDATE eventos_ocorrencia SET criado_em = criado_em - interval '1 hour'
     WHERE ocorrencia_id = current_setting('teste.ocorrencia')::int $$,
  '23001', NULL, 'a data de um evento não muda'
);
SELECT throws_ok(
  $$ UPDATE eventos_ocorrencia SET autor_id = '00000000-0000-0000-0000-000000003503'
     WHERE ocorrencia_id = current_setting('teste.ocorrencia')::int $$,
  '23001', NULL, 'o autor não é trocado por outra pessoa'
);
SELECT throws_ok(
  $$ UPDATE eventos_ocorrencia SET autor_id = NULL, criado_em = criado_em - interval '1 hour'
     WHERE ocorrencia_id = current_setting('teste.ocorrencia')::int $$,
  '23001', NULL, 'tirar o autor não abre caminho para mudar o resto'
);

-- as chaves não levam o histórico junto
SELECT throws_ok(
  $$ DELETE FROM auth.users WHERE id = '00000000-0000-0000-0000-000000003502' $$,
  '23503', NULL, 'quem é responsável num evento não se apaga do Auth'
);
SELECT throws_ok(
  $$ DELETE FROM ocorrencias WHERE id = current_setting('teste.ocorrencia')::int $$,
  '23503', NULL, 'a ocorrência com histórico não se apaga'
);

-- o autor sai do Auth: o nome some do histórico, o evento fica
SELECT lives_ok(
  $$ DELETE FROM auth.users WHERE id = '00000000-0000-0000-0000-000000003501' $$,
  'apagar o autor não é barrado pelo histórico'
);
SELECT is(
  (SELECT autor_id IS NULL AND responsavel_id = '00000000-0000-0000-0000-000000003502'
   FROM eventos_ocorrencia WHERE ocorrencia_id = current_setting('teste.ocorrencia')::int),
  TRUE,
  'o autor fica nulo, e o evento permanece com o responsável'
);
SELECT throws_ok(
  $$ UPDATE eventos_ocorrencia SET autor_id = '00000000-0000-0000-0000-000000003503'
     WHERE ocorrencia_id = current_setting('teste.ocorrencia')::int $$,
  '23001', NULL, 'um autor que sumiu não é substituído'
);

-- ninguém acessa a tabela direto pela API
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000003503","role":"authenticated"}';
SELECT throws_ok($$ SELECT * FROM eventos_ocorrencia $$, '42501', NULL, 'quem está logado não lê a tabela');
SELECT throws_ok(
  $$ INSERT INTO eventos_ocorrencia (ocorrencia_id, tipo, responsavel_id)
     VALUES (current_setting('teste.ocorrencia')::int, 'encaminhamento', '00000000-0000-0000-0000-000000003503') $$,
  '42501', NULL, 'quem está logado não grava na tabela'
);
RESET ROLE;

SELECT * FROM finish();
ROLLBACK;
