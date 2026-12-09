-- ORB-119: peso de prioridade por categoria e a categoria usada na análise da prioridade.
-- Os 13 pesos do catálogo, qual categoria vale (a decidida, depois a sugerida, sem nenhuma peso 0),
-- a categoria gravada junto com a sugestão, a base que não muda com a categoria e quem não pode (Aurora, prestador,
-- conta bloqueada, anon).
BEGIN;
SELECT plan(43);

INSERT INTO auth.users (id) VALUES
  ('00000000-0000-0000-0000-000000011901'),  -- morador do Vista, autor dos relatos
  ('00000000-0000-0000-0000-000000011903'),  -- síndico do Vista
  ('00000000-0000-0000-0000-000000011904'),  -- síndico do Aurora
  ('00000000-0000-0000-0000-000000011905');  -- prestador do Vista

SELECT set_config('teste.vista', id::text, TRUE) FROM condominios WHERE nome = 'Vista';
SELECT set_config('teste.aurora', id::text, TRUE) FROM condominios WHERE nome = 'Aurora';

INSERT INTO vinculos (usuario_id, condominio_id, papel) VALUES
  ('00000000-0000-0000-0000-000000011901', current_setting('teste.vista')::int, 'morador'),
  ('00000000-0000-0000-0000-000000011903', current_setting('teste.vista')::int, 'sindico'),
  ('00000000-0000-0000-0000-000000011904', current_setting('teste.aurora')::int, 'sindico'),
  ('00000000-0000-0000-0000-000000011905', current_setting('teste.vista')::int, 'prestador');

-- 1. O peso no catálogo
SELECT col_type_is('categorias', 'peso_prioridade', 'smallint');
SELECT col_not_null('categorias', 'peso_prioridade');
SELECT col_default_is('categorias', 'peso_prioridade', '0');
SELECT throws_ok(
  $$ UPDATE categorias SET peso_prioridade = 3 WHERE slug = 'gas' $$,
  '23514', NULL, 'o peso não passa de 2');
SELECT throws_ok(
  $$ UPDATE categorias SET peso_prioridade = -1 WHERE slug = 'limpeza' $$,
  '23514', NULL, 'o peso não fica abaixo de 0');

SELECT results_eq(
  $$ SELECT slug::text, peso_prioridade::int FROM categorias ORDER BY slug $$,
  $$ VALUES ('barulho', 0), ('eletrica', 2), ('elevador', 1), ('estrutura', 2), ('garagem', 1), ('gas', 2),
            ('hidraulica', 1), ('jardim', 0), ('lazer', 0), ('limpeza', 0), ('outros', 0), ('portaria', 1),
            ('seguranca', 2) $$,
  'os 13 slugs têm o peso da tabela do card');

-- o catálogo do ORB-55 continua igual: as mesmas 13 categorias, cada uma na sua área
SELECT results_eq(
  $$ SELECT c.slug::text, a.slug::text FROM categorias c JOIN areas_atendimento a ON a.id = c.area_id ORDER BY c.slug $$,
  $$ VALUES ('barulho', 'convivencia-e-administracao'), ('eletrica', 'eletrica'), ('elevador', 'elevadores'),
            ('estrutura', 'manutencao-predial'), ('garagem', 'convivencia-e-administracao'),
            ('gas', 'gas-e-instalacoes'), ('hidraulica', 'hidraulica'), ('jardim', 'jardinagem-e-areas-externas'),
            ('lazer', 'manutencao-predial'), ('limpeza', 'limpeza-e-conservacao'), ('outros', 'geral-e-triagem'),
            ('portaria', 'seguranca-e-acesso'), ('seguranca', 'seguranca-e-acesso') $$,
  'as 13 categorias continuam ligadas às mesmas áreas');

-- 2. A categoria usada na análise, na ocorrência
SELECT col_type_is('ocorrencias', 'prioridade_categoria', 'character varying(30)');
SELECT fk_ok('public', 'ocorrencias', 'prioridade_categoria', 'public', 'categorias', 'slug');
SELECT is(has_column_privilege('authenticated', 'public.ocorrencias', 'prioridade_categoria', 'UPDATE'), FALSE,
  'quem está logado não grava a categoria da análise direto na tabela');
SELECT is(has_column_privilege('authenticated', 'public.ocorrencias', 'prioridade_categoria', 'INSERT'), FALSE,
  'quem está logado não define a categoria da análise no INSERT direto');

-- 3. Privilégios das funções com a assinatura nova
SELECT hasnt_function('public', 'registrar_sugestao_prioridade', ARRAY['text', 'text', 'text', 'text', 'text'],
  'a assinatura antiga, sem a categoria, não existe mais');
SELECT is(has_function_privilege('anon', 'public.registrar_sugestao_prioridade(text,text,text,text,text,text,text)', 'EXECUTE'), FALSE,
  'anon não executa registrar_sugestao_prioridade');
SELECT is(has_function_privilege('authenticated', 'public.registrar_sugestao_prioridade(text,text,text,text,text,text,text)', 'EXECUTE'), TRUE,
  'quem está logado executa registrar_sugestao_prioridade');
SELECT is(has_function_privilege('anon', 'public.relato_para_prioridade(integer)', 'EXECUTE'), FALSE,
  'anon não executa relato_para_prioridade');
SELECT is(
  (SELECT prosecdef FROM pg_proc WHERE oid = 'public.relato_para_prioridade(integer)'::regprocedure), FALSE,
  'relato_para_prioridade continua com o acesso de quem chama (a RLS decide)');

-- o morador do Vista registra os relatos
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000011901","role":"authenticated"}';
SELECT set_config('teste.decidida', numero, TRUE) FROM registrar_ocorrencia(
  current_setting('teste.vista')::int, 'Hall da Torre B', 'A tomada do hall está soltando faísca.',
  p_id_solicitacao => '00000000-0000-0000-0000-000000011921');
SELECT set_config('teste.sugerida', numero, TRUE) FROM registrar_ocorrencia(
  current_setting('teste.vista')::int, 'Garagem', 'Tem água no chão da garagem perto da vaga 30.',
  p_id_solicitacao => '00000000-0000-0000-0000-000000011922');
SELECT set_config('teste.sem', numero, TRUE) FROM registrar_ocorrencia(
  current_setting('teste.vista')::int, 'Prédio', 'Tem um problema no prédio.',
  p_id_solicitacao => '00000000-0000-0000-0000-000000011923');
SELECT set_config('teste.portao', numero, TRUE) FROM registrar_ocorrencia(
  current_setting('teste.vista')::int, 'Portão da garagem', 'O portão não fecha sozinho.',
  p_id_solicitacao => '00000000-0000-0000-0000-000000011924');
SELECT set_config('teste.falha', numero, TRUE) FROM registrar_ocorrencia(
  current_setting('teste.vista')::int, 'Piscina', 'A bomba da piscina está fazendo barulho.',
  p_id_solicitacao => '00000000-0000-0000-0000-000000011925');
SELECT set_config('teste.decidida_id', substr(current_setting('teste.decidida'), 4)::int::text, TRUE);
SELECT set_config('teste.sugerida_id', substr(current_setting('teste.sugerida'), 4)::int::text, TRUE);
SELECT set_config('teste.sem_id', substr(current_setting('teste.sem'), 4)::int::text, TRUE);
SELECT set_config('teste.portao_id', substr(current_setting('teste.portao'), 4)::int::text, TRUE);
SELECT set_config('teste.falha_id', substr(current_setting('teste.falha'), 4)::int::text, TRUE);

-- a classificação de cada relato (ORB-87): decidida pelo síndico, só sugerida e sem nenhuma
RESET ROLE;
UPDATE ocorrencias SET classificacao = 'corrigida', sugestao_categoria = 'hidraulica', sugestao_motivo = 'Motivo.',
  sugerida_em = now(), categoria = 'eletrica', classificada_em = now()
WHERE id = current_setting('teste.decidida_id')::int;
UPDATE ocorrencias SET classificacao = 'sugerida', sugestao_categoria = 'hidraulica', sugestao_motivo = 'Motivo.',
  sugerida_em = now()
WHERE id IN (current_setting('teste.sugerida_id')::int, current_setting('teste.portao_id')::int);

SELECT throws_ok(
  format('UPDATE ocorrencias SET prioridade_categoria = %L WHERE id = %s', 'gas', current_setting('teste.sem_id')),
  '23514', NULL, 'a categoria da análise só existe junto com uma sugestão gravada');

-- 4. Qual categoria vale na leitura
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000011901","role":"authenticated"}';
SELECT results_eq(
  $$ SELECT categoria, categoria_nome, peso_prioridade::int FROM relato_para_prioridade(current_setting('teste.decidida_id')::int) $$,
  $$ SELECT 'eletrica'::text, (SELECT nome::text FROM categorias WHERE slug = 'eletrica'), 2 $$,
  'com a categoria decidida pelo síndico, vale ela (e não a sugerida)');
SELECT results_eq(
  $$ SELECT categoria, categoria_nome, peso_prioridade::int FROM relato_para_prioridade(current_setting('teste.sugerida_id')::int) $$,
  $$ SELECT 'hidraulica'::text, (SELECT nome::text FROM categorias WHERE slug = 'hidraulica'), 1 $$,
  'só com a sugestão da IA, vale a sugerida');
SELECT results_eq(
  $$ SELECT categoria, categoria_nome, peso_prioridade::int FROM relato_para_prioridade(current_setting('teste.sem_id')::int) $$,
  $$ VALUES (NULL::text, NULL::text, 0) $$,
  'sem categoria nenhuma, o peso é neutro');
SELECT results_eq(
  $$ SELECT local, descricao FROM relato_para_prioridade(current_setting('teste.sugerida_id')::int) $$,
  $$ VALUES ('Garagem'::text, 'Tem água no chão da garagem perto da vaga 30.'::text) $$,
  'a leitura continua trazendo local e descrição');

-- 5. A categoria não entra na base: mudar a categoria não muda a base
SELECT set_config('teste.base_sugerida', base, TRUE) FROM relato_para_prioridade(current_setting('teste.sugerida_id')::int);
SELECT set_config('teste.base_decidida', base, TRUE) FROM relato_para_prioridade(current_setting('teste.decidida_id')::int);
SELECT set_config('teste.base_sem', base, TRUE) FROM relato_para_prioridade(current_setting('teste.sem_id')::int);
SELECT set_config('teste.base_portao', base, TRUE) FROM relato_para_prioridade(current_setting('teste.portao_id')::int);
SELECT set_config('teste.base_falha', base, TRUE) FROM relato_para_prioridade(current_setting('teste.falha_id')::int);

-- 6. A categoria gravada junto com a sugestão
SELECT results_eq(
  $$ SELECT sugestao_prioridade, prioridade_desatualizada FROM registrar_sugestao_prioridade(
       current_setting('teste.sugerida'), 'alta', 'A água está espalhando.', 'm', current_setting('teste.base_sugerida'), 'hidraulica') $$,
  $$ VALUES ('alta'::text, FALSE) $$,
  'a gravação com a categoria responde como antes');
SELECT is(
  (SELECT prioridade_categoria::text FROM ocorrencias WHERE id = current_setting('teste.sugerida_id')::int), 'hidraulica',
  'a categoria usada na análise fica gravada');
SELECT is(
  (SELECT prioridade_categoria::text FROM ocorrencias WHERE id = current_setting('teste.sem_id')::int), NULL,
  'quem ainda não foi analisado não tem categoria da análise');

SELECT results_eq(
  $$ SELECT sugestao_prioridade FROM registrar_sugestao_prioridade(
       current_setting('teste.sem'), 'revisao_humana', 'O relato não diz qual é o problema.', 'm', current_setting('teste.base_sem')) $$,
  $$ VALUES ('revisao_humana'::text) $$,
  'sem categoria, a chamada de 5 argumentos continua valendo');
SELECT is(
  (SELECT prioridade_categoria::text FROM ocorrencias WHERE id = current_setting('teste.sem_id')::int), NULL,
  'sem categoria, a análise grava a categoria nula');

SELECT results_eq(
  $$ SELECT sugestao_prioridade FROM registrar_sugestao_prioridade(
       current_setting('teste.sugerida'), 'baixa', 'Outro motivo.', 'm', current_setting('teste.base_sugerida'), 'limpeza') $$,
  $$ VALUES ('alta'::text) $$,
  'uma segunda gravação não sobrescreve a sugestão');
SELECT is(
  (SELECT prioridade_categoria::text FROM ocorrencias WHERE id = current_setting('teste.sugerida_id')::int), 'hidraulica',
  'nem a categoria da análise');

-- falha da IA (nível nulo): só a tentativa, sem categoria
SELECT results_eq(
  $$ SELECT sugestao_prioridade FROM registrar_sugestao_prioridade(
       current_setting('teste.falha'), NULL, NULL, 'm', current_setting('teste.base_falha'), 'outros') $$,
  $$ VALUES (NULL::text) $$,
  'com nível nulo, só registra a tentativa');
SELECT results_eq(
  $$ SELECT prioridade_tentativas, prioridade_categoria::text FROM ocorrencias WHERE id = current_setting('teste.falha_id')::int $$,
  $$ VALUES (1, NULL::text) $$,
  'a tentativa sem sugestão não grava a categoria');

-- relato alterado enquanto a IA respondia: descarta a resposta e a categoria
SELECT results_eq(
  $$ SELECT sugestao_prioridade FROM registrar_sugestao_prioridade(
       current_setting('teste.decidida'), 'urgente', 'Faísca na tomada.', 'm', md5('outra base'), 'eletrica') $$,
  $$ VALUES (NULL::text) $$,
  'com a base diferente, a resposta é descartada');
SELECT is(
  (SELECT prioridade_categoria::text FROM ocorrencias WHERE id = current_setting('teste.decidida_id')::int), NULL,
  'e a categoria também');

SELECT throws_ok(
  $$ SELECT * FROM registrar_sugestao_prioridade(
       current_setting('teste.decidida'), 'urgente', 'Faísca na tomada.', 'm', current_setting('teste.base_decidida'), 'nao_existe') $$,
  '22023', 'A categoria "nao_existe" não está no catálogo.',
  'categoria fora do catálogo é recusada');

-- o síndico corrige a categoria depois da análise: a base não muda e a prioridade não fica desatualizada
RESET ROLE;
UPDATE ocorrencias SET classificacao = 'corrigida', categoria = 'gas', classificada_em = now()
WHERE id = current_setting('teste.sugerida_id')::int;
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000011903","role":"authenticated"}';
SELECT is(
  (SELECT base FROM relato_para_prioridade(current_setting('teste.sugerida_id')::int)), current_setting('teste.base_sugerida'),
  'a categoria nova não muda a base');
SELECT is(
  (SELECT prioridade_desatualizada FROM fila_ocorrencias WHERE id = current_setting('teste.sugerida_id')::int), FALSE,
  'a prioridade não fica desatualizada');
SELECT results_eq(
  $$ SELECT categoria, peso_prioridade::int FROM relato_para_prioridade(current_setting('teste.sugerida_id')::int) $$,
  $$ VALUES ('gas'::text, 2) $$,
  'a leitura do síndico já mostra a categoria nova');
SELECT is(
  (SELECT prioridade_categoria::text FROM ocorrencias WHERE id = current_setting('teste.sugerida_id')::int), 'hidraulica',
  'a ocorrência guarda a categoria que a análise usou');

-- 7. Quem não pode
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000011904","role":"authenticated"}';
SELECT throws_ok(
  $$ SELECT * FROM registrar_sugestao_prioridade(current_setting('teste.portao'), 'alta', 'Motivo.', 'm', current_setting('teste.base_portao'), 'hidraulica') $$,
  '42501', 'Sua conta não tem acesso a esta ocorrência.',
  'síndico do Aurora não grava prioridade no Vista');
SELECT is_empty(
  $$ SELECT * FROM relato_para_prioridade(current_setting('teste.portao_id')::int) $$,
  'síndico do Aurora não lê o relato nem a categoria do Vista');

SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000011905","role":"authenticated"}';
SELECT throws_ok(
  $$ SELECT * FROM registrar_sugestao_prioridade(current_setting('teste.portao'), 'alta', 'Motivo.', 'm', current_setting('teste.base_portao'), 'hidraulica') $$,
  '42501', 'Sua conta não tem acesso a esta ocorrência.',
  'prestador do Vista não grava prioridade');
SELECT is_empty(
  $$ SELECT * FROM relato_para_prioridade(current_setting('teste.portao_id')::int) $$,
  'prestador do Vista não lê o relato nem a categoria');

RESET ROLE;
UPDATE auth.users SET banned_until = now() + interval '1 day' WHERE id = '00000000-0000-0000-0000-000000011901';
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000011901","role":"authenticated"}';
SELECT throws_ok(
  $$ SELECT * FROM registrar_sugestao_prioridade(current_setting('teste.portao'), 'alta', 'Motivo.', 'm', current_setting('teste.base_portao'), 'hidraulica') $$,
  '42501', 'Sua conta não tem acesso a esta ocorrência.',
  'conta bloqueada não grava prioridade, nem no próprio relato');
RESET ROLE;
UPDATE auth.users SET banned_until = NULL WHERE id = '00000000-0000-0000-0000-000000011901';

SET LOCAL ROLE anon;
SELECT throws_ok(
  $$ SELECT * FROM registrar_sugestao_prioridade(current_setting('teste.portao'), 'alta', 'Motivo.', 'm', current_setting('teste.base_portao'), 'hidraulica') $$,
  '42501', NULL,
  'quem não está logado não executa a função');
RESET ROLE;

SELECT * FROM finish();
ROLLBACK;
