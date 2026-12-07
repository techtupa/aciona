-- ORB-87: a classificação só muda pelas funções. Gravação direta é bloqueada e a decisão do síndico
-- fica protegida no próprio banco (trigger), mesmo para um UPDATE que não passe pelas funções.
BEGIN;
SELECT plan(9);

INSERT INTO auth.users (id) VALUES
  ('00000000-0000-0000-0000-000000008701'),  -- morador do Vista
  ('00000000-0000-0000-0000-000000008703');  -- síndico do Vista

SELECT set_config('teste.vista', id::text, TRUE) FROM condominios WHERE nome = 'Vista';

INSERT INTO vinculos (usuario_id, condominio_id, papel) VALUES
  ('00000000-0000-0000-0000-000000008701', current_setting('teste.vista')::int, 'morador'),
  ('00000000-0000-0000-0000-000000008703', current_setting('teste.vista')::int, 'sindico');

SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000008701","role":"authenticated"}';
SELECT set_config('teste.decidida', numero, TRUE) FROM registrar_ocorrencia(
  current_setting('teste.vista')::int, 'Rampa da garagem', 'O ralo transbordou na rampa da garagem',
  p_id_solicitacao => '00000000-0000-0000-0000-000000008741');
SELECT set_config('teste.sugerida', numero, TRUE) FROM registrar_ocorrencia(
  current_setting('teste.vista')::int, 'Portão da garagem', 'Portão não fecha sozinho',
  p_id_solicitacao => '00000000-0000-0000-0000-000000008742');
SELECT * FROM registrar_sugestao_categoria(current_setting('teste.decidida'), 'hidraulica', 'Ralo transbordando.');
SELECT * FROM registrar_sugestao_categoria(current_setting('teste.sugerida'), 'portaria', 'Portão é acesso.');

-- morador grava a classificação direto pela API REST do Supabase
SELECT throws_ok(
  $$ INSERT INTO ocorrencias (condominio_id, local, descricao, classificacao)
     VALUES (current_setting('teste.vista')::int, 'Portaria', 'Gravação direta', 'sugerida') $$,
  '42501', NULL,
  'o morador não grava o estado da classificação direto'
);

-- síndico grava direto
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000008703","role":"authenticated"}';
SELECT * FROM classificar_ocorrencia(current_setting('teste.decidida'), 'hidraulica');
SELECT throws_ok(
  $$ UPDATE ocorrencias SET categoria = 'gas' WHERE formatar_numero(id) = current_setting('teste.sugerida') $$,
  '42501', NULL,
  'o síndico não grava a categoria direto (só pela função, que registra quem decidiu)'
);
SELECT throws_ok(
  $$ UPDATE ocorrencias SET classificacao = 'confirmada' WHERE formatar_numero(id) = current_setting('teste.sugerida') $$,
  '42501', NULL,
  'o síndico não grava o estado direto'
);
SELECT throws_ok(
  $$ UPDATE ocorrencias SET sugestao_motivo = 'Trocado.' WHERE formatar_numero(id) = current_setting('teste.sugerida') $$,
  '42501', NULL,
  'o síndico não reescreve a sugestão'
);
SELECT throws_ok(
  $$ UPDATE ocorrencias SET status = 'em_andamento' WHERE formatar_numero(id) = current_setting('teste.decidida') $$,
  '42501', NULL,
  'o síndico não muda o status direto (só por função, que registra o histórico)'
);

-- as funções auxiliares não são chamadas de fora
SELECT throws_ok(
  $$ SELECT * FROM classificacao_da_ocorrencia(1) $$,
  '42501', NULL,
  'a função auxiliar de leitura não é executável por quem está logado'
);

-- proteção no banco, para qualquer UPDATE (aqui como dono da tabela, sem RLS nem GRANT no caminho)
RESET ROLE;
SELECT throws_ok(
  $$ UPDATE ocorrencias SET classificacao = 'sugerida', categoria = NULL, classificada_em = NULL
     WHERE formatar_numero(id) = current_setting('teste.decidida') $$,
  '23514', 'A categoria já foi decidida pelo síndico.',
  'uma decisão do síndico não volta para sugerida'
);
SELECT throws_ok(
  $$ UPDATE ocorrencias SET sugestao_categoria = 'eletrica'
     WHERE formatar_numero(id) = current_setting('teste.sugerida') $$,
  '23514', 'A sugestão de categoria já foi gravada e não pode ser trocada.',
  'a sugestão gravada não é trocada'
);
SELECT results_eq(
  $$ SELECT classificacao::text, categoria::text, sugestao_categoria::text, status::text
     FROM ocorrencias WHERE formatar_numero(id) = current_setting('teste.decidida') $$,
  $$ VALUES ('confirmada', 'hidraulica', 'hidraulica', 'registrada') $$,
  'a decisão do síndico continua como estava'
);

SELECT * FROM finish();
ROLLBACK;
