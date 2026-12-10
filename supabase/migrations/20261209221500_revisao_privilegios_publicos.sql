-- ORB-77: revisão dos privilégios públicos.
-- Mantém a leitura autenticada e a gravação somente pelas colunas/RPCs necessárias.

-- Remove privilégios perigosos de todas as tabelas públicas existentes.
REVOKE TRUNCATE, REFERENCES, TRIGGER, MAINTAIN
ON ALL TABLES IN SCHEMA public
FROM anon, authenticated;

-- Corrige as quatro tabelas que tinham privilégios amplos.
REVOKE ALL ON TABLE
  public.categorias,
  public.condominios,
  public.vinculos,
  public.ocorrencias
FROM anon, authenticated;

-- Leitura continua disponível para usuários autenticados.
GRANT SELECT ON TABLE
  public.categorias,
  public.condominios,
  public.vinculos,
  public.ocorrencias
TO authenticated;

-- Remove concessões antigas de INSERT por coluna, inclusive categoria.
REVOKE INSERT (
  condominio_id,
  categoria,
  local,
  descricao,
  origem,
  id_solicitacao
)
ON public.ocorrencias
FROM anon, authenticated;

-- O registro direto continua permitido somente nas cinco colunas necessárias.
GRANT INSERT (
  condominio_id,
  local,
  descricao,
  origem,
  id_solicitacao
)
ON public.ocorrencias
TO authenticated;

-- As funções de registro precisam gerar IDs, mas não ler ou alterar sequências.
REVOKE ALL ON SEQUENCE
  public.ocorrencias_id_seq,
  public.complementos_ocorrencia_id_seq
FROM anon, authenticated;

GRANT USAGE ON SEQUENCE
  public.ocorrencias_id_seq,
  public.complementos_ocorrencia_id_seq
TO authenticated;

-- Evita que novas tabelas criadas por postgres recebam privilégios amplos.
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
REVOKE ALL ON TABLES FROM anon, authenticated;
