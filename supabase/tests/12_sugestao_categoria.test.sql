-- ORB-87: gravar a sugestão da IA (registrar_sugestao_categoria).
-- Categoria válida e inválida, ausência de sugestão, repetição e acesso de outro condomínio.
BEGIN;
SELECT plan(17);

INSERT INTO auth.users (id) VALUES
  ('00000000-0000-0000-0000-000000008701'),  -- morador do Vista, autor dos relatos
  ('00000000-0000-0000-0000-000000008702'),  -- outro morador do Vista
  ('00000000-0000-0000-0000-000000008703'),  -- síndico do Vista
  ('00000000-0000-0000-0000-000000008704'),  -- síndico do Aurora
  ('00000000-0000-0000-0000-000000008705');  -- morador do Aurora

SELECT set_config('teste.vista', id::text, TRUE) FROM condominios WHERE nome = 'Vista';
SELECT set_config('teste.aurora', id::text, TRUE) FROM condominios WHERE nome = 'Aurora';

INSERT INTO vinculos (usuario_id, condominio_id, papel) VALUES
  ('00000000-0000-0000-0000-000000008701', current_setting('teste.vista')::int, 'morador'),
  ('00000000-0000-0000-0000-000000008702', current_setting('teste.vista')::int, 'morador'),
  ('00000000-0000-0000-0000-000000008703', current_setting('teste.vista')::int, 'sindico'),
  ('00000000-0000-0000-0000-000000008704', current_setting('teste.aurora')::int, 'sindico'),
  ('00000000-0000-0000-0000-000000008705', current_setting('teste.aurora')::int, 'morador');

-- o morador do Vista registra três relatos
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000008701","role":"authenticated"}';
SELECT set_config('teste.ralo', numero, TRUE) FROM registrar_ocorrencia(
  current_setting('teste.vista')::int, 'Rampa da garagem', 'O ralo transbordou na rampa da garagem',
  p_id_solicitacao => '00000000-0000-0000-0000-000000008721');
SELECT set_config('teste.mancha', numero, TRUE) FROM registrar_ocorrencia(
  current_setting('teste.vista')::int, 'Teto', 'Mancha de água no teto',
  p_id_solicitacao => '00000000-0000-0000-0000-000000008722');
SELECT set_config('teste.portao', numero, TRUE) FROM registrar_ocorrencia(
  current_setting('teste.vista')::int, 'Portão da garagem', 'Portão não fecha sozinho',
  p_id_solicitacao => '00000000-0000-0000-0000-000000008723');

-- caminho feliz: categoria do catálogo, com motivo
SELECT results_eq(
  $$ SELECT * FROM registrar_sugestao_categoria(current_setting('teste.ralo'), 'hidraulica',
       'Ralo transbordando na rampa indica problema de escoamento.', 'modelo-teste') $$,
  $$ VALUES (current_setting('teste.ralo'), 'sugerida', 'hidraulica', 'Vazamentos e hidráulica',
             'Ralo transbordando na rampa indica problema de escoamento.', NULL::text, NULL::text) $$,
  'o autor grava a sugestão e recebe o estado sugerida, com nome e motivo, sem categoria final'
);

-- repetição: uma segunda sugestão não troca a primeira
SELECT results_eq(
  $$ SELECT classificacao, sugestao_slug, sugestao_motivo
     FROM registrar_sugestao_categoria(current_setting('teste.ralo'), 'eletrica', 'Outro motivo.', 'modelo-teste') $$,
  $$ VALUES ('sugerida', 'hidraulica', 'Ralo transbordando na rampa indica problema de escoamento.') $$,
  'sugestão repetida não sobrescreve a primeira e devolve o estado atual'
);

-- categoria inválida
SELECT throws_ok(
  $$ SELECT * FROM registrar_sugestao_categoria(current_setting('teste.mancha'), 'piscina', 'Motivo.') $$,
  '23503', 'A categoria "piscina" não existe no catálogo.',
  'slug fora do catálogo é recusado'
);
SELECT throws_ok(
  $$ SELECT * FROM registrar_sugestao_categoria(current_setting('teste.mancha'), 'gas', '   ') $$,
  '22023', 'A sugestão precisa de um motivo.',
  'sugestão sem motivo é recusada'
);

-- ausência de sugestão: a IA falhou ou ficou em dúvida
SELECT results_eq(
  $$ SELECT classificacao, sugestao_slug FROM registrar_sugestao_categoria(current_setting('teste.mancha'), NULL) $$,
  $$ VALUES ('a_classificar', NULL::text) $$,
  'sem sugestão, a ocorrência continua em a_classificar'
);
SELECT results_eq(
  $$ SELECT classificacao, sugestao_slug FROM registrar_sugestao_categoria(current_setting('teste.mancha'), NULL) $$,
  $$ VALUES ('a_classificar', NULL::text) $$,
  'nova tentativa sem sugestão também não muda o estado'
);

-- número que não existe ou com formato errado
SELECT throws_ok(
  $$ SELECT * FROM registrar_sugestao_categoria('AC-999999', 'gas', 'Motivo.') $$,
  'P0002', 'Ocorrência AC-999999 não encontrada.',
  'número inexistente: não encontrada (404 na API)'
);
SELECT throws_ok(
  $$ SELECT * FROM registrar_sugestao_categoria('42; DROP TABLE ocorrencias', 'gas', 'Motivo.') $$,
  'P0002', NULL,
  'número com formato errado: não encontrada'
);

-- outro morador do mesmo condomínio não sugere no relato de outra pessoa
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000008702","role":"authenticated"}';
SELECT throws_ok(
  $$ SELECT * FROM registrar_sugestao_categoria(current_setting('teste.portao'), 'portaria', 'Motivo.') $$,
  '42501', 'Sua conta não tem acesso a esta ocorrência.',
  'outro morador do Vista não grava sugestão no relato de outra pessoa'
);

-- outro condomínio
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000008704","role":"authenticated"}';
SELECT throws_ok(
  $$ SELECT * FROM registrar_sugestao_categoria(current_setting('teste.portao'), 'portaria', 'Motivo.') $$,
  '42501', 'Sua conta não tem acesso a esta ocorrência.',
  'síndico do Aurora não grava sugestão no Vista'
);
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000008705","role":"authenticated"}';
SELECT throws_ok(
  $$ SELECT * FROM registrar_sugestao_categoria(current_setting('teste.portao'), 'portaria', 'Motivo.') $$,
  '42501', 'Sua conta não tem acesso a esta ocorrência.',
  'morador do Aurora não grava sugestão no Vista'
);

-- sem login
RESET ROLE;
SET LOCAL ROLE anon;
SELECT throws_ok(
  $$ SELECT * FROM registrar_sugestao_categoria(current_setting('teste.portao'), 'portaria', 'Motivo.') $$,
  '42501', NULL,
  'quem não está logado não executa a função'
);

-- o síndico do condomínio também pode pedir a sugestão (a futura rede de segurança na abertura da fila)
RESET ROLE;
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000008703","role":"authenticated"}';
SELECT results_eq(
  $$ SELECT classificacao, sugestao_slug FROM registrar_sugestao_categoria(current_setting('teste.portao'), 'portaria',
       'Portão que não fecha é problema de acesso.') $$,
  $$ VALUES ('sugerida', 'portaria') $$,
  'o síndico do Vista grava a sugestão de um relato do Vista'
);

-- o síndico vê a sugestão e o motivo na fila
SELECT results_eq(
  $$ SELECT classificacao::text, sugestao_slug::text, sugestao_nome::text, sugestao_motivo::text, categoria::text
     FROM fila_ocorrencias WHERE numero = current_setting('teste.ralo') $$,
  $$ VALUES ('sugerida', 'hidraulica', 'Vazamentos e hidráulica',
             'Ralo transbordando na rampa indica problema de escoamento.', NULL::text) $$,
  'a fila mostra o estado, a sugestão e o motivo'
);

-- o que ficou gravado
RESET ROLE;
SELECT results_eq(
  $$ SELECT sugestao_tentativas, sugestao_tentada_em IS NOT NULL, sugestao_categoria::text
     FROM ocorrencias WHERE formatar_numero(id) = current_setting('teste.mancha') $$,
  $$ VALUES (2, TRUE, NULL::text) $$,
  'as tentativas sem sugestão ficam registradas (a rede de segurança sabe que já houve tentativa)'
);
SELECT results_eq(
  $$ SELECT sugestao_tentativas, sugestao_modelo::text, sugerida_em IS NOT NULL
     FROM ocorrencias WHERE formatar_numero(id) = current_setting('teste.ralo') $$,
  $$ VALUES (1, 'modelo-teste', TRUE) $$,
  'a sugestão guarda o modelo e a data, e a repetição não conta como nova tentativa'
);
SELECT is(
  (SELECT count(*) FROM ocorrencias WHERE id_solicitacao::text LIKE '00000000-0000-0000-0000-0000000087%'),
  3::bigint,
  'nenhuma chamada de sugestão duplicou ocorrência'
);

SELECT * FROM finish();
ROLLBACK;
