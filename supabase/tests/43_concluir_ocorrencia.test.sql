-- ORB-133: concluir_ocorrencia. Concluem o síndico do condomínio e o responsável do último encaminhamento
-- com vínculo no condomínio, os dois com a conta ativa. Quem registrou e enxerga a ocorrência, sem ser
-- síndico nem responsável, recebe 42501; qualquer outro caso, P0002, sem revelar que o número existe.
-- A conclusão grava resolvida e o evento juntos; a mesma pessoa com a mesma nota não grava de novo.
BEGIN;
SELECT plan(46);

SELECT has_function('public', 'concluir_ocorrencia', ARRAY['text', 'text'], 'concluir_ocorrencia existe');
SELECT is_definer('public', 'concluir_ocorrencia', ARRAY['text', 'text'], 'é SECURITY DEFINER');
SELECT volatility_is('public', 'concluir_ocorrencia', ARRAY['text', 'text'], 'volatile', 'é VOLATILE: grava');
SELECT is(
  (SELECT proconfig FROM pg_proc WHERE oid = 'public.concluir_ocorrencia(text,text)'::regprocedure),
  ARRAY['search_path=""'],
  'o search_path é vazio'
);
SELECT is(has_function_privilege('authenticated', 'public.concluir_ocorrencia(text,text)', 'EXECUTE'), TRUE,
  'quem está logado executa');
SELECT is(has_function_privilege('anon', 'public.concluir_ocorrencia(text,text)', 'EXECUTE'), FALSE,
  'anon não executa (nem por PUBLIC)');
SELECT is(
  pg_get_function_result('public.concluir_ocorrencia(text,text)'::regprocedure),
  'TABLE(numero text, status text, conclusao jsonb, historico jsonb, alterado boolean)',
  'devolve a conclusão, o histórico e se houve mudança'
);

-- Vista: Sérgio (síndico), Sandra (síndica bloqueada), Marta (moradora, autora dos relatos),
-- Ana (prestadora responsável), Bruno (prestador responsável e bloqueado), Carla (moradora responsável),
-- Pedro (prestador sem atribuição), Lia (responsável que perde o vínculo), Inácio (morador que não registrou),
-- Rui (registrou como morador e hoje é prestador), Dora (prestadora responsável, sem perfil). Aurora: Tânia (síndica).
INSERT INTO auth.users (id, banned_until) VALUES
  ('00000000-0000-0000-0000-000000004301', NULL),                      -- Sérgio
  ('00000000-0000-0000-0000-000000004302', now() + interval '1 day'),  -- Sandra, bloqueada
  ('00000000-0000-0000-0000-000000004303', NULL),                      -- Tânia
  ('00000000-0000-0000-0000-000000004304', NULL),                      -- Marta
  ('00000000-0000-0000-0000-000000004305', NULL),                      -- Ana
  ('00000000-0000-0000-0000-000000004306', now() + interval '1 day'),  -- Bruno, bloqueado
  ('00000000-0000-0000-0000-000000004307', NULL),                      -- Carla
  ('00000000-0000-0000-0000-000000004308', NULL),                      -- Pedro
  ('00000000-0000-0000-0000-000000004309', NULL),                      -- Lia
  ('00000000-0000-0000-0000-000000004310', NULL),                      -- Inácio
  ('00000000-0000-0000-0000-000000004311', NULL),                      -- Rui
  ('00000000-0000-0000-0000-000000004312', NULL);                      -- Dora, sem perfil
SELECT set_config('teste.vista', id::text, TRUE) FROM condominios WHERE nome = 'Vista';
SELECT set_config('teste.aurora', id::text, TRUE) FROM condominios WHERE nome = 'Aurora';
INSERT INTO perfis (id, nome_completo) VALUES
  ('00000000-0000-0000-0000-000000004301', 'Sérgio Síndico'),
  ('00000000-0000-0000-0000-000000004304', 'Marta Moradora'),
  ('00000000-0000-0000-0000-000000004305', 'Ana Prestadora'),
  ('00000000-0000-0000-0000-000000004307', 'Carla Moradora');
INSERT INTO vinculos (usuario_id, condominio_id, papel) VALUES
  ('00000000-0000-0000-0000-000000004301', current_setting('teste.vista')::int, 'sindico'),
  ('00000000-0000-0000-0000-000000004302', current_setting('teste.vista')::int, 'sindico'),
  ('00000000-0000-0000-0000-000000004303', current_setting('teste.aurora')::int, 'sindico'),
  ('00000000-0000-0000-0000-000000004304', current_setting('teste.vista')::int, 'morador'),
  ('00000000-0000-0000-0000-000000004305', current_setting('teste.vista')::int, 'prestador'),
  ('00000000-0000-0000-0000-000000004306', current_setting('teste.vista')::int, 'prestador'),
  ('00000000-0000-0000-0000-000000004307', current_setting('teste.vista')::int, 'morador'),
  ('00000000-0000-0000-0000-000000004308', current_setting('teste.vista')::int, 'prestador'),
  ('00000000-0000-0000-0000-000000004309', current_setting('teste.vista')::int, 'prestador'),
  ('00000000-0000-0000-0000-000000004310', current_setting('teste.vista')::int, 'morador'),
  ('00000000-0000-0000-0000-000000004311', current_setting('teste.vista')::int, 'morador'),
  ('00000000-0000-0000-0000-000000004312', current_setting('teste.vista')::int, 'prestador');

-- Marta registra os relatos; Rui registra um e depois vira prestador
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000004304","role":"authenticated"}';
SELECT set_config('teste.registrada', numero, TRUE) FROM registrar_ocorrencia(current_setting('teste.vista')::int, 'Hall', 'Relato A');
SELECT set_config('teste.ana', numero, TRUE) FROM registrar_ocorrencia(current_setting('teste.vista')::int, 'Hall', 'Relato B');
SELECT set_config('teste.carla', numero, TRUE) FROM registrar_ocorrencia(current_setting('teste.vista')::int, 'Hall', 'Relato C');
SELECT set_config('teste.lia', numero, TRUE) FROM registrar_ocorrencia(current_setting('teste.vista')::int, 'Hall', 'Relato D');
SELECT set_config('teste.bruno', numero, TRUE) FROM registrar_ocorrencia(current_setting('teste.vista')::int, 'Hall', 'Relato E');
SELECT set_config('teste.livre', numero, TRUE) FROM registrar_ocorrencia(current_setting('teste.vista')::int, 'Hall', 'Relato F');
SELECT set_config('teste.antiga', numero, TRUE) FROM registrar_ocorrencia(current_setting('teste.vista')::int, 'Hall', 'Relato G');
SELECT set_config('teste.dora', numero, TRUE) FROM registrar_ocorrencia(current_setting('teste.vista')::int, 'Hall', 'Relato I');
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000004311","role":"authenticated"}';
SELECT set_config('teste.rui', numero, TRUE) FROM registrar_ocorrencia(current_setting('teste.vista')::int, 'Hall', 'Relato H');
RESET ROLE;
UPDATE vinculos SET papel = 'prestador' WHERE usuario_id = '00000000-0000-0000-0000-000000004311';
-- a resolvida antiga, sem conclusão (como a AC-0004)
UPDATE ocorrencias SET status = 'resolvida' WHERE formatar_numero(id) = current_setting('teste.antiga');
-- os encaminhamentos, gravados como o encaminhar_ocorrencia grava
UPDATE ocorrencias SET status = 'em_andamento'
WHERE formatar_numero(id) IN (current_setting('teste.ana'), current_setting('teste.carla'),
                              current_setting('teste.lia'), current_setting('teste.bruno'), current_setting('teste.dora'));
INSERT INTO eventos_ocorrencia (ocorrencia_id, tipo, autor_id, responsavel_id)
SELECT id_do_numero(n), 'encaminhamento', '00000000-0000-0000-0000-000000004301'::uuid, r::uuid
FROM (VALUES (current_setting('teste.ana'), '00000000-0000-0000-0000-000000004305'),
             (current_setting('teste.carla'), '00000000-0000-0000-0000-000000004307'),
             (current_setting('teste.lia'), '00000000-0000-0000-0000-000000004309'),
             (current_setting('teste.bruno'), '00000000-0000-0000-0000-000000004306'),
             (current_setting('teste.dora'), '00000000-0000-0000-0000-000000004312')) AS e (n, r);
-- Lia perde o vínculo: continua responsável, mas não conclui
DELETE FROM vinculos WHERE usuario_id = '00000000-0000-0000-0000-000000004309';

-- o responsável prestador conclui, mesmo sem enxergar a ocorrência pela RLS
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000004305","role":"authenticated"}';
SELECT is((SELECT count(*) FROM ocorrencias WHERE formatar_numero(id) = current_setting('teste.ana')), 0::bigint,
  'a prestadora não enxerga a ocorrência pela RLS');
SELECT results_eq(
  $$ SELECT numero, status, conclusao ->> 'nota', conclusao -> 'autor' ->> 'usuario_id',
            conclusao -> 'autor' ->> 'nome_completo', conclusao ->> 'criado_em' IS NOT NULL, historico, alterado
     FROM concluir_ocorrencia(current_setting('teste.ana'), '  Disjuntor trocado.  ') $$,
  $$ VALUES (current_setting('teste.ana'), 'resolvida', 'Disjuntor trocado.', '00000000-0000-0000-0000-000000004305',
             'Ana Prestadora', TRUE, NULL::jsonb, TRUE) $$,
  'a responsável conclui: resolvida, nota sem os espaços das pontas, ela como autora e sem histórico (não é síndica)'
);
SELECT results_eq(
  $$ SELECT status, conclusao ->> 'nota', alterado FROM concluir_ocorrencia(current_setting('teste.ana'), 'Disjuntor trocado.') $$,
  $$ VALUES ('resolvida', 'Disjuntor trocado.', FALSE) $$,
  'a mesma pessoa com a mesma nota não grava de novo'
);
SELECT throws_ok(
  $$ SELECT * FROM concluir_ocorrencia(current_setting('teste.ana'), 'Disjuntor e tomada trocados.') $$,
  '23505', NULL, 'a mesma pessoa com outra nota é conflito'
);
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000004301","role":"authenticated"}';
SELECT throws_ok(
  $$ SELECT * FROM concluir_ocorrencia(current_setting('teste.ana'), 'Disjuntor trocado.') $$,
  '23505', NULL, 'outra pessoa com a mesma nota é conflito'
);
RESET ROLE;
SELECT results_eq(
  $$ SELECT o.status::text, e.autor_id, e.nota, e.responsavel_id
     FROM ocorrencias o JOIN eventos_ocorrencia e ON e.ocorrencia_id = o.id AND e.tipo = 'conclusao'
     WHERE formatar_numero(o.id) = current_setting('teste.ana') $$,
  $$ VALUES ('resolvida', '00000000-0000-0000-0000-000000004305'::uuid, 'Disjuntor trocado.', NULL::uuid) $$,
  'há uma conclusão só, apesar da repetição e dos conflitos'
);

-- a responsável moradora conclui, com nota de 1000 caracteres
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000004307","role":"authenticated"}';
SELECT results_eq(
  $$ SELECT status, char_length(conclusao ->> 'nota'), alterado FROM concluir_ocorrencia(current_setting('teste.carla'), repeat('a', 1000)) $$,
  $$ VALUES ('resolvida', 1000, TRUE) $$,
  'a responsável moradora conclui, com a nota no limite'
);

-- a responsável sem perfil conclui: o autor vem com o id e o nome nulo
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000004312","role":"authenticated"}';
SELECT results_eq(
  $$ SELECT status, conclusao -> 'autor', alterado FROM concluir_ocorrencia(current_setting('teste.dora'), 'Tomada trocada.') $$,
  $$ VALUES ('resolvida', '{"usuario_id": "00000000-0000-0000-0000-000000004312", "nome_completo": null}'::jsonb, TRUE) $$,
  'quem conclui sem perfil: o autor vem com o nome nulo'
);

-- o síndico conclui uma registrada, sem encaminhamento, e recebe o histórico
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000004301","role":"authenticated"}';
SELECT results_eq(
  $$ SELECT status, conclusao ->> 'nota', conclusao -> 'autor' ->> 'nome_completo',
            jsonb_array_length(historico), historico -> 1 ->> 'tipo', historico -> 1 ->> 'nota', alterado
     FROM concluir_ocorrencia(current_setting('teste.registrada'), 'Lâmpada trocada.') $$,
  $$ VALUES ('resolvida', 'Lâmpada trocada.', 'Sérgio Síndico', 2, 'conclusao', 'Lâmpada trocada.', TRUE) $$,
  'o síndico conclui a registrada e recebe o histórico com o registro e a conclusão'
);
SELECT results_eq(
  $$ SELECT historico -> 0 ->> 'tipo', historico -> 0 -> 'autor' ->> 'nome_completo'
     FROM concluir_ocorrencia(current_setting('teste.registrada'), 'Lâmpada trocada.') $$,
  $$ VALUES ('registro', 'Marta Moradora') $$,
  'o histórico começa pelo registro, com quem registrou'
);
-- Lia perdeu o vínculo: o síndico conclui no lugar dela, em seu próprio nome
SELECT results_eq(
  $$ SELECT status, conclusao -> 'autor' ->> 'usuario_id', alterado
     FROM concluir_ocorrencia(current_setting('teste.lia'), 'Vazamento resolvido pelo síndico.') $$,
  $$ VALUES ('resolvida', '00000000-0000-0000-0000-000000004301', TRUE) $$,
  'o síndico conclui a ocorrência da responsável sem vínculo, em seu próprio nome'
);
SELECT throws_ok(
  $$ SELECT * FROM concluir_ocorrencia(current_setting('teste.antiga'), 'Concluída agora.') $$,
  '23505', NULL, 'a resolvida antiga, sem conclusão, é conflito'
);

-- a conclusão não muda o responsável, e encaminhar a resolvida continua recusado
SELECT results_eq(
  $$ SELECT responsavel ->> 'usuario_id' FROM encaminhamento_da_ocorrencia((SELECT id FROM ocorrencias WHERE formatar_numero(id) = current_setting('teste.ana'))) $$,
  $$ VALUES ('00000000-0000-0000-0000-000000004305') $$,
  'a responsável continua a mesma depois da conclusão'
);
SELECT throws_ok(
  $$ SELECT * FROM encaminhar_ocorrencia(current_setting('teste.registrada')) $$,
  '23505', NULL, 'a concluída não é assumida'
);
SELECT throws_ok(
  $$ SELECT * FROM encaminhar_ocorrencia(current_setting('teste.ana'), '00000000-0000-0000-0000-000000004307') $$,
  '23505', NULL, 'a concluída não é delegada a outra pessoa'
);

-- a nota é conferida depois do acesso e antes de gravar
SELECT throws_ok($$ SELECT * FROM concluir_ocorrencia(current_setting('teste.livre'), '') $$,
  '22023', 'Descreva o que foi feito.', 'nota vazia');
SELECT throws_ok($$ SELECT * FROM concluir_ocorrencia(current_setting('teste.livre'), E'  \n\t ') $$,
  '22023', 'Descreva o que foi feito.', 'nota só com espaços');
SELECT throws_ok($$ SELECT * FROM concluir_ocorrencia(current_setting('teste.livre'), NULL) $$,
  '22023', 'Descreva o que foi feito.', 'nota nula');
SELECT throws_ok($$ SELECT * FROM concluir_ocorrencia(current_setting('teste.livre'), repeat('a', 1001)) $$,
  '22023', 'Use no máximo 1000 caracteres.', 'nota com 1001 caracteres');
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000004307","role":"authenticated"}';
SELECT results_eq(
  $$ SELECT char_length(conclusao ->> 'nota'), alterado
     FROM concluir_ocorrencia(current_setting('teste.carla'), '  ' || repeat('a', 1000) || E'\n') $$,
  $$ VALUES (1000, FALSE) $$,
  'mil caracteres com espaços nas pontas ainda cabem (a conta é depois de tirar os espaços)'
);
RESET ROLE;
SELECT results_eq(
  $$ SELECT o.status::text, (SELECT count(*) FROM eventos_ocorrencia e WHERE e.ocorrencia_id = o.id)
     FROM ocorrencias o WHERE formatar_numero(o.id) = current_setting('teste.livre') $$,
  $$ VALUES ('registrada', 0::bigint) $$,
  'as notas recusadas preservam o estado'
);

-- quem registrou e enxerga, sem ser síndico nem responsável: 42501
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000004304","role":"authenticated"}';
SELECT throws_ok($$ SELECT * FROM concluir_ocorrencia(current_setting('teste.livre'), 'Resolvido.') $$,
  '42501', NULL, 'a moradora que registrou não conclui');
SELECT throws_ok($$ SELECT * FROM concluir_ocorrencia(current_setting('teste.livre'), '') $$,
  '42501', NULL, 'para quem não conclui, o acesso vem antes da nota');

-- qualquer outro caso: P0002, com a mesma mensagem de um número que não existe
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000004310","role":"authenticated"}';
SELECT throws_ok($$ SELECT * FROM concluir_ocorrencia(current_setting('teste.livre'), 'Resolvido.') $$,
  'P0002', format('Ocorrência %s não encontrada.', current_setting('teste.livre')), 'o morador que não registrou');
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000004308","role":"authenticated"}';
SELECT throws_ok($$ SELECT * FROM concluir_ocorrencia(current_setting('teste.livre'), 'Resolvido.') $$,
  'P0002', format('Ocorrência %s não encontrada.', current_setting('teste.livre')), 'o prestador sem atribuição');
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000004305","role":"authenticated"}';
SELECT throws_ok($$ SELECT * FROM concluir_ocorrencia(current_setting('teste.livre'), 'Resolvido.') $$,
  'P0002', format('Ocorrência %s não encontrada.', current_setting('teste.livre')), 'a responsável de outra ocorrência');
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000004309","role":"authenticated"}';
SELECT throws_ok($$ SELECT * FROM concluir_ocorrencia(current_setting('teste.lia'), 'Resolvido.') $$,
  'P0002', format('Ocorrência %s não encontrada.', current_setting('teste.lia')), 'a responsável que perdeu o vínculo');
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000004306","role":"authenticated"}';
SELECT throws_ok($$ SELECT * FROM concluir_ocorrencia(current_setting('teste.bruno'), 'Resolvido.') $$,
  'P0002', format('Ocorrência %s não encontrada.', current_setting('teste.bruno')), 'o responsável com a conta bloqueada');
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000004302","role":"authenticated"}';
SELECT throws_ok($$ SELECT * FROM concluir_ocorrencia(current_setting('teste.livre'), 'Resolvido.') $$,
  'P0002', format('Ocorrência %s não encontrada.', current_setting('teste.livre')), 'a síndica com a conta bloqueada');
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000004303","role":"authenticated"}';
SELECT throws_ok($$ SELECT * FROM concluir_ocorrencia(current_setting('teste.livre'), 'Resolvido.') $$,
  'P0002', format('Ocorrência %s não encontrada.', current_setting('teste.livre')), 'a síndica de outro condomínio');
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000004311","role":"authenticated"}';
SELECT throws_ok($$ SELECT * FROM concluir_ocorrencia(current_setting('teste.rui'), 'Resolvido.') $$,
  'P0002', format('Ocorrência %s não encontrada.', current_setting('teste.rui')),
  'quem registrou e hoje é prestador não enxerga a ocorrência: P0002, como na RLS');
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000004301","role":"authenticated"}';
SELECT throws_ok($$ SELECT * FROM concluir_ocorrencia('AC-999999', 'Resolvido.') $$,
  'P0002', 'Ocorrência AC-999999 não encontrada.', 'número que não existe');
SELECT throws_ok($$ SELECT * FROM concluir_ocorrencia('42', 'Resolvido.') $$,
  'P0002', NULL, 'número fora do formato');
SELECT throws_ok($$ SELECT * FROM concluir_ocorrencia('AC-999999', '') $$,
  'P0002', NULL, 'número que não existe: a nota nem é conferida');
RESET ROLE;

-- o síndico bloqueado depois de concluir não repete o pedido
UPDATE auth.users SET banned_until = now() + interval '1 day' WHERE id = '00000000-0000-0000-0000-000000004301';
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000004301","role":"authenticated"}';
SELECT throws_ok($$ SELECT * FROM concluir_ocorrencia(current_setting('teste.registrada'), 'Lâmpada trocada.') $$,
  'P0002', NULL, 'bloqueado, nem repetir a própria conclusão: o acesso é conferido primeiro');
RESET ROLE;
UPDATE auth.users SET banned_until = NULL WHERE id = '00000000-0000-0000-0000-000000004301';

-- as recusas preservam o estado
SELECT results_eq(
  $$ SELECT formatar_numero(o.id), o.status::text,
            (SELECT count(*) FROM eventos_ocorrencia e WHERE e.ocorrencia_id = o.id AND e.tipo = 'conclusao')
     FROM ocorrencias o
     WHERE formatar_numero(o.id) IN (current_setting('teste.livre'), current_setting('teste.bruno'),
                                     current_setting('teste.antiga'), current_setting('teste.rui'))
     ORDER BY o.id $$,
  $$ VALUES (current_setting('teste.bruno'), 'em_andamento', 0::bigint),
            (current_setting('teste.livre'), 'registrada', 0::bigint),
            (current_setting('teste.antiga'), 'resolvida', 0::bigint),
            (current_setting('teste.rui'), 'registrada', 0::bigint) $$,
  'as recusas não gravam nada'
);
SELECT is(
  (SELECT count(*) FROM eventos_ocorrencia WHERE tipo = 'conclusao'),
  5::bigint,
  'cinco conclusões: Ana, Carla, Dora, a registrada e a da Lia'
);

-- o autor e a data vêm do servidor: a conclusão gravada é a do token
SELECT is(
  (SELECT autor_id FROM eventos_ocorrencia WHERE tipo = 'conclusao' AND ocorrencia_id = id_do_numero(current_setting('teste.carla'))),
  '00000000-0000-0000-0000-000000004307'::uuid,
  'o autor é quem estava no token'
);
SELECT is(
  (SELECT criado_em = now() FROM eventos_ocorrencia WHERE tipo = 'conclusao' AND ocorrencia_id = id_do_numero(current_setting('teste.carla'))),
  TRUE,
  'a data é a do servidor (a da transação)'
);

SELECT * FROM finish();
ROLLBACK;
