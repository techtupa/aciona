-- ORB-87: classificação das ocorrências em quatro estados (a_classificar, sugerida, confirmada, corrigida).
-- A IA sugere uma categoria depois da gravação e o síndico confirma ou corrige. A sugestão fica guardada para avaliação,
-- e uma sugestão atrasada ou repetida nunca sobrescreve a decisão do síndico: isso é garantido aqui no banco,
-- não só na API. Decisões em supabase/README.md (seção do ORB-87).

-- 1. Colunas novas. "categoria" passa a ser a categoria FINAL, escolhida pelo síndico, e fica nula até lá.
ALTER TABLE ocorrencias
  ALTER COLUMN categoria DROP NOT NULL,
  ALTER COLUMN categoria DROP DEFAULT,
  ADD COLUMN classificacao VARCHAR(20) NOT NULL DEFAULT 'a_classificar'
    CHECK (classificacao IN ('a_classificar', 'sugerida', 'confirmada', 'corrigida')),
  -- sugestão da IA
  ADD COLUMN sugestao_categoria VARCHAR(30) REFERENCES categorias (slug),
  ADD COLUMN sugestao_motivo VARCHAR(300) CHECK (length(trim(sugestao_motivo)) > 0),
  ADD COLUMN sugestao_modelo VARCHAR(80),
  ADD COLUMN sugerida_em TIMESTAMPTZ,
  -- tentativas de sugestão, com ou sem resultado: a futura "rede de segurança na abertura da fila"
  -- procura as pendentes que nunca foram tentadas (sugestao_tentada_em nulo)
  ADD COLUMN sugestao_tentativas INT NOT NULL DEFAULT 0 CHECK (sugestao_tentativas >= 0),
  ADD COLUMN sugestao_tentada_em TIMESTAMPTZ,
  -- decisão do síndico
  ADD COLUMN classificada_por UUID REFERENCES auth.users (id) ON DELETE SET NULL,
  ADD COLUMN classificada_em TIMESTAMPTZ;

-- 2. Dados existentes: o 'outros' gravado até aqui era o valor padrão, não a decisão de alguém.
-- Tudo volta para a_classificar e o síndico classifica (o seed local monta a própria mistura de estados).
-- O trigger de atualizado_em fica desligado só neste UPDATE: é ajuste de esquema, não edição de alguém,
-- e a data da última mudança de cada ocorrência continua a mesma.
ALTER TABLE ocorrencias DISABLE TRIGGER trg_ocorrencias_atualizado_em;
UPDATE ocorrencias SET categoria = NULL;
ALTER TABLE ocorrencias ENABLE TRIGGER trg_ocorrencias_atualizado_em;

-- 3. O estado tem que combinar com os campos. Um estado incoerente é recusado, venha de onde vier.
ALTER TABLE ocorrencias ADD CONSTRAINT ocorrencias_classificacao_coerente CHECK (
  CASE classificacao
    WHEN 'a_classificar' THEN categoria IS NULL AND sugestao_categoria IS NULL
    WHEN 'sugerida'      THEN categoria IS NULL AND sugestao_categoria IS NOT NULL
    -- sugestao_categoria IS NOT NULL explícito: comparação com nulo daria nulo, e o CHECK aceitaria
    WHEN 'confirmada'    THEN sugestao_categoria IS NOT NULL AND categoria = sugestao_categoria
    WHEN 'corrigida'     THEN categoria IS NOT NULL AND categoria IS DISTINCT FROM sugestao_categoria
  END
);
-- sugestão sempre vem com motivo e data; decisão sempre vem com data
ALTER TABLE ocorrencias ADD CONSTRAINT ocorrencias_sugestao_completa CHECK (
  sugestao_categoria IS NULL OR (sugestao_motivo IS NOT NULL AND sugerida_em IS NOT NULL)
);
ALTER TABLE ocorrencias ADD CONSTRAINT ocorrencias_decisao_datada CHECK (
  classificacao NOT IN ('confirmada', 'corrigida') OR classificada_em IS NOT NULL
);

-- 4. Proteção da decisão humana e da sugestão original, para qualquer UPDATE (não só pelas funções abaixo).
CREATE FUNCTION proteger_classificacao() RETURNS TRIGGER
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  -- a sugestão é gravada uma vez só e nunca é trocada nem apagada
  IF OLD.sugestao_categoria IS NOT NULL AND (
       NEW.sugestao_categoria IS DISTINCT FROM OLD.sugestao_categoria
       OR NEW.sugestao_motivo IS DISTINCT FROM OLD.sugestao_motivo
       OR NEW.sugestao_modelo IS DISTINCT FROM OLD.sugestao_modelo
       OR NEW.sugerida_em IS DISTINCT FROM OLD.sugerida_em) THEN
    RAISE EXCEPTION 'A sugestão de categoria já foi gravada e não pode ser trocada.'
      USING ERRCODE = 'check_violation';
  END IF;
  -- depois da decisão do síndico, nada volta para a_classificar ou sugerida
  IF OLD.classificacao IN ('confirmada', 'corrigida')
     AND NEW.classificacao NOT IN ('confirmada', 'corrigida') THEN
    RAISE EXCEPTION 'A categoria já foi decidida pelo síndico.'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_ocorrencias_proteger_classificacao
  BEFORE UPDATE ON ocorrencias
  FOR EACH ROW EXECUTE FUNCTION proteger_classificacao();

-- pendentes de classificação por condomínio (a futura rede de segurança e a fila filtram por aqui)
CREATE INDEX idx_ocorrencias_a_classificar ON ocorrencias (condominio_id, criado_em)
  WHERE classificacao = 'a_classificar';

-- 5. Gravação direta: o morador não grava mais a categoria (a ocorrência nasce em a_classificar),
-- e ninguém grava as colunas de classificação pela API REST do Supabase. Só pelas funções abaixo.
REVOKE INSERT ON ocorrencias FROM anon, authenticated;
GRANT INSERT (condominio_id, local, descricao, origem, id_solicitacao) ON ocorrencias TO authenticated;

-- 6. Registro: a assinatura não muda, porque a API ainda envia p_categoria.
-- O valor não é gravado (toda ocorrência nova nasce em a_classificar), mas um slug fora do catálogo continua
-- recusado com o mesmo erro de antes (23503 citando "categoria"), que a API traduz para 400.
CREATE OR REPLACE FUNCTION registrar_ocorrencia(
  p_condominio_id INT,
  p_local TEXT,
  p_descricao TEXT,
  p_categoria TEXT DEFAULT 'outros',
  p_origem TEXT DEFAULT 'formulario',
  p_id_solicitacao UUID DEFAULT gen_random_uuid()
) RETURNS TABLE (numero TEXT, ja_existia BOOLEAN)
LANGUAGE plpgsql AS $$
DECLARE
  v_id INT;
  v_condominio INT;
BEGIN
  IF p_categoria IS NOT NULL AND NOT EXISTS (SELECT 1 FROM categorias c WHERE c.slug = p_categoria) THEN
    RAISE EXCEPTION 'A categoria "%" não existe no catálogo.', p_categoria USING ERRCODE = '23503';
  END IF;

  -- envio repetido: devolve o número que já existe, se for do mesmo condomínio
  SELECT o.id, o.condominio_id INTO v_id, v_condominio
  FROM ocorrencias o WHERE o.id_solicitacao = p_id_solicitacao;
  IF v_id IS NOT NULL THEN
    IF v_condominio <> p_condominio_id THEN
      RAISE EXCEPTION 'Sua conta não tem acesso a este condomínio.' USING ERRCODE = '42501';
    END IF;
    RETURN QUERY SELECT formatar_numero(v_id), TRUE;
    RETURN;
  END IF;

  INSERT INTO ocorrencias (condominio_id, local, descricao, origem, id_solicitacao)
  VALUES (p_condominio_id, trim(p_local), trim(p_descricao),
          COALESCE(p_origem, 'formulario'), p_id_solicitacao)
  ON CONFLICT (id_solicitacao) DO NOTHING
  RETURNING id INTO v_id;

  IF v_id IS NOT NULL THEN
    RETURN QUERY SELECT formatar_numero(v_id), FALSE;
    RETURN;
  END IF;

  -- dois envios iguais chegaram ao mesmo tempo: o outro gravou primeiro
  SELECT o.id, o.condominio_id INTO v_id, v_condominio
  FROM ocorrencias o WHERE o.id_solicitacao = p_id_solicitacao;
  -- identificador de um registro que esta conta não enxerga: não volta nada (409 na API)
  IF v_id IS NULL THEN
    RETURN;
  END IF;
  IF v_condominio <> p_condominio_id THEN
    RAISE EXCEPTION 'Sua conta não tem acesso a este condomínio.' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY SELECT formatar_numero(v_id), TRUE;
END;
$$;

-- 7. Fila: LEFT JOIN nas categorias, para nenhuma ocorrência sumir enquanto não houver categoria.
-- As colunas antigas ficam na mesma ordem; "categoria" passa a ser o nome da categoria final (ou nulo).
CREATE OR REPLACE VIEW fila_ocorrencias WITH (security_invoker = true) AS
SELECT
  formatar_numero(o.id) AS numero,
  o.id,
  o.condominio_id,
  c.nome AS condominio,
  cat.nome AS categoria,
  o.local,
  LEFT(o.descricao, 120) AS resumo,
  o.status,
  o.origem,
  o.criado_em,
  o.classificacao,
  o.categoria AS categoria_slug,
  o.sugestao_categoria AS sugestao_slug,
  sug.nome AS sugestao_nome,
  o.sugestao_motivo
FROM ocorrencias o
JOIN condominios c ON c.id = o.condominio_id
LEFT JOIN categorias cat ON cat.slug = o.categoria
LEFT JOIN categorias sug ON sug.slug = o.sugestao_categoria;

-- 8. Funções da classificação. São SECURITY DEFINER porque gravam colunas que a RLS e os GRANTs
-- não liberam para ninguém: cada uma confere, por dentro, se quem chama pode agir naquela ocorrência.
-- search_path vazio e nomes qualificados: nenhum objeto criado por outra pessoa entra no lugar dos nossos.

-- "AC-0042" vira 42; formato errado vira nulo (a função que chama responde "não encontrada")
CREATE FUNCTION id_do_numero(p_numero TEXT) RETURNS INT
LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT CASE WHEN p_numero ~ '^AC-[0-9]{4,9}$' THEN substr(p_numero, 4)::int END;
$$;

-- estado atual no formato do contrato (o mesmo para as duas funções)
CREATE FUNCTION classificacao_da_ocorrencia(p_id INT)
RETURNS TABLE (
  numero TEXT, classificacao TEXT,
  sugestao_slug TEXT, sugestao_nome TEXT, sugestao_motivo TEXT,
  categoria_slug TEXT, categoria_nome TEXT)
LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT public.formatar_numero(o.id), o.classificacao::text,
         o.sugestao_categoria::text, sug.nome::text, o.sugestao_motivo::text,
         o.categoria::text, cat.nome::text
  FROM public.ocorrencias o
  LEFT JOIN public.categorias sug ON sug.slug = o.sugestao_categoria
  LEFT JOIN public.categorias cat ON cat.slug = o.categoria
  WHERE o.id = p_id;
$$;

-- Grava a sugestão da IA. Quem pode: quem registrou a ocorrência (com vínculo ativo) ou o síndico do condomínio.
-- p_slug nulo = a IA falhou, ficou em dúvida ou respondeu fora do catálogo: só registra a tentativa.
-- Só grava se a ocorrência ainda estiver em a_classificar; senão não mexe em nada e devolve o estado atual
-- (sugestão repetida ou atrasada não sobrescreve nada).
-- Erros: P0002 = não encontrada (404), 42501 = sem acesso (403), 23503 = categoria fora do catálogo (400).
CREATE FUNCTION registrar_sugestao_categoria(
  p_numero TEXT,
  p_slug TEXT,
  p_motivo TEXT DEFAULT NULL,
  p_modelo TEXT DEFAULT NULL
) RETURNS TABLE (
  numero TEXT, classificacao TEXT,
  sugestao_slug TEXT, sugestao_nome TEXT, sugestao_motivo TEXT,
  categoria_slug TEXT, categoria_nome TEXT)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_id INT := public.id_do_numero(p_numero);
  v_usuario UUID := auth.uid();
  v_ocorrencia public.ocorrencias%ROWTYPE;
  v_motivo TEXT := left(trim(p_motivo), 300);
BEGIN
  -- trava a linha: uma decisão do síndico chegando ao mesmo tempo espera esta função terminar, ou vice-versa
  SELECT * INTO v_ocorrencia FROM public.ocorrencias o WHERE o.id = v_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Ocorrência % não encontrada.', p_numero USING ERRCODE = 'P0002';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.vinculos v
    WHERE v.usuario_id = v_usuario
      AND v.condominio_id = v_ocorrencia.condominio_id
      AND (v.papel = 'sindico' OR v_ocorrencia.criado_por = v_usuario)) THEN
    RAISE EXCEPTION 'Sua conta não tem acesso a esta ocorrência.' USING ERRCODE = '42501';
  END IF;

  IF p_slug IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.categorias c WHERE c.slug = p_slug) THEN
    RAISE EXCEPTION 'A categoria "%" não existe no catálogo.', p_slug USING ERRCODE = '23503';
  END IF;
  IF p_slug IS NOT NULL AND (v_motivo IS NULL OR v_motivo = '') THEN
    RAISE EXCEPTION 'A sugestão precisa de um motivo.' USING ERRCODE = '22023';
  END IF;

  IF v_ocorrencia.classificacao = 'a_classificar' THEN
    UPDATE public.ocorrencias o SET
      sugestao_tentativas = o.sugestao_tentativas + 1,
      sugestao_tentada_em = now(),
      classificacao = CASE WHEN p_slug IS NULL THEN 'a_classificar' ELSE 'sugerida' END,
      sugestao_categoria = p_slug,
      sugestao_motivo = CASE WHEN p_slug IS NULL THEN NULL ELSE v_motivo END,
      sugestao_modelo = CASE WHEN p_slug IS NULL THEN NULL ELSE left(p_modelo, 80) END,
      sugerida_em = CASE WHEN p_slug IS NULL THEN NULL ELSE now() END
    -- conferido de novo aqui: é o que vale se outra gravação tiver passado na frente
    WHERE o.id = v_id AND o.classificacao = 'a_classificar';
  END IF;

  RETURN QUERY SELECT * FROM public.classificacao_da_ocorrencia(v_id);
END;
$$;

-- Decisão do síndico: o mesmo slug da sugestão confirma; outro slug (ou nenhuma sugestão) corrige.
-- Só o síndico do condomínio da ocorrência. Pode decidir de novo depois; a sugestão original não muda.
-- Erros: P0002 = não encontrada (404), 42501 = não é síndico do condomínio (403), 23503 = categoria fora do catálogo (400).
CREATE FUNCTION classificar_ocorrencia(p_numero TEXT, p_slug TEXT)
RETURNS TABLE (
  numero TEXT, classificacao TEXT,
  sugestao_slug TEXT, sugestao_nome TEXT, sugestao_motivo TEXT,
  categoria_slug TEXT, categoria_nome TEXT)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_id INT := public.id_do_numero(p_numero);
  v_usuario UUID := auth.uid();
  v_ocorrencia public.ocorrencias%ROWTYPE;
BEGIN
  SELECT * INTO v_ocorrencia FROM public.ocorrencias o WHERE o.id = v_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Ocorrência % não encontrada.', p_numero USING ERRCODE = 'P0002';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.vinculos v
    WHERE v.usuario_id = v_usuario
      AND v.condominio_id = v_ocorrencia.condominio_id
      AND v.papel = 'sindico') THEN
    RAISE EXCEPTION 'Só o síndico do condomínio classifica esta ocorrência.' USING ERRCODE = '42501';
  END IF;

  IF p_slug IS NULL OR NOT EXISTS (SELECT 1 FROM public.categorias c WHERE c.slug = p_slug) THEN
    RAISE EXCEPTION 'A categoria "%" não existe no catálogo.', p_slug USING ERRCODE = '23503';
  END IF;

  UPDATE public.ocorrencias o SET
    categoria = p_slug,
    classificacao = CASE WHEN p_slug = o.sugestao_categoria THEN 'confirmada' ELSE 'corrigida' END,
    classificada_por = v_usuario,
    classificada_em = now()
  WHERE o.id = v_id;

  RETURN QUERY SELECT * FROM public.classificacao_da_ocorrencia(v_id);
END;
$$;

-- 9. Quem executa: as duas funções da classificação, só quem está logado.
-- As auxiliares não são chamadas de fora.
REVOKE EXECUTE ON FUNCTION registrar_sugestao_categoria(TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION registrar_sugestao_categoria(TEXT, TEXT, TEXT, TEXT) TO authenticated;
REVOKE EXECUTE ON FUNCTION classificar_ocorrencia(TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION classificar_ocorrencia(TEXT, TEXT) TO authenticated;
REVOKE EXECUTE ON FUNCTION classificacao_da_ocorrencia(INT) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION id_do_numero(TEXT) FROM PUBLIC, anon, authenticated;
