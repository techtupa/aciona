-- ORB-77: revisão dos privilégios das tabelas públicas.
BEGIN;
SELECT plan(29);

-- 1. Nenhuma tabela pública concede privilégios perigosos.
SELECT ok(NOT EXISTS (
  SELECT 1 FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public'
    AND c.relkind IN ('r', 'p')
    AND has_table_privilege('anon', c.oid, 'TRUNCATE,REFERENCES,TRIGGER,MAINTAIN')
), 'anon não tem TRUNCATE, REFERENCES, TRIGGER ou MAINTAIN nas tabelas públicas');

SELECT ok(NOT EXISTS (
  SELECT 1 FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public'
    AND c.relkind IN ('r', 'p')
    AND has_table_privilege('authenticated', c.oid, 'TRUNCATE,REFERENCES,TRIGGER,MAINTAIN')
), 'authenticated não tem TRUNCATE, REFERENCES, TRIGGER ou MAINTAIN nas tabelas públicas');

-- 2. Escrita direta por privilégios de tabela permanece bloqueada.
SELECT ok(NOT EXISTS (
  SELECT 1 FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public'
    AND c.relkind IN ('r', 'p')
    AND has_table_privilege('anon', c.oid, 'INSERT,UPDATE,DELETE')
), 'anon não tem INSERT, UPDATE ou DELETE direto nas tabelas públicas');

SELECT ok(NOT EXISTS (
  SELECT 1 FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public'
    AND c.relkind IN ('r', 'p')
    AND has_table_privilege('authenticated', c.oid, 'INSERT,UPDATE,DELETE')
), 'authenticated não tem escrita por privilégio de tabela');

-- 3. Leitura das quatro tabelas permanece restrita a authenticated.
SELECT is(has_table_privilege('authenticated', 'public.categorias', 'SELECT'), TRUE, 'authenticated lê categorias');
SELECT is(has_table_privilege('authenticated', 'public.condominios', 'SELECT'), TRUE, 'authenticated lê condominios');
SELECT is(has_table_privilege('authenticated', 'public.vinculos', 'SELECT'), TRUE, 'authenticated lê vinculos');
SELECT is(has_table_privilege('authenticated', 'public.ocorrencias', 'SELECT'), TRUE, 'authenticated lê ocorrencias');

SELECT is(has_table_privilege('anon', 'public.categorias', 'SELECT'), FALSE, 'anon não lê categorias');
SELECT is(has_table_privilege('anon', 'public.condominios', 'SELECT'), FALSE, 'anon não lê condominios');
SELECT is(has_table_privilege('anon', 'public.vinculos', 'SELECT'), FALSE, 'anon não lê vinculos');
SELECT is(has_table_privilege('anon', 'public.ocorrencias', 'SELECT'), FALSE, 'anon não lê ocorrencias');

-- 4. Registro de ocorrência: somente as cinco colunas autorizadas.
SELECT ok((
  has_column_privilege('authenticated', 'public.ocorrencias', 'condominio_id', 'INSERT')
  AND has_column_privilege('authenticated', 'public.ocorrencias', 'local', 'INSERT')
  AND has_column_privilege('authenticated', 'public.ocorrencias', 'descricao', 'INSERT')
  AND has_column_privilege('authenticated', 'public.ocorrencias', 'origem', 'INSERT')
  AND has_column_privilege('authenticated', 'public.ocorrencias', 'id_solicitacao', 'INSERT')
), 'authenticated pode inserir nas cinco colunas necessárias de ocorrencias');

SELECT ok(NOT EXISTS (
  SELECT 1
  FROM unnest(ARRAY['condominio_id', 'categoria', 'local', 'descricao', 'origem', 'id_solicitacao']) AS c(coluna)
  WHERE has_column_privilege('anon', 'public.ocorrencias', c.coluna, 'INSERT')
), 'anon não pode inserir em nenhuma coluna de ocorrencias');

SELECT is(has_column_privilege('authenticated', 'public.ocorrencias', 'categoria', 'INSERT'), FALSE,
  'authenticated não insere diretamente a categoria');

-- 5. Complementos: preservar somente as colunas de inserção necessárias.
SELECT ok((
  has_column_privilege('authenticated', 'public.complementos_ocorrencia', 'ocorrencia_id', 'INSERT')
  AND has_column_privilege('authenticated', 'public.complementos_ocorrencia', 'ordem', 'INSERT')
  AND has_column_privilege('authenticated', 'public.complementos_ocorrencia', 'pergunta', 'INSERT')
  AND has_column_privilege('authenticated', 'public.complementos_ocorrencia', 'resposta', 'INSERT')
), 'authenticated pode inserir nas quatro colunas necessárias dos complementos');

SELECT ok(NOT EXISTS (
  SELECT 1
  FROM unnest(ARRAY['ocorrencia_id', 'ordem', 'pergunta', 'resposta']) AS c(coluna)
  WHERE has_column_privilege('anon', 'public.complementos_ocorrencia', c.coluna, 'INSERT')
), 'anon não insere complementos');

SELECT is(has_table_privilege('authenticated', 'public.complementos_ocorrencia', 'SELECT'), TRUE,
  'authenticated pode consultar complementos');

SELECT is(has_table_privilege('anon', 'public.complementos_ocorrencia', 'SELECT'), FALSE,
  'anon não consulta complementos');

SELECT is(has_table_privilege('authenticated', 'public.complementos_ocorrencia', 'UPDATE,DELETE'), FALSE,
  'authenticated não atualiza nem apaga complementos');

SELECT is(has_table_privilege('anon', 'public.complementos_ocorrencia', 'UPDATE,DELETE'), FALSE,
  'anon não atualiza nem apaga complementos');

-- 6. Sequências: anon sem acesso; authenticated somente USAGE.
SELECT ok(NOT (
  has_sequence_privilege('anon', 'public.ocorrencias_id_seq', 'USAGE,SELECT,UPDATE')
  OR has_sequence_privilege('anon', 'public.complementos_ocorrencia_id_seq', 'USAGE,SELECT,UPDATE')
), 'anon não acessa as sequências de ocorrencias e complementos');

SELECT ok((
  has_sequence_privilege('authenticated', 'public.ocorrencias_id_seq', 'USAGE')
  AND has_sequence_privilege('authenticated', 'public.complementos_ocorrencia_id_seq', 'USAGE')
), 'authenticated tem USAGE nas duas sequências');

SELECT ok(NOT (
  has_sequence_privilege('authenticated', 'public.ocorrencias_id_seq', 'SELECT')
  OR has_sequence_privilege('authenticated', 'public.complementos_ocorrencia_id_seq', 'SELECT')
), 'authenticated não lê diretamente as sequências');

SELECT ok(NOT (
  has_sequence_privilege('authenticated', 'public.ocorrencias_id_seq', 'UPDATE')
  OR has_sequence_privilege('authenticated', 'public.complementos_ocorrencia_id_seq', 'UPDATE')
), 'authenticated não altera diretamente as sequências');

-- 7. A função de registro continua acessível somente a authenticated.
SELECT is(
  has_function_privilege('authenticated',
    'public.registrar_ocorrencia(integer,text,text,text,text,uuid,jsonb)', 'EXECUTE'),
  TRUE, 'authenticated executa registrar_ocorrencia');

SELECT is(
  has_function_privilege('anon',
    'public.registrar_ocorrencia(integer,text,text,text,text,uuid,jsonb)', 'EXECUTE'),
  FALSE, 'anon não executa registrar_ocorrencia');

-- 8. Privilégios padrão de tabelas criadas por postgres.
SELECT ok(NOT EXISTS (
  SELECT 1
  FROM pg_default_acl d
  CROSS JOIN LATERAL aclexplode(d.defaclacl) a
  WHERE d.defaclrole = 'postgres'::regrole
    AND d.defaclnamespace = 'public'::regnamespace
    AND d.defaclobjtype = 'r'
    AND a.grantee IN ('anon'::regrole, 'authenticated'::regrole)
    AND a.privilege_type IN (
      'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE',
      'REFERENCES', 'TRIGGER', 'MAINTAIN', 'SELECT'
    )
), 'postgres não concede privilégios padrão de tabela a anon ou authenticated');

-- 9. Objetos do schema public pertencem ao postgres.
SELECT ok(NOT EXISTS (
  SELECT 1 FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public'
    AND c.relkind IN ('r', 'p', 'S', 'v')
    AND c.relowner <> 'postgres'::regrole
), 'todas as tabelas, sequências e views do public pertencem ao postgres');

SELECT * FROM finish();
ROLLBACK;
