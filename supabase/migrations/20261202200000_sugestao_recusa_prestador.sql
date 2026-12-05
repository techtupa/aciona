-- ORB-60: a sugestão de categoria recusa o prestador, também no caminho de quem registrou o relato.
-- Antes, quem registrou o relato gravava a sugestão com qualquer vínculo; agora o vínculo precisa ser de morador ou síndico.
-- Corpo igual ao de 20261202180000_classificacao_exige_conta_ativa.sql, mais a condição do papel.

CREATE OR REPLACE FUNCTION registrar_sugestao_categoria(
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
      AND v.papel IN ('morador', 'sindico')
      AND (v.papel = 'sindico' OR v_ocorrencia.criado_por = v_usuario)) THEN
    RAISE EXCEPTION 'Sua conta não tem acesso a esta ocorrência.' USING ERRCODE = '42501';
  END IF;

  IF NOT public.conta_ativa() THEN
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
