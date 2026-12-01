-- ORB-87: toda ocorrência nova nasce em a_classificar, o estado combina com os campos e a fila não perde nenhuma linha.
BEGIN;
SELECT plan(12);

-- contas e vínculos só deste teste (os condomínios Vista e Aurora vêm do seed)
INSERT INTO auth.users (id) VALUES
  ('00000000-0000-0000-0000-000000008701'),
  ('00000000-0000-0000-0000-000000008703');

SELECT set_config('teste.vista', id::text, TRUE) FROM condominios WHERE nome = 'Vista';

INSERT INTO vinculos (usuario_id, condominio_id, papel) VALUES
  ('00000000-0000-0000-0000-000000008701', current_setting('teste.vista')::int, 'morador'),
  ('00000000-0000-0000-0000-000000008703', current_setting('teste.vista')::int, 'sindico');

-- morador do Vista registra, mandando uma categoria (a API ainda aceita o campo)
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000008701","role":"authenticated"}';
CREATE TEMP TABLE nova AS
SELECT * FROM registrar_ocorrencia(
  current_setting('teste.vista')::int, 'Teto do hall da Torre A', 'Mancha de água no teto',
  p_categoria => 'eletrica', p_id_solicitacao => '00000000-0000-0000-0000-000000008711');
SELECT set_config('teste.numero', numero, TRUE) FROM nova;

SELECT throws_ok(
  $$ SELECT * FROM registrar_ocorrencia(
       current_setting('teste.vista')::int, 'Portaria', 'Relato com categoria inventada',
       p_categoria => 'piscina', p_id_solicitacao => '00000000-0000-0000-0000-000000008712') $$,
  '23503', 'A categoria "piscina" não existe no catálogo.',
  'categoria fora do catálogo no registro continua recusada (a API responde 400)'
);

SELECT throws_ok(
  $$ INSERT INTO ocorrencias (condominio_id, local, descricao, categoria)
     VALUES (current_setting('teste.vista')::int, 'Portaria', 'Gravação direta', 'gas') $$,
  '42501', NULL,
  'o morador não grava a categoria direto pela API REST do Supabase'
);

RESET ROLE;
SELECT results_eq(
  $$ SELECT classificacao::text, categoria::text, sugestao_categoria::text, sugestao_tentativas
     FROM ocorrencias WHERE formatar_numero(id) = current_setting('teste.numero') $$,
  $$ VALUES ('a_classificar', NULL::text, NULL::text, 0) $$,
  'a ocorrência nova nasce em a_classificar, sem categoria e sem sugestão, mesmo com categoria no pedido'
);

SELECT is(
  (SELECT count(*) FROM fila_ocorrencias),
  (SELECT count(*) FROM ocorrencias),
  'a fila mostra todas as ocorrências, com ou sem categoria'
);

-- o síndico vê a ocorrência nova na fila, com o estado e sem categoria
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000008703","role":"authenticated"}';
SELECT results_eq(
  $$ SELECT classificacao::text, categoria::text, categoria_slug::text, sugestao_slug::text, sugestao_nome::text, sugestao_motivo::text
     FROM fila_ocorrencias WHERE numero = current_setting('teste.numero') $$,
  $$ VALUES ('a_classificar', NULL::text, NULL::text, NULL::text, NULL::text, NULL::text) $$,
  'na fila do síndico a ocorrência nova aparece em a_classificar'
);
SELECT is(
  (SELECT count(*) FROM fila_ocorrencias WHERE condominio_id = current_setting('teste.vista')::int),
  (SELECT count(*) FROM ocorrencias WHERE condominio_id = current_setting('teste.vista')::int),
  'a fila do síndico do Vista mostra todas as ocorrências do Vista'
);

-- o morador vê na fila só os próprios relatos, com as colunas antigas (a view recriada continua security_invoker)
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000008701","role":"authenticated"}';
SELECT results_eq(
  $$ SELECT numero, condominio::text, categoria::text, local::text, resumo, status::text, origem::text
     FROM fila_ocorrencias $$,
  $$ VALUES (current_setting('teste.numero'), 'Vista', NULL::text, 'Teto do hall da Torre A',
             'Mancha de água no teto', 'registrada', 'formulario') $$,
  'na fila, o morador vê só o próprio relato, com as colunas antigas'
);

-- estados incoerentes são recusados pelo banco, venham de onde vierem
RESET ROLE;
SELECT ok(
  (SELECT 'security_invoker=true' = ANY (reloptions) FROM pg_class WHERE oid = 'public.fila_ocorrencias'::regclass),
  'a fila continua respeitando a RLS de quem consulta (security_invoker)'
);
SELECT throws_ok(
  $$ UPDATE ocorrencias SET classificacao = 'confirmada', categoria = 'gas', classificada_em = NOW()
     WHERE formatar_numero(id) = current_setting('teste.numero') $$,
  '23514', NULL,
  'confirmada sem sugestão é recusada'
);
SELECT throws_ok(
  $$ UPDATE ocorrencias SET classificacao = 'sugerida', sugestao_categoria = 'gas', sugerida_em = NOW()
     WHERE formatar_numero(id) = current_setting('teste.numero') $$,
  '23514', NULL,
  'sugestão sem motivo é recusada'
);
SELECT throws_ok(
  $$ UPDATE ocorrencias SET categoria = 'gas'
     WHERE formatar_numero(id) = current_setting('teste.numero') $$,
  '23514', NULL,
  'categoria final em a_classificar é recusada'
);
SELECT throws_ok(
  $$ UPDATE ocorrencias SET classificacao = 'outros'
     WHERE formatar_numero(id) = current_setting('teste.numero') $$,
  '23514', NULL,
  'estado fora dos quatro é recusado (a_classificar é diferente da categoria outros)'
);

SELECT * FROM finish();
ROLLBACK;
