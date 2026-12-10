-- ORB-91: PR 2 do agrupamento de relatos, a IA. Os candidatos que a API manda para a IA, e a registrar deixa de
-- gravar um grupo igual ao de uma sugestão já rejeitada no condomínio.

-- 1. Os candidatos da análise: relatos do condomínio abertos, das últimas 48 h e fora de incidente, os 10 mais recentes,
-- do mais antigo ao mais novo. Vão a descrição inteira (a API corta para o prompt), a categoria (a decidida, senão a
-- sugerida) e se o relato já está numa sugestão pendente: a API só chama a IA com pelo menos 1 fora de pendente.
-- Lê pela RLS do síndico (SECURITY INVOKER), como a sugestoes_pendentes.
-- Erro: 42501 = não é síndico ativo do condomínio (inclui conta bloqueada e condomínio que não existe).
CREATE FUNCTION candidatos_agrupamento(p_condominio_id INT)
RETURNS TABLE (numero TEXT, local TEXT, descricao TEXT, categoria TEXT, criado_em TIMESTAMPTZ, em_sugestao_pendente BOOLEAN)
LANGUAGE plpgsql STABLE SET search_path = '' AS $$
#variable_conflict use_column
BEGIN
  IF NOT public.sindico_ativo_do_condominio(p_condominio_id) THEN
    RAISE EXCEPTION 'Só o síndico do condomínio acessa o agrupamento de relatos.' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  SELECT public.formatar_numero(c.id), c.local::text, c.descricao::text, cat.nome::text, c.criado_em,
         EXISTS (SELECT 1 FROM public.sugestao_agrupamento_ocorrencias so WHERE so.ocorrencia_id = c.id AND so.pendente)
  FROM (
    SELECT o.id, o.local, o.descricao, o.criado_em, COALESCE(o.categoria, o.sugestao_categoria) AS slug
    FROM public.ocorrencias o
    WHERE o.condominio_id = p_condominio_id AND o.status IN ('registrada', 'em_andamento')
      AND o.criado_em > now() - interval '48 hours'
      AND NOT EXISTS (SELECT 1 FROM public.incidente_ocorrencias io WHERE io.ocorrencia_id = o.id)
    ORDER BY o.criado_em DESC, o.id DESC
    LIMIT 10) c
  LEFT JOIN public.categorias cat ON cat.slug = c.slug
  ORDER BY c.criado_em, c.id;
END;
$$;

REVOKE EXECUTE ON FUNCTION candidatos_agrupamento(INT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION candidatos_agrupamento(INT) TO authenticated;

-- 2. A registrar_sugestao_agrupamento, a partir da versão de 20261208211420, com a regra do grupo rejeitado no fim:
-- depois das travas e da nova conferência, se o conjunto que ficaria pendente é exatamente o de uma sugestão
-- rejeitada do condomínio, devolve (NULL, false) sem gravar. O resto não muda.
-- Registrar (a IA chama). Pelo menos 2 relatos, do condomínio, abertos e fora de incidente.
-- Não toca nenhuma pendente: nasce uma. Toca uma: ela cresce (entram os relatos novos, e o título e o motivo mudam);
-- sem relato novo, nada muda. Toca duas ou mais: nada muda, porque não juntamos sugestões.
-- Trava as pendentes tocadas e depois os relatos, em ordem de id, e confere de novo: se algo mudou no meio
-- (outra sugestão nasceu, um relato foi agrupado ou fechado), 23505 sem gravar, e a próxima análise tenta de novo.
-- Erros: 42501 = não é síndico ativo do condomínio; 22023 = dados inválidos; 23505 = mudou no meio.
CREATE OR REPLACE FUNCTION registrar_sugestao_agrupamento(p_condominio_id INT, p_numeros TEXT[], p_titulo TEXT, p_motivo TEXT)
RETURNS TABLE (sugestao_id INT, alterado BOOLEAN)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
#variable_conflict use_column
DECLARE
  v_titulo TEXT := regexp_replace(p_titulo, '^\s+|\s+$', '', 'g');
  v_motivo TEXT := regexp_replace(p_motivo, '^\s+|\s+$', '', 'g');
  v_ids INT[];
  v_tocadas INT[];
  v_sugestao INT;
  v_novos INT[];
  v_final INT[];
BEGIN
  IF NOT public.sindico_ativo_do_condominio(p_condominio_id) THEN
    RAISE EXCEPTION 'Só o síndico do condomínio acessa o agrupamento de relatos.' USING ERRCODE = '42501';
  END IF;
  IF v_titulo IS NULL OR v_titulo = '' THEN
    RAISE EXCEPTION 'Informe o título.' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF char_length(v_titulo) > 80 THEN
    RAISE EXCEPTION 'Use no máximo 80 caracteres no título.' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF v_motivo IS NULL OR v_motivo = '' THEN
    RAISE EXCEPTION 'Informe o motivo.' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF char_length(v_motivo) > 500 THEN
    RAISE EXCEPTION 'Use no máximo 500 caracteres no motivo.' USING ERRCODE = 'invalid_parameter_value';
  END IF;

  -- o mesmo número repetido conta uma vez; número fora do formato vira nulo e é recusado abaixo
  SELECT array_agg(DISTINCT public.id_do_numero(n)) INTO v_ids FROM unnest(p_numeros) AS n;
  IF COALESCE(cardinality(v_ids), 0) < 2 THEN
    RAISE EXCEPTION 'Agrupe pelo menos 2 relatos.' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF (SELECT count(*) FROM public.ocorrencias o
      WHERE o.id = ANY (v_ids) AND o.condominio_id = p_condominio_id AND o.status IN ('registrada', 'em_andamento')
        AND NOT EXISTS (SELECT 1 FROM public.incidente_ocorrencias io WHERE io.ocorrencia_id = o.id))
     <> cardinality(v_ids) THEN
    RAISE EXCEPTION 'Os relatos precisam ser abertos, deste condomínio e fora de incidente.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;

  SELECT array_agg(DISTINCT so.sugestao_id) INTO v_tocadas
  FROM public.sugestao_agrupamento_ocorrencias so
  WHERE so.pendente AND so.ocorrencia_id = ANY (v_ids);
  IF cardinality(v_tocadas) > 1 THEN
    RETURN QUERY SELECT NULL::INT, FALSE;
    RETURN;
  END IF;

  -- a ordem das travas é a de confirmar e rejeitar: a sugestão, depois os relatos
  PERFORM 1 FROM public.sugestoes_agrupamento s WHERE s.id = ANY (v_tocadas) ORDER BY s.id FOR UPDATE;
  PERFORM 1 FROM public.ocorrencias o WHERE o.id = ANY (v_ids) ORDER BY o.id FOR UPDATE;

  IF (SELECT count(*) FROM public.ocorrencias o
      WHERE o.id = ANY (v_ids) AND o.status IN ('registrada', 'em_andamento')
        AND NOT EXISTS (SELECT 1 FROM public.incidente_ocorrencias io WHERE io.ocorrencia_id = o.id))
     <> cardinality(v_ids)
     OR (SELECT array_agg(DISTINCT so.sugestao_id) FROM public.sugestao_agrupamento_ocorrencias so
         WHERE so.pendente AND so.ocorrencia_id = ANY (v_ids)) IS DISTINCT FROM v_tocadas THEN
    RAISE EXCEPTION 'As sugestões mudaram. Tente de novo.' USING ERRCODE = 'unique_violation';
  END IF;

  -- o conjunto que ficaria pendente: o grupo, ou a pendente tocada com os relatos novos
  IF v_tocadas IS NULL THEN
    v_final := v_ids;
  ELSE
    v_sugestao := v_tocadas[1];
    SELECT array_agg(i) INTO v_novos FROM unnest(v_ids) AS i
    WHERE NOT EXISTS (SELECT 1 FROM public.sugestao_agrupamento_ocorrencias so
                      WHERE so.sugestao_id = v_sugestao AND so.ocorrencia_id = i);
    IF v_novos IS NULL THEN
      RETURN QUERY SELECT v_sugestao, FALSE;
      RETURN;
    END IF;
    SELECT array_agg(so.ocorrencia_id) INTO v_final FROM public.sugestao_agrupamento_ocorrencias so
    WHERE so.sugestao_id = v_sugestao;
    v_final := v_final || v_novos;
  END IF;

  -- PR 2: o síndico já rejeitou exatamente esse conjunto neste condomínio. Não grava, como no grupo que toca duas
  -- pendentes. Um conjunto com um relato a mais, ou só uma parte do rejeitado, continua valendo.
  IF EXISTS (
    SELECT 1 FROM public.sugestoes_agrupamento s
    WHERE s.condominio_id = p_condominio_id AND s.estado = 'rejeitada'
      AND (SELECT array_agg(so.ocorrencia_id ORDER BY so.ocorrencia_id)
           FROM public.sugestao_agrupamento_ocorrencias so WHERE so.sugestao_id = s.id)
          = (SELECT array_agg(i ORDER BY i) FROM unnest(v_final) AS i)) THEN
    RETURN QUERY SELECT NULL::INT, FALSE;
    RETURN;
  END IF;

  IF v_tocadas IS NULL THEN
    INSERT INTO public.sugestoes_agrupamento (condominio_id, titulo, motivo)
    VALUES (p_condominio_id, v_titulo, v_motivo)
    RETURNING id INTO v_sugestao;
    INSERT INTO public.sugestao_agrupamento_ocorrencias (sugestao_id, ocorrencia_id, condominio_id)
    SELECT v_sugestao, i, p_condominio_id FROM unnest(v_ids) AS i;
    RETURN QUERY SELECT v_sugestao, TRUE;
    RETURN;
  END IF;

  INSERT INTO public.sugestao_agrupamento_ocorrencias (sugestao_id, ocorrencia_id, condominio_id)
  SELECT v_sugestao, i, p_condominio_id FROM unnest(v_novos) AS i;
  UPDATE public.sugestoes_agrupamento s SET titulo = v_titulo, motivo = v_motivo WHERE s.id = v_sugestao;
  RETURN QUERY SELECT v_sugestao, TRUE;
END;
$$;
