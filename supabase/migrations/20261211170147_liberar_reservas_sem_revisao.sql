-- ORB-149: só uma sugestão com revisão disponível reserva relatos para análise e registro.
CREATE OR REPLACE FUNCTION public.candidatos_agrupamento(p_condominio_id int)
RETURNS TABLE (numero text, local text, descricao text, categoria text, criado_em timestamptz, em_sugestao_pendente boolean)
LANGUAGE plpgsql STABLE SET search_path = '' AS $$
BEGIN
  IF NOT public.sindico_ativo_do_condominio(p_condominio_id) THEN
    RAISE EXCEPTION 'Só o síndico do condomínio acessa o agrupamento de relatos.' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  SELECT public.formatar_numero(c.id), c.local::text, c.descricao::text, cat.nome::text, c.criado_em,
         EXISTS (SELECT 1 FROM public.sugestao_agrupamento_ocorrencias so
                 CROSS JOIN LATERAL public.revisao_do_agrupamento(so.sugestao_id) r
                 WHERE so.ocorrencia_id = c.id AND so.pendente)
  FROM (
    SELECT o.id, o.local, o.descricao, o.criado_em, COALESCE(o.categoria, o.sugestao_categoria) AS slug
    FROM public.ocorrencias o
    WHERE o.condominio_id = p_condominio_id AND o.status IN ('registrada', 'em_andamento')
      AND o.criado_em > now() - interval '48 hours'
      AND NOT EXISTS (SELECT 1 FROM public.incidente_ocorrencias io WHERE io.ocorrencia_id = o.id)
    ORDER BY o.criado_em DESC, o.id DESC LIMIT 10) c
  LEFT JOIN public.categorias cat ON cat.slug = c.slug
  ORDER BY c.criado_em, c.id;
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
  v_validas int[];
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
  SELECT array_agg(DISTINCT so.sugestao_id ORDER BY so.sugestao_id) INTO v_tocadas FROM public.sugestao_agrupamento_ocorrencias so
  WHERE so.pendente AND so.ocorrencia_id = ANY (v_ids);

  -- Trava inclusive as reservas que parecem obsoletas antes de decidir se podem ser liberadas.
  PERFORM 1 FROM public.sugestoes_agrupamento s WHERE s.id = ANY (v_tocadas) ORDER BY s.id FOR UPDATE;
  PERFORM 1 FROM public.ocorrencias o WHERE o.id = ANY (v_ids) OR o.id IN
    (SELECT so.ocorrencia_id FROM public.sugestao_agrupamento_ocorrencias so WHERE so.sugestao_id = ANY (v_tocadas))
  ORDER BY o.id FOR UPDATE;
  IF (SELECT count(*) FROM public.ocorrencias o
      WHERE o.id = ANY (v_ids) AND o.status IN ('registrada', 'em_andamento')
        AND NOT EXISTS (SELECT 1 FROM public.incidente_ocorrencias io WHERE io.ocorrencia_id = o.id)) <> cardinality(v_ids)
     OR (SELECT array_agg(DISTINCT so.sugestao_id ORDER BY so.sugestao_id) FROM public.sugestao_agrupamento_ocorrencias so
         WHERE so.pendente AND so.ocorrencia_id = ANY (v_ids)) IS DISTINCT FROM v_tocadas THEN
    RAISE EXCEPTION 'As sugestões mudaram. Tente de novo.' USING ERRCODE = 'unique_violation';
  END IF;

  SELECT array_agg(t.id) INTO v_validas FROM unnest(v_tocadas) t(id)
  CROSS JOIN LATERAL public.revisao_do_agrupamento(t.id) r;
  IF cardinality(v_validas) > 1 THEN
    RETURN QUERY SELECT NULL::int, false;
    RETURN;
  END IF;
  v_sugestao := v_validas[1];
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
    SELECT array_agg(i ORDER BY i) INTO v_final FROM public.revisao_do_agrupamento(v_sugestao) r
    CROSS JOIN LATERAL unnest(r.ids || v_novos) i;
  END IF;
  IF EXISTS (SELECT 1 FROM public.sugestoes_agrupamento s
    WHERE s.condominio_id = p_condominio_id AND s.estado = 'rejeitada'
      AND COALESCE(s.ids_rejeitados, ARRAY(SELECT so.ocorrencia_id FROM public.sugestao_agrupamento_ocorrencias so
                   WHERE so.sugestao_id = s.id ORDER BY so.ocorrencia_id)) = v_final) THEN
    RETURN QUERY SELECT NULL::int, false;
    RETURN;
  END IF;

  -- Só libera reservas antigas se a proposta for gravada, na mesma transação e sem apagar o histórico.
  UPDATE public.sugestao_agrupamento_ocorrencias so SET pendente = false
  WHERE so.sugestao_id = ANY (v_tocadas) AND so.sugestao_id IS DISTINCT FROM v_sugestao AND so.pendente;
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
