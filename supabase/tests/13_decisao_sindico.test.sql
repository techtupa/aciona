-- ORB-87: o síndico confirma ou corrige a categoria (classificar_ocorrencia).
-- Correção humana concorrente (sugestão chegando depois da decisão), morador tentando confirmar e outro condomínio.
BEGIN;
SELECT plan(15);

INSERT INTO auth.users (id) VALUES
  ('00000000-0000-0000-0000-000000008701'),  -- morador do Vista, autor dos relatos
  ('00000000-0000-0000-0000-000000008703'),  -- síndico do Vista
  ('00000000-0000-0000-0000-000000008704');  -- síndico do Aurora

SELECT set_config('teste.vista', id::text, TRUE) FROM condominios WHERE nome = 'Vista';
SELECT set_config('teste.aurora', id::text, TRUE) FROM condominios WHERE nome = 'Aurora';

INSERT INTO vinculos (usuario_id, condominio_id, papel) VALUES
  ('00000000-0000-0000-0000-000000008701', current_setting('teste.vista')::int, 'morador'),
  ('00000000-0000-0000-0000-000000008703', current_setting('teste.vista')::int, 'sindico'),
  ('00000000-0000-0000-0000-000000008704', current_setting('teste.aurora')::int, 'sindico');

-- o morador registra três relatos e dois recebem sugestão
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000008701","role":"authenticated"}';
SELECT set_config('teste.ralo', numero, TRUE) FROM registrar_ocorrencia(
  current_setting('teste.vista')::int, 'Rampa da garagem', 'O ralo transbordou na rampa da garagem',
  p_id_solicitacao => '00000000-0000-0000-0000-000000008731');
SELECT set_config('teste.cheiro', numero, TRUE) FROM registrar_ocorrencia(
  current_setting('teste.vista')::int, 'Cozinha do salão', 'Cheiro forte perto do fogão',
  p_id_solicitacao => '00000000-0000-0000-0000-000000008732');
SELECT set_config('teste.mancha', numero, TRUE) FROM registrar_ocorrencia(
  current_setting('teste.vista')::int, 'Teto', 'Mancha de água no teto',
  p_id_solicitacao => '00000000-0000-0000-0000-000000008733');
SELECT * FROM registrar_sugestao_categoria(current_setting('teste.ralo'), 'hidraulica', 'Ralo transbordando.');
SELECT * FROM registrar_sugestao_categoria(current_setting('teste.cheiro'), 'hidraulica', 'Problema na cozinha.');

-- morador tentando confirmar
SELECT throws_ok(
  $$ SELECT * FROM classificar_ocorrencia(current_setting('teste.ralo'), 'hidraulica') $$,
  '42501', 'Só o síndico do condomínio classifica esta ocorrência.',
  'o morador não confirma a categoria nem do próprio relato'
);

-- síndico de outro condomínio
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000008704","role":"authenticated"}';
SELECT throws_ok(
  $$ SELECT * FROM classificar_ocorrencia(current_setting('teste.ralo'), 'hidraulica') $$,
  '42501', 'Só o síndico do condomínio classifica esta ocorrência.',
  'o síndico do Aurora não classifica ocorrência do Vista'
);

RESET ROLE;
SELECT is(
  (SELECT classificacao::text FROM ocorrencias WHERE formatar_numero(id) = current_setting('teste.ralo')),
  'sugerida',
  'as tentativas recusadas não mudaram nada'
);

-- síndico do Vista
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000008703","role":"authenticated"}';
SELECT results_eq(
  $$ SELECT * FROM classificar_ocorrencia(current_setting('teste.ralo'), 'hidraulica') $$,
  $$ VALUES (current_setting('teste.ralo'), 'confirmada', 'hidraulica', 'Vazamentos e hidráulica',
             'Ralo transbordando.', 'hidraulica', 'Vazamentos e hidráulica') $$,
  'o mesmo slug da sugestão confirma, e a sugestão continua guardada'
);
SELECT results_eq(
  $$ SELECT classificacao, sugestao_slug, categoria_slug
     FROM classificar_ocorrencia(current_setting('teste.cheiro'), 'gas') $$,
  $$ VALUES ('corrigida', 'hidraulica', 'gas') $$,
  'outro slug corrige, e a sugestão original continua guardada'
);
SELECT results_eq(
  $$ SELECT classificacao, sugestao_slug, categoria_slug
     FROM classificar_ocorrencia(current_setting('teste.mancha'), 'estrutura') $$,
  $$ VALUES ('corrigida', NULL::text, 'estrutura') $$,
  'classificar à mão uma ocorrência sem sugestão grava corrigida'
);

-- slug inválido
SELECT throws_ok(
  $$ SELECT * FROM classificar_ocorrencia(current_setting('teste.ralo'), 'piscina') $$,
  '23503', 'A categoria "piscina" não existe no catálogo.',
  'slug fora do catálogo é recusado'
);
SELECT throws_ok(
  $$ SELECT * FROM classificar_ocorrencia(current_setting('teste.ralo'), NULL) $$,
  '23503', NULL,
  'categoria vazia é recusada'
);
SELECT throws_ok(
  $$ SELECT * FROM classificar_ocorrencia('AC-999999', 'gas') $$,
  'P0002', 'Ocorrência AC-999999 não encontrada.',
  'número inexistente: não encontrada'
);

-- sugestão atrasada: chega depois da decisão do síndico
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000008701","role":"authenticated"}';
SELECT results_eq(
  $$ SELECT classificacao, sugestao_slug, categoria_slug
     FROM registrar_sugestao_categoria(current_setting('teste.mancha'), 'hidraulica', 'Água no teto.') $$,
  $$ VALUES ('corrigida', NULL::text, 'estrutura') $$,
  'sugestão atrasada não sobrescreve a decisão do síndico e devolve o estado atual'
);
SELECT results_eq(
  $$ SELECT classificacao, categoria_slug
     FROM registrar_sugestao_categoria(current_setting('teste.ralo'), NULL) $$,
  $$ VALUES ('confirmada', 'hidraulica') $$,
  'tentativa sem sugestão depois da decisão também não muda nada'
);

-- o síndico pode rever a própria decisão; a sugestão não muda
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000008703","role":"authenticated"}';
SELECT results_eq(
  $$ SELECT classificacao, sugestao_slug, categoria_slug
     FROM classificar_ocorrencia(current_setting('teste.ralo'), 'estrutura') $$,
  $$ VALUES ('corrigida', 'hidraulica', 'estrutura') $$,
  'o síndico troca a decisão: confirmada vira corrigida e a sugestão fica'
);

-- a decisão aparece na fila (é o que o front lê depois de recarregar)
SELECT results_eq(
  $$ SELECT classificacao::text, categoria::text, categoria_slug::text, sugestao_slug::text
     FROM fila_ocorrencias WHERE numero = current_setting('teste.cheiro') $$,
  $$ VALUES ('corrigida', 'Gás', 'gas', 'hidraulica') $$,
  'a fila mostra a categoria final pelo nome, o estado e a sugestão original'
);

RESET ROLE;
SELECT results_eq(
  $$ SELECT classificada_por, classificada_em IS NOT NULL
     FROM ocorrencias WHERE formatar_numero(id) = current_setting('teste.cheiro') $$,
  $$ VALUES ('00000000-0000-0000-0000-000000008703'::uuid, TRUE) $$,
  'a decisão guarda quem decidiu e quando'
);
SELECT results_eq(
  $$ SELECT sugestao_tentativas FROM ocorrencias WHERE formatar_numero(id) = current_setting('teste.ralo') $$,
  $$ VALUES (1) $$,
  'chamadas de sugestão depois da decisão não contam como tentativa'
);

SELECT * FROM finish();
ROLLBACK;
