-- ORB-133: a conclusão entra em eventos_ocorrencia. Cada tipo tem os seus campos (o encaminhamento tem
-- responsável e não tem nota; a conclusão tem nota e não tem responsável), há uma conclusão só por ocorrência
-- e a nota, como o resto do evento, não se altera.
BEGIN;
SELECT plan(20);

SELECT columns_are('public', 'eventos_ocorrencia',
  ARRAY['id', 'ocorrencia_id', 'tipo', 'autor_id', 'responsavel_id', 'criado_em', 'nota',
        'prioridade_anterior', 'prioridade_nova'],
  'a tabela ganha a nota e as colunas de prioridade');
SELECT col_type_is('public', 'eventos_ocorrencia', 'nota', 'text', 'a nota é texto');
SELECT col_is_null('public', 'eventos_ocorrencia', 'responsavel_id', 'o responsável pode ser nulo (na conclusão)');
SELECT has_index('public', 'eventos_ocorrencia', 'idx_eventos_ocorrencia_uma_conclusao', ARRAY['ocorrencia_id'],
  'há o índice de uma conclusão por ocorrência');
SELECT is(
  (SELECT indisunique AND pg_get_expr(indpred, indrelid) LIKE '%conclusao%'
   FROM pg_index WHERE indexrelid = 'public.idx_eventos_ocorrencia_uma_conclusao'::regclass),
  TRUE,
  'o índice é único e vale só para a conclusão'
);

INSERT INTO auth.users (id) VALUES
  ('00000000-0000-0000-0000-000000004201'),  -- autor
  ('00000000-0000-0000-0000-000000004202');  -- responsável
WITH nova AS (
  INSERT INTO ocorrencias (condominio_id, local, descricao)
  SELECT id, 'Hall', 'Lâmpada apagada' FROM condominios WHERE nome = 'Vista'
  RETURNING id)
SELECT set_config('teste.ocorrencia', id::text, TRUE) FROM nova;

-- cada tipo com os seus campos
SELECT lives_ok(
  $$ INSERT INTO eventos_ocorrencia (ocorrencia_id, tipo, autor_id, responsavel_id)
     VALUES (current_setting('teste.ocorrencia')::int, 'encaminhamento',
             '00000000-0000-0000-0000-000000004201', '00000000-0000-0000-0000-000000004202') $$,
  'o encaminhamento continua entrando como antes'
);
SELECT throws_ok(
  $$ INSERT INTO eventos_ocorrencia (ocorrencia_id, tipo, autor_id)
     VALUES (current_setting('teste.ocorrencia')::int, 'encaminhamento', '00000000-0000-0000-0000-000000004201') $$,
  '23514', NULL, 'o encaminhamento sem responsável é recusado'
);
SELECT throws_ok(
  $$ INSERT INTO eventos_ocorrencia (ocorrencia_id, tipo, autor_id, responsavel_id, nota)
     VALUES (current_setting('teste.ocorrencia')::int, 'encaminhamento',
             '00000000-0000-0000-0000-000000004201', '00000000-0000-0000-0000-000000004202', 'Nota') $$,
  '23514', NULL, 'o encaminhamento não tem nota'
);
SELECT throws_ok(
  $$ INSERT INTO eventos_ocorrencia (ocorrencia_id, tipo, autor_id)
     VALUES (current_setting('teste.ocorrencia')::int, 'conclusao', '00000000-0000-0000-0000-000000004201') $$,
  '23514', NULL, 'a conclusão sem nota é recusada'
);
SELECT throws_ok(
  $$ INSERT INTO eventos_ocorrencia (ocorrencia_id, tipo, autor_id, responsavel_id, nota)
     VALUES (current_setting('teste.ocorrencia')::int, 'conclusao',
             '00000000-0000-0000-0000-000000004201', '00000000-0000-0000-0000-000000004202', 'Lâmpada trocada.') $$,
  '23514', NULL, 'a conclusão não tem responsável'
);
SELECT throws_ok(
  $$ INSERT INTO eventos_ocorrencia (ocorrencia_id, tipo, autor_id, nota)
     VALUES (current_setting('teste.ocorrencia')::int, 'conclusao', '00000000-0000-0000-0000-000000004201', ' Lâmpada trocada.') $$,
  '23514', NULL, 'a nota não começa com espaço'
);
SELECT throws_ok(
  $$ INSERT INTO eventos_ocorrencia (ocorrencia_id, tipo, autor_id, nota)
     VALUES (current_setting('teste.ocorrencia')::int, 'conclusao', '00000000-0000-0000-0000-000000004201', E'Lâmpada trocada.\n') $$,
  '23514', NULL, 'a nota não termina com quebra de linha'
);
SELECT throws_ok(
  $$ INSERT INTO eventos_ocorrencia (ocorrencia_id, tipo, autor_id, nota)
     VALUES (current_setting('teste.ocorrencia')::int, 'conclusao', '00000000-0000-0000-0000-000000004201', repeat('a', 1001)) $$,
  '23514', NULL, 'a nota tem no máximo 1000 caracteres'
);
SELECT lives_ok(
  $$ INSERT INTO eventos_ocorrencia (ocorrencia_id, tipo, autor_id, nota)
     VALUES (current_setting('teste.ocorrencia')::int, 'conclusao', '00000000-0000-0000-0000-000000004201', repeat('a', 1000)) $$,
  'a conclusão com nota de 1000 caracteres entra'
);

-- uma conclusão só
SELECT throws_ok(
  $$ INSERT INTO eventos_ocorrencia (ocorrencia_id, tipo, autor_id, nota)
     VALUES (current_setting('teste.ocorrencia')::int, 'conclusao', '00000000-0000-0000-0000-000000004202', 'Outra.') $$,
  '23505', NULL, 'a segunda conclusão da mesma ocorrência é recusada pelo banco'
);
SELECT lives_ok(
  $$ INSERT INTO eventos_ocorrencia (ocorrencia_id, tipo, autor_id, responsavel_id)
     VALUES (current_setting('teste.ocorrencia')::int, 'encaminhamento',
             '00000000-0000-0000-0000-000000004201', '00000000-0000-0000-0000-000000004202') $$,
  'o índice não limita os encaminhamentos'
);

-- a nota não se altera; o autor ainda pode sumir quando a conta sai do Auth
SELECT throws_ok(
  $$ UPDATE eventos_ocorrencia SET nota = 'Outra nota.'
     WHERE ocorrencia_id = current_setting('teste.ocorrencia')::int AND tipo = 'conclusao' $$,
  '23001', NULL, 'a nota da conclusão não muda'
);
SELECT throws_ok(
  $$ UPDATE eventos_ocorrencia SET autor_id = NULL, nota = 'Outra nota.'
     WHERE ocorrencia_id = current_setting('teste.ocorrencia')::int AND tipo = 'conclusao' $$,
  '23001', NULL, 'tirar o autor não abre caminho para mudar a nota'
);
SELECT lives_ok(
  $$ DELETE FROM auth.users WHERE id = '00000000-0000-0000-0000-000000004201' $$,
  'apagar o autor da conclusão não é barrado pelo histórico'
);
SELECT is(
  (SELECT autor_id IS NULL AND nota = repeat('a', 1000)
   FROM eventos_ocorrencia WHERE ocorrencia_id = current_setting('teste.ocorrencia')::int AND tipo = 'conclusao'),
  TRUE,
  'o autor fica nulo, e a conclusão permanece com a nota'
);

SELECT * FROM finish();
ROLLBACK;
