-- ORB-149: leitura e confirmação usam os mesmos relatos abertos, fora de incidente.
-- O motivo descreve o conjunto exibido inclusive para sugestões já gravadas: o texto
-- do modelo pode ter sido escrito só para os dois candidatos que fizeram o grupo crescer.
-- Uma revisão aberta antes da migração usava outra apresentação. A nova versão
-- invalida essa base, mas o reenvio já confirmado continua usando base_decidida.
CREATE OR REPLACE FUNCTION public.base_da_sugestao(p_sugestao_id int) RETURNS text
LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT md5('abertos-v1:' || COALESCE(jsonb_agg(jsonb_build_array(o.id, o.status, io.incidente_id,
    public.base_do_relato(o.id)) ORDER BY o.id), '[]'::jsonb)::text)
  FROM public.sugestao_agrupamento_ocorrencias so
  JOIN public.ocorrencias o ON o.id = so.ocorrencia_id
  LEFT JOIN public.incidente_ocorrencias io ON io.ocorrencia_id = o.id
  WHERE so.sugestao_id = p_sugestao_id
$$;

CREATE FUNCTION public.revisao_do_agrupamento(p_sugestao_id int)
RETURNS TABLE (ids int[], motivo text)
LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT array_agg(o.id ORDER BY o.id),
    CASE WHEN min(lugar.area) <> '' AND count(DISTINCT lower(lugar.area)) = 1 THEN
      format('Os %s relatos indicam %s como local.', count(*), min(lugar.area))
    ELSE format('Os %s relatos estão em análise por um possível incidente: %s. Confira os locais e as descrições.', count(*), s.titulo)
    END
  FROM public.sugestoes_agrupamento s
  JOIN public.sugestao_agrupamento_ocorrencias so ON so.sugestao_id = s.id AND so.pendente
  JOIN public.ocorrencias o ON o.id = so.ocorrencia_id AND o.condominio_id = s.condominio_id
  CROSS JOIN LATERAL (SELECT trim(split_part(o.local, ',', 1)) AS area) lugar
  WHERE s.id = p_sugestao_id AND s.estado = 'pendente' AND o.status IN ('registrada', 'em_andamento')
    AND NOT EXISTS (SELECT 1 FROM public.incidente_ocorrencias io WHERE io.ocorrencia_id = o.id)
  GROUP BY s.id, s.titulo HAVING count(*) >= 2
$$;
REVOKE ALL ON FUNCTION public.revisao_do_agrupamento(int) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.revisao_do_agrupamento(int) TO authenticated;

CREATE OR REPLACE FUNCTION public.sugestoes_pendentes(p_condominio_id int)
RETURNS TABLE (id int, titulo text, motivo text, base text, criado_em timestamptz, relatos jsonb)
LANGUAGE plpgsql STABLE SET search_path = '' AS $$
BEGIN
  IF NOT public.sindico_ativo_do_condominio(p_condominio_id) THEN
    RAISE EXCEPTION 'Só o síndico do condomínio acessa o agrupamento de relatos.' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  SELECT s.id, s.titulo, r.motivo, public.base_da_sugestao(s.id), s.criado_em, public.relatos_agrupados(r.ids)
  FROM public.sugestoes_agrupamento s CROSS JOIN LATERAL public.revisao_do_agrupamento(s.id) r
  WHERE s.condominio_id = p_condominio_id AND s.estado = 'pendente'
  ORDER BY s.criado_em DESC, s.id DESC LIMIT 20;
END;
$$;

CREATE OR REPLACE FUNCTION public.confirmar_sugestao_agrupamento(p_condominio_id int, p_sugestao_id int, p_base text)
RETURNS TABLE (alterado boolean, incidente jsonb)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_sugestao public.sugestoes_agrupamento;
  v_ids int[];
  v_motivo text;
  v_incidente int;
  v_alterado boolean := false;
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
  IF v_sugestao.estado = 'confirmada' AND v_sugestao.base_decidida = p_base THEN
    SELECT i.id INTO v_incidente FROM public.incidentes i WHERE i.sugestao_id = v_sugestao.id;
  ELSIF v_sugestao.estado <> 'pendente' THEN
    RAISE EXCEPTION 'A sugestão mudou. Atualize e revise de novo.' USING ERRCODE = 'unique_violation';
  ELSE
    PERFORM o.id FROM public.ocorrencias o JOIN public.sugestao_agrupamento_ocorrencias so ON so.ocorrencia_id = o.id
    WHERE so.sugestao_id = v_sugestao.id ORDER BY o.id FOR UPDATE OF o;
    SELECT r.ids, r.motivo INTO v_ids, v_motivo FROM public.revisao_do_agrupamento(v_sugestao.id) r;
    IF NOT FOUND OR public.base_da_sugestao(v_sugestao.id) <> p_base THEN
      RAISE EXCEPTION 'A sugestão mudou. Atualize e revise de novo.' USING ERRCODE = 'unique_violation';
    END IF;
    INSERT INTO public.incidentes (condominio_id, sugestao_id, titulo, motivo, confirmado_por)
    VALUES (p_condominio_id, v_sugestao.id, v_sugestao.titulo, v_motivo, auth.uid()) RETURNING id INTO v_incidente;
    INSERT INTO public.incidente_ocorrencias (incidente_id, ocorrencia_id, condominio_id)
    SELECT v_incidente, i, p_condominio_id FROM unnest(v_ids) AS i;
    UPDATE public.sugestoes_agrupamento s SET estado = 'confirmada', base_decidida = p_base, decidida_por = auth.uid(), decidida_em = now()
    WHERE s.id = v_sugestao.id;
    UPDATE public.sugestao_agrupamento_ocorrencias so SET pendente = false WHERE so.sugestao_id = v_sugestao.id;
    v_alterado := true;
  END IF;
  RETURN QUERY SELECT v_alterado, jsonb_build_object('id', i.id, 'titulo', i.titulo, 'motivo', i.motivo, 'criado_em', i.criado_em,
    'relatos', public.relatos_agrupados(ARRAY(SELECT io.ocorrencia_id FROM public.incidente_ocorrencias io WHERE io.incidente_id = i.id)))
  FROM public.incidentes i WHERE i.id = v_incidente;
END;
$$;
