-- ORB-95: prioridade sugerida (registrar_sugestao_prioridade, relato_para_prioridade e a fila).
-- Os quatro níveis e a revisão humana, base do que foi analisado, relato alterado depois da análise,
-- quem pode pedir (síndico e autor, que enxergam a mesma base com complementos) e quem não pode (outro morador, Aurora, prestador, conta bloqueada, anon).
BEGIN;
SELECT plan(46);

INSERT INTO auth.users (id) VALUES
  ('00000000-0000-0000-0000-000000009501'),  -- morador do Vista, autor dos relatos
  ('00000000-0000-0000-0000-000000009502'),  -- outro morador do Vista
  ('00000000-0000-0000-0000-000000009503'),  -- síndico do Vista
  ('00000000-0000-0000-0000-000000009504'),  -- síndico do Aurora
  ('00000000-0000-0000-0000-000000009505');  -- prestador do Vista

SELECT set_config('teste.vista', id::text, TRUE) FROM condominios WHERE nome = 'Vista';
SELECT set_config('teste.aurora', id::text, TRUE) FROM condominios WHERE nome = 'Aurora';

INSERT INTO vinculos (usuario_id, condominio_id, papel) VALUES
  ('00000000-0000-0000-0000-000000009501', current_setting('teste.vista')::int, 'morador'),
  ('00000000-0000-0000-0000-000000009502', current_setting('teste.vista')::int, 'morador'),
  ('00000000-0000-0000-0000-000000009503', current_setting('teste.vista')::int, 'sindico'),
  ('00000000-0000-0000-0000-000000009504', current_setting('teste.aurora')::int, 'sindico'),
  ('00000000-0000-0000-0000-000000009505', current_setting('teste.vista')::int, 'prestador');

-- 1. Estrutura e privilégios
SELECT columns_are('public', 'fila_ocorrencias', ARRAY[
  'numero', 'id', 'condominio_id', 'condominio', 'categoria', 'local', 'resumo', 'status', 'origem', 'criado_em',
  'classificacao', 'categoria_slug', 'sugestao_slug', 'sugestao_nome', 'sugestao_motivo',
  'sugestao_prioridade', 'prioridade_motivo', 'prioridade_desatualizada', 'responsavel', 'incidente_id',
  'prioridade_vigente', 'prioridade_origem', 'peso_vigente'],
  'a fila mantém as colunas antigas, com as três da prioridade, o responsável, o incidente e a prioridade vigente');
SELECT is(
  (SELECT array_agg(attname::text COLLATE "default" ORDER BY attnum) FROM pg_attribute
   WHERE attrelid = 'public.fila_ocorrencias'::regclass AND attnum > 0),
  ARRAY['numero', 'id', 'condominio_id', 'condominio', 'categoria', 'local', 'resumo', 'status', 'origem',
        'criado_em', 'classificacao', 'categoria_slug', 'sugestao_slug', 'sugestao_nome', 'sugestao_motivo',
        'sugestao_prioridade', 'prioridade_motivo', 'prioridade_desatualizada', 'responsavel', 'incidente_id',
        'prioridade_vigente', 'prioridade_origem', 'peso_vigente'],
  'as colunas novas entram no fim da fila, sem mudar a ordem das antigas');
SELECT columns_are('public', 'ocorrencias', ARRAY[
  'id', 'condominio_id', 'categoria', 'local', 'descricao', 'status', 'origem', 'criado_por', 'criado_em',
  'atualizado_em', 'id_solicitacao', 'classificacao', 'sugestao_categoria', 'sugestao_motivo', 'sugestao_modelo',
  'sugerida_em', 'sugestao_tentativas', 'sugestao_tentada_em', 'classificada_por', 'classificada_em',
  'sugestao_prioridade', 'prioridade_motivo', 'prioridade_modelo', 'prioridade_sugerida_em',
  'prioridade_tentativas', 'prioridade_tentada_em', 'prioridade_base', 'prioridade_categoria',
  'sugestao_falha', 'prioridade_falha'],
  'ocorrencias ganha as colunas da prioridade (e a categoria usada na análise, do ORB-119, e as falhas, do ORB-102)');
SELECT is(has_column_privilege('authenticated', 'public.ocorrencias', 'sugestao_prioridade', 'UPDATE'), FALSE,
  'quem está logado não grava a prioridade direto na tabela');
SELECT is(has_column_privilege('authenticated', 'public.ocorrencias', 'prioridade_base', 'INSERT'), FALSE,
  'quem está logado não define a base no INSERT direto');
SELECT is(has_function_privilege('anon', 'public.registrar_sugestao_prioridade(text,text,text,text,text,text,text)', 'EXECUTE'), FALSE,
  'anon não executa registrar_sugestao_prioridade');
SELECT is(has_function_privilege('authenticated', 'public.registrar_sugestao_prioridade(text,text,text,text,text,text,text)', 'EXECUTE'), TRUE,
  'quem está logado executa registrar_sugestao_prioridade');
SELECT is(has_function_privilege('anon', 'public.relato_para_prioridade(integer)', 'EXECUTE'), FALSE,
  'anon não executa relato_para_prioridade');
SELECT is(has_function_privilege('authenticated', 'public.prioridade_da_ocorrencia(integer)', 'EXECUTE'), FALSE,
  'a auxiliar prioridade_da_ocorrencia não é chamada de fora');
SELECT is(
  (SELECT prosecdef FROM pg_proc WHERE oid = 'public.relato_para_prioridade(integer)'::regprocedure), FALSE,
  'relato_para_prioridade roda com o acesso de quem chama (a RLS decide)');

-- o morador do Vista registra os relatos (um com complementos)
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000009501","role":"authenticated"}';
SELECT set_config('teste.vazamento', numero, TRUE) FROM registrar_ocorrencia(
  current_setting('teste.vista')::int, 'Garagem', 'Tem água no chão da garagem perto da vaga 30.',
  p_id_solicitacao => '00000000-0000-0000-0000-000000009521',
  p_complementos => '[{"pergunta":"A água continua correndo?","resposta":"Sim, está espalhando pela garagem."},
                      {"pergunta":"Desde quando?","resposta":"Desde as 7h."}]'::jsonb);
SELECT set_config('teste.lampada', numero, TRUE) FROM registrar_ocorrencia(
  current_setting('teste.vista')::int, 'Hall da Torre A', 'A lâmpada do hall está apagada.',
  p_id_solicitacao => '00000000-0000-0000-0000-000000009522');
SELECT set_config('teste.vago', numero, TRUE) FROM registrar_ocorrencia(
  current_setting('teste.vista')::int, 'Prédio', 'Tem um problema no prédio.',
  p_id_solicitacao => '00000000-0000-0000-0000-000000009523');
SELECT set_config('teste.gas', numero, TRUE) FROM registrar_ocorrencia(
  current_setting('teste.vista')::int, 'Corredor do 4º andar', 'Cheiro forte de gás no corredor.',
  p_id_solicitacao => '00000000-0000-0000-0000-000000009524');
SELECT set_config('teste.risco', numero, TRUE) FROM registrar_ocorrencia(
  current_setting('teste.vista')::int, 'Salão', 'Risco no piso do salão de festas.',
  p_id_solicitacao => '00000000-0000-0000-0000-000000009525');
SELECT set_config('teste.portao', numero, TRUE) FROM registrar_ocorrencia(
  current_setting('teste.vista')::int, 'Portão da garagem', 'O portão não fecha sozinho.',
  p_id_solicitacao => '00000000-0000-0000-0000-000000009526');
SELECT set_config('teste.falha', numero, TRUE) FROM registrar_ocorrencia(
  current_setting('teste.vista')::int, 'Piscina', 'A bomba da piscina está fazendo barulho.',
  p_id_solicitacao => '00000000-0000-0000-0000-000000009527');
SELECT set_config('teste.vazamento_id', substr(current_setting('teste.vazamento'), 4)::int::text, TRUE);

-- 2. O relato que vai para a IA, com a base de uma leitura só
SELECT results_eq(
  $$ SELECT local, descricao, complementos FROM relato_para_prioridade(current_setting('teste.vazamento_id')::int) $$,
  $$ VALUES ('Garagem'::text, 'Tem água no chão da garagem perto da vaga 30.'::text,
             '[{"pergunta":"A água continua correndo?","resposta":"Sim, está espalhando pela garagem."},
               {"pergunta":"Desde quando?","resposta":"Desde as 7h."}]'::jsonb) $$,
  'o autor lê local, descrição e os complementos em ordem');
SELECT set_config('teste.base_vazamento', base, TRUE)
FROM relato_para_prioridade(current_setting('teste.vazamento_id')::int);
SELECT matches(current_setting('teste.base_vazamento'), '^[0-9a-f]{32}$', 'a base é um md5');
SELECT set_config('teste.base_lampada', base, TRUE)
FROM relato_para_prioridade(substr(current_setting('teste.lampada'), 4)::int);
SELECT results_eq(
  $$ SELECT complementos FROM relato_para_prioridade(substr(current_setting('teste.lampada'), 4)::int) $$,
  $$ VALUES ('[]'::jsonb) $$,
  'sem complementos, a lista vem vazia');
SELECT set_config('teste.base_vago', base, TRUE) FROM relato_para_prioridade(substr(current_setting('teste.vago'), 4)::int);
SELECT set_config('teste.base_gas', base, TRUE) FROM relato_para_prioridade(substr(current_setting('teste.gas'), 4)::int);
SELECT set_config('teste.base_risco', base, TRUE) FROM relato_para_prioridade(substr(current_setting('teste.risco'), 4)::int);
SELECT set_config('teste.base_portao', base, TRUE) FROM relato_para_prioridade(substr(current_setting('teste.portao'), 4)::int);
SELECT set_config('teste.base_falha', base, TRUE) FROM relato_para_prioridade(substr(current_setting('teste.falha'), 4)::int);

-- 3. Os quatro níveis e a revisão humana
SELECT results_eq(
  $$ SELECT * FROM registrar_sugestao_prioridade(current_setting('teste.vazamento'), 'alta',
       'A água continua espalhando pela garagem.', 'modelo-teste', current_setting('teste.base_vazamento')) $$,
  $$ VALUES (current_setting('teste.vazamento'), 'alta'::text, 'A água continua espalhando pela garagem.'::text, FALSE) $$,
  'vazamento ativo: o autor grava alta, com motivo, e a sugestão não está desatualizada');
SELECT is(
  (SELECT sugestao_prioridade FROM registrar_sugestao_prioridade(current_setting('teste.lampada'), 'media',
     'Lâmpada apagada no hall.', 'modelo-teste', current_setting('teste.base_lampada'))),
  'media', 'lâmpada apagada: media');
SELECT is(
  (SELECT sugestao_prioridade FROM registrar_sugestao_prioridade(current_setting('teste.gas'), 'urgente',
     'Cheiro forte de gás no corredor.', 'modelo-teste', current_setting('teste.base_gas'))),
  'urgente', 'cheiro de gás: urgente é gravado como qualquer outro nível');
SELECT is(
  (SELECT sugestao_prioridade FROM registrar_sugestao_prioridade(current_setting('teste.risco'), 'baixa',
     'Risco no piso, só aparência.', 'modelo-teste', current_setting('teste.base_risco'))),
  'baixa', 'risco no piso: baixa');
SELECT results_eq(
  $$ SELECT sugestao_prioridade, prioridade_motivo FROM registrar_sugestao_prioridade(current_setting('teste.vago'),
       'revisao_humana', 'O relato não diz qual é o problema.', 'modelo-teste', current_setting('teste.base_vago')) $$,
  $$ VALUES ('revisao_humana'::text, 'O relato não diz qual é o problema.'::text) $$,
  'informação insuficiente: revisão humana, com o motivo dizendo o que falta');

-- 4. Repetição não sobrescreve
SELECT results_eq(
  $$ SELECT sugestao_prioridade, prioridade_motivo FROM registrar_sugestao_prioridade(current_setting('teste.vazamento'),
       'baixa', 'Outro motivo.', 'modelo-teste', current_setting('teste.base_vazamento')) $$,
  $$ VALUES ('alta'::text, 'A água continua espalhando pela garagem.'::text) $$,
  'uma segunda sugestão não troca a primeira e devolve o estado atual');

-- 5. Saída inválida
SELECT throws_ok(
  $$ SELECT * FROM registrar_sugestao_prioridade(current_setting('teste.portao'), 'critica', 'Motivo.', 'm', current_setting('teste.base_portao')) $$,
  '22023', 'O nível "critica" não está na escala.',
  'nível fora da escala é recusado');
SELECT throws_ok(
  $$ SELECT * FROM registrar_sugestao_prioridade(current_setting('teste.portao'), 'alta', '   ', 'm', current_setting('teste.base_portao')) $$,
  '22023', 'A sugestão precisa de um motivo.',
  'sugestão sem motivo é recusada');
SELECT throws_ok(
  $$ SELECT * FROM registrar_sugestao_prioridade(current_setting('teste.portao'), 'alta', 'Motivo.', 'm', NULL) $$,
  '22023', 'A sugestão precisa da base analisada.',
  'sugestão sem a base analisada é recusada');

-- 6. IA falhou: só a tentativa
SELECT results_eq(
  $$ SELECT sugestao_prioridade, prioridade_desatualizada FROM registrar_sugestao_prioridade(current_setting('teste.falha'), NULL) $$,
  $$ VALUES (NULL::text, FALSE) $$,
  'sem nível, a ocorrência continua sem sugestão');

-- 7. Número que não existe
SELECT throws_ok(
  $$ SELECT * FROM registrar_sugestao_prioridade('AC-999999', 'alta', 'Motivo.', 'm', md5('x')) $$,
  'P0002', 'Ocorrência AC-999999 não encontrada.',
  'número inexistente: não encontrada (404 na API)');

-- 8. Quem não pode
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000009502","role":"authenticated"}';
SELECT throws_ok(
  $$ SELECT * FROM registrar_sugestao_prioridade(current_setting('teste.portao'), 'alta', 'Motivo.', 'm', current_setting('teste.base_portao')) $$,
  '42501', 'Sua conta não tem acesso a esta ocorrência.',
  'outro morador do Vista não grava prioridade no relato de outra pessoa');
SELECT is_empty(
  $$ SELECT * FROM relato_para_prioridade(substr(current_setting('teste.portao'), 4)::int) $$,
  'outro morador do Vista não lê o relato de outra pessoa');

SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000009504","role":"authenticated"}';
SELECT throws_ok(
  $$ SELECT * FROM registrar_sugestao_prioridade(current_setting('teste.portao'), 'alta', 'Motivo.', 'm', current_setting('teste.base_portao')) $$,
  '42501', 'Sua conta não tem acesso a esta ocorrência.',
  'síndico do Aurora não grava prioridade no Vista');
SELECT is_empty(
  $$ SELECT * FROM relato_para_prioridade(current_setting('teste.vazamento_id')::int) $$,
  'síndico do Aurora não lê o relato nem os complementos do Vista');

SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000009505","role":"authenticated"}';
SELECT throws_ok(
  $$ SELECT * FROM registrar_sugestao_prioridade(current_setting('teste.portao'), 'alta', 'Motivo.', 'm', current_setting('teste.base_portao')) $$,
  '42501', 'Sua conta não tem acesso a esta ocorrência.',
  'prestador do Vista não grava prioridade');
SELECT is_empty(
  $$ SELECT * FROM relato_para_prioridade(current_setting('teste.vazamento_id')::int) $$,
  'prestador do Vista não lê o relato');

-- conta bloqueada: o próprio autor
RESET ROLE;
UPDATE auth.users SET banned_until = now() + interval '1 day' WHERE id = '00000000-0000-0000-0000-000000009501';
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000009501","role":"authenticated"}';
SELECT throws_ok(
  $$ SELECT * FROM registrar_sugestao_prioridade(current_setting('teste.portao'), 'alta', 'Motivo.', 'm', current_setting('teste.base_portao')) $$,
  '42501', 'Sua conta não tem acesso a esta ocorrência.',
  'conta bloqueada não grava prioridade, nem no próprio relato');
RESET ROLE;
UPDATE auth.users SET banned_until = NULL WHERE id = '00000000-0000-0000-0000-000000009501';

SET LOCAL ROLE anon;
SELECT throws_ok(
  $$ SELECT * FROM registrar_sugestao_prioridade(current_setting('teste.portao'), 'alta', 'Motivo.', 'm', current_setting('teste.base_portao')) $$,
  '42501', NULL,
  'quem não está logado não executa a função');

-- 9. O síndico do condomínio também pede a prioridade
RESET ROLE;
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000009503","role":"authenticated"}';
SELECT is(
  (SELECT sugestao_prioridade FROM registrar_sugestao_prioridade(current_setting('teste.portao'), 'alta',
     'O portão não fecha sozinho.', 'modelo-teste', current_setting('teste.base_portao'))),
  'alta', 'o síndico do Vista grava a prioridade de um relato do Vista');
SELECT results_eq(
  $$ SELECT sugestao_prioridade::text, prioridade_motivo::text, prioridade_desatualizada
     FROM fila_ocorrencias WHERE numero = current_setting('teste.vazamento') $$,
  $$ VALUES ('alta'::text, 'A água continua espalhando pela garagem.'::text, FALSE) $$,
  'a fila mostra a prioridade, o motivo e que ela vale para o relato atual');
SELECT results_eq(
  $$ SELECT classificacao::text, sugestao_slug::text FROM fila_ocorrencias WHERE numero = current_setting('teste.vazamento') $$,
  $$ VALUES ('a_classificar'::text, NULL::text) $$,
  'a prioridade não mexe na classificação de categoria');

-- 9b. Síndico e autor enxergam a mesma base com complementos (base_do_relato roda com o acesso de quem consulta)
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000009501","role":"authenticated"}';
SELECT set_config('teste.cruz_autor', numero, TRUE) FROM registrar_ocorrencia(
  current_setting('teste.vista')::int, 'Casa de máquinas', 'A bomba d''água está fazendo barulho alto.',
  p_id_solicitacao => '00000000-0000-0000-0000-000000009528',
  p_complementos => '[{"pergunta":"A água está chegando aos apartamentos?","resposta":"Sim, mas com pouca pressão."},
                      {"pergunta":"Desde quando?","resposta":"Desde ontem à noite."}]'::jsonb);
SELECT set_config('teste.cruz_sindico', numero, TRUE) FROM registrar_ocorrencia(
  current_setting('teste.vista')::int, 'Escada da Torre B', 'O corrimão do 2º andar está solto.',
  p_id_solicitacao => '00000000-0000-0000-0000-000000009529',
  p_complementos => '[{"pergunta":"Alguém se machucou?","resposta":"Não, mas as crianças usam a escada."}]'::jsonb);

-- o autor lê a base e grava; o síndico lê a mesma base e vê a sugestão em dia
SELECT set_config('teste.base_cruz_autor', base, TRUE)
FROM relato_para_prioridade(substr(current_setting('teste.cruz_autor'), 4)::int);
SELECT sugestao_prioridade FROM registrar_sugestao_prioridade(current_setting('teste.cruz_autor'), 'media',
  'Bomba com barulho e pouca pressão.', 'modelo-teste', current_setting('teste.base_cruz_autor'));
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000009503","role":"authenticated"}';
SELECT is(
  (SELECT base FROM relato_para_prioridade(substr(current_setting('teste.cruz_autor'), 4)::int)),
  current_setting('teste.base_cruz_autor'),
  'com complementos, o síndico lê a mesma base que o autor leu');
SELECT results_eq(
  $$ SELECT sugestao_prioridade::text, prioridade_desatualizada FROM fila_ocorrencias
     WHERE numero = current_setting('teste.cruz_autor') $$,
  $$ VALUES ('media'::text, FALSE) $$,
  'o autor grava com complementos e o síndico vê na fila a sugestão em dia');

-- o inverso: o síndico lê a base e grava; o autor vê a sugestão em dia
SELECT set_config('teste.base_cruz_sindico', base, TRUE)
FROM relato_para_prioridade(substr(current_setting('teste.cruz_sindico'), 4)::int);
SELECT sugestao_prioridade FROM registrar_sugestao_prioridade(current_setting('teste.cruz_sindico'), 'alta',
  'Corrimão solto numa escada usada por crianças.', 'modelo-teste', current_setting('teste.base_cruz_sindico'));
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000009501","role":"authenticated"}';
SELECT results_eq(
  $$ SELECT sugestao_prioridade::text, prioridade_desatualizada FROM fila_ocorrencias
     WHERE numero = current_setting('teste.cruz_sindico') $$,
  $$ VALUES ('alta'::text, FALSE) $$,
  'o síndico grava com complementos e o autor vê na própria fila a sugestão em dia');
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000009503","role":"authenticated"}';

-- 10. O que ficou gravado
RESET ROLE;
SELECT results_eq(
  $$ SELECT prioridade_tentativas, prioridade_tentada_em IS NOT NULL, sugestao_prioridade::text, prioridade_base
     FROM ocorrencias WHERE formatar_numero(id) = current_setting('teste.falha') $$,
  $$ VALUES (1, TRUE, NULL::text, NULL::text) $$,
  'a tentativa sem sugestão fica registrada, sem base');
SELECT results_eq(
  $$ SELECT prioridade_tentativas, prioridade_modelo::text, prioridade_sugerida_em IS NOT NULL, prioridade_base,
            sugestao_tentativas
     FROM ocorrencias WHERE formatar_numero(id) = current_setting('teste.vazamento') $$,
  $$ VALUES (1, 'modelo-teste', TRUE, current_setting('teste.base_vazamento'), 0) $$,
  'a sugestão guarda modelo, data e base; a repetição não conta tentativa; a categoria não ganha tentativa');
SELECT throws_ok(
  $$ UPDATE ocorrencias SET sugestao_prioridade = 'alta' WHERE formatar_numero(id) = current_setting('teste.falha') $$,
  '23514', NULL,
  'sugestão sem motivo, data e base é recusada pelo banco, venha de onde vier');

-- 11. Relato alterado depois da análise (hoje ninguém edita pela API: a edição é simulada aqui)
UPDATE ocorrencias SET descricao = 'A lâmpada do hall voltou, mas o interfone está mudo.'
WHERE formatar_numero(id) = current_setting('teste.lampada');
UPDATE complementos_ocorrencia SET resposta = 'Não, já parou.'
WHERE ocorrencia_id = current_setting('teste.vazamento_id')::int AND ordem = 1;

SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000009503","role":"authenticated"}';
SELECT results_eq(
  $$ SELECT numero, prioridade_desatualizada FROM fila_ocorrencias
     WHERE numero IN (current_setting('teste.lampada'), current_setting('teste.vazamento'), current_setting('teste.gas'))
     ORDER BY numero $$,
  $$ VALUES (current_setting('teste.vazamento'), TRUE), (current_setting('teste.lampada'), TRUE),
            (current_setting('teste.gas'), FALSE) $$,
  'descrição ou resposta complementar alterada marca a sugestão como desatualizada; as outras seguem valendo');
SELECT results_eq(
  $$ SELECT sugestao_prioridade, prioridade_desatualizada FROM registrar_sugestao_prioridade(current_setting('teste.lampada'),
       'baixa', 'Interfone mudo.', 'modelo-teste', current_setting('teste.base_lampada')) $$,
  $$ VALUES ('media'::text, TRUE) $$,
  'pedir de novo devolve a sugestão antiga marcada como desatualizada, sem sobrescrever');

-- uma resposta da IA que chega depois de o relato mudar é descartada
RESET ROLE;
UPDATE ocorrencias SET descricao = 'O portão não fecha e está batendo nos carros.'
WHERE formatar_numero(id) = current_setting('teste.falha');
SET LOCAL ROLE authenticated;
SELECT results_eq(
  $$ SELECT sugestao_prioridade, prioridade_desatualizada FROM registrar_sugestao_prioridade(current_setting('teste.falha'),
       'baixa', 'Barulho na bomba.', 'modelo-teste', current_setting('teste.base_falha')) $$,
  $$ VALUES (NULL::text, FALSE) $$,
  'resposta com base antiga é descartada: a ocorrência segue sem sugestão');
RESET ROLE;
SELECT results_eq(
  $$ SELECT prioridade_tentativas FROM ocorrencias WHERE formatar_numero(id) = current_setting('teste.falha') $$,
  $$ VALUES (2) $$,
  'a resposta descartada conta como tentativa');

SELECT is(
  (SELECT count(*) FROM ocorrencias WHERE id_solicitacao::text LIKE '00000000-0000-0000-0000-0000000095%'),
  9::bigint,
  'nenhuma chamada de prioridade duplicou ocorrência');

SELECT * FROM finish();
ROLLBACK;
