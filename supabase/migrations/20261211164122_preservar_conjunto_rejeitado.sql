-- ORB-149: guardar a revisão rejeitada sem perder vínculos nem reinterpretar decisões anteriores.
-- Sem uma revisão armazenada, a comparação legada continua usando todos os vínculos históricos.
ALTER TABLE public.sugestoes_agrupamento ADD COLUMN ids_rejeitados int[];

CREATE OR REPLACE FUNCTION public.rejeitar_sugestao_agrupamento(p_condominio_id int, p_sugestao_id int, p_base text)
RETURNS TABLE (id int, estado text, alterado boolean)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_sugestao public.sugestoes_agrupamento;
  v_ids int[];
BEGIN
  IF NOT public.sindico_ativo_do_condominio(p_condominio_id) THEN
    RAISE EXCEPTION 'Só o síndico do condomínio acessa o agrupamento de relatos.' USING ERRCODE = '42501';
  END IF;
  IF p_base IS NULL OR p_base = '' THEN
    RAISE EXCEPTION 'Informe a base da sugestão.' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  SELECT * INTO v_sugestao FROM public.sugestoes_agrupamento s
  WHERE s.id = p_sugestao_id AND s.condominio_id = p_condominio_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Sugestão não encontrada.' USING ERRCODE = 'P0002';
  END IF;
  IF v_sugestao.estado = 'rejeitada' AND v_sugestao.base_decidida = p_base THEN
    RETURN QUERY SELECT v_sugestao.id, 'rejeitada'::text, false;
    RETURN;
  END IF;
  IF v_sugestao.estado <> 'pendente' THEN
    RAISE EXCEPTION 'A sugestão mudou. Atualize e revise de novo.' USING ERRCODE = 'unique_violation';
  END IF;
  PERFORM o.id FROM public.ocorrencias o JOIN public.sugestao_agrupamento_ocorrencias so ON so.ocorrencia_id = o.id
  WHERE so.sugestao_id = v_sugestao.id ORDER BY o.id FOR UPDATE OF o;
  SELECT r.ids INTO v_ids FROM public.revisao_do_agrupamento(v_sugestao.id) r;
  IF NOT FOUND OR public.base_da_sugestao(v_sugestao.id) <> p_base THEN
    RAISE EXCEPTION 'A sugestão mudou. Atualize e revise de novo.' USING ERRCODE = 'unique_violation';
  END IF;
  UPDATE public.sugestoes_agrupamento s SET estado = 'rejeitada', ids_rejeitados = v_ids,
    base_decidida = p_base, decidida_por = auth.uid(), decidida_em = now() WHERE s.id = v_sugestao.id;
  UPDATE public.sugestao_agrupamento_ocorrencias so SET pendente = false WHERE so.sugestao_id = v_sugestao.id;
  RETURN QUERY SELECT v_sugestao.id, 'rejeitada'::text, true;
END;
$$;

CREATE OR REPLACE FUNCTION public.registrar_sugestao_agrupamento(p_condominio_id int, p_numeros text[], p_titulo text, p_motivo text)
RETURNS TABLE (sugestao_id int, alterado boolean)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
#variable_conflict use_column
DECLARE
  v_titulo text := regexp_replace(p_titulo, '^\s+|\s+$', '', 'g');
  v_motivo text := regexp_replace(p_motivo, '^\s+|\s+$', '', 'g');
  v_ids int[];
  v_tocadas int[];
  v_sugestao int;
  v_novos int[];
  v_final int[];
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
  SELECT array_agg(DISTINCT i ORDER BY i) INTO v_ids FROM unnest(p_numeros) n
  CROSS JOIN LATERAL (SELECT public.id_do_numero(n) AS i) ids;
  IF COALESCE(cardinality(v_ids), 0) < 2 THEN
    RAISE EXCEPTION 'Agrupe pelo menos 2 relatos.' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF (SELECT count(*) FROM public.ocorrencias o
      WHERE o.id = ANY (v_ids) AND o.condominio_id = p_condominio_id AND o.status IN ('registrada', 'em_andamento')
        AND NOT EXISTS (SELECT 1 FROM public.incidente_ocorrencias io WHERE io.ocorrencia_id = o.id)) <> cardinality(v_ids) THEN
    RAISE EXCEPTION 'Os relatos precisam ser abertos, deste condomínio e fora de incidente.' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  SELECT array_agg(DISTINCT so.sugestao_id) INTO v_tocadas FROM public.sugestao_agrupamento_ocorrencias so
  WHERE so.pendente AND so.ocorrencia_id = ANY (v_ids);
  IF cardinality(v_tocadas) > 1 THEN
    RETURN QUERY SELECT NULL::int, false;
    RETURN;
  END IF;

  v_sugestao := v_tocadas[1];
  PERFORM 1 FROM public.sugestoes_agrupamento s WHERE s.id = v_sugestao FOR UPDATE;
  -- A comparação ao crescer também depende dos membros que não vieram na proposta.
  PERFORM 1 FROM public.ocorrencias o WHERE o.id = ANY (v_ids) OR o.id IN
    (SELECT so.ocorrencia_id FROM public.sugestao_agrupamento_ocorrencias so WHERE so.sugestao_id = v_sugestao)
  ORDER BY o.id FOR UPDATE;
  IF (SELECT count(*) FROM public.ocorrencias o
      WHERE o.id = ANY (v_ids) AND o.status IN ('registrada', 'em_andamento')
        AND NOT EXISTS (SELECT 1 FROM public.incidente_ocorrencias io WHERE io.ocorrencia_id = o.id)) <> cardinality(v_ids)
     OR (SELECT array_agg(DISTINCT so.sugestao_id) FROM public.sugestao_agrupamento_ocorrencias so
         WHERE so.pendente AND so.ocorrencia_id = ANY (v_ids)) IS DISTINCT FROM v_tocadas THEN
    RAISE EXCEPTION 'As sugestões mudaram. Tente de novo.' USING ERRCODE = 'unique_violation';
  END IF;

  IF v_sugestao IS NULL THEN
    v_final := v_ids;
    v_novos := v_ids;
  ELSE
    SELECT array_agg(i) INTO v_novos FROM unnest(v_ids) i
    WHERE NOT EXISTS (SELECT 1 FROM public.sugestao_agrupamento_ocorrencias so
                      WHERE so.sugestao_id = v_sugestao AND so.ocorrencia_id = i);
    IF v_novos IS NULL THEN
      RETURN QUERY SELECT v_sugestao, false;
      RETURN;
    END IF;
    SELECT array_agg(i ORDER BY i) INTO v_final FROM (
      SELECT unnest(v_ids) AS i UNION
      SELECT o.id FROM public.sugestao_agrupamento_ocorrencias so JOIN public.ocorrencias o ON o.id = so.ocorrencia_id
      WHERE so.sugestao_id = v_sugestao AND so.pendente AND o.status IN ('registrada', 'em_andamento')
        AND NOT EXISTS (SELECT 1 FROM public.incidente_ocorrencias io WHERE io.ocorrencia_id = o.id)
    ) elegiveis;
  END IF;
  IF EXISTS (SELECT 1 FROM public.sugestoes_agrupamento s
    WHERE s.condominio_id = p_condominio_id AND s.estado = 'rejeitada'
      AND COALESCE(s.ids_rejeitados, ARRAY(SELECT so.ocorrencia_id FROM public.sugestao_agrupamento_ocorrencias so
                   WHERE so.sugestao_id = s.id ORDER BY so.ocorrencia_id)) = v_final) THEN
    RETURN QUERY SELECT NULL::int, false;
    RETURN;
  END IF;
  IF v_sugestao IS NULL THEN
    INSERT INTO public.sugestoes_agrupamento (condominio_id, titulo, motivo) VALUES (p_condominio_id, v_titulo, v_motivo)
    RETURNING id INTO v_sugestao;
  ELSE
    UPDATE public.sugestoes_agrupamento s SET titulo = v_titulo, motivo = v_motivo WHERE s.id = v_sugestao;
  END IF;
  INSERT INTO public.sugestao_agrupamento_ocorrencias (sugestao_id, ocorrencia_id, condominio_id)
  SELECT v_sugestao, i, p_condominio_id FROM unnest(v_novos) i;
  RETURN QUERY SELECT v_sugestao, true;
END;
$$;
