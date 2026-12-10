-- ORB-144: andamento das ocorrências que a pessoa registrou (última atualização e conclusão).
-- Complementa uma consulta já autorizada (decisão 0001): para quem não passa, nenhuma linha e nenhum erro.
CREATE FUNCTION andamento_das_ocorrencias(p_ids INT[])
RETURNS TABLE (id INT, ultima_atualizacao TIMESTAMPTZ, conclusao JSONB)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT o.id,
         COALESCE(ev.ultima, o.criado_em),
         ev.conclusao
  FROM public.ocorrencias o
  JOIN public.vinculos v
    ON v.condominio_id = o.condominio_id
   AND v.usuario_id = auth.uid()
   AND v.papel IN ('morador', 'sindico')
  CROSS JOIN LATERAL (
    SELECT max(e.criado_em) AS ultima,
           (array_agg(jsonb_build_object('nota', e.nota, 'criado_em', e.criado_em))
              FILTER (WHERE e.tipo = 'conclusao'))[1] AS conclusao
    FROM public.eventos_ocorrencia e
    WHERE e.ocorrencia_id = o.id
      AND e.tipo IN ('encaminhamento', 'conclusao')
  ) ev
  WHERE o.id = ANY (p_ids)
    AND o.criado_por = auth.uid()
    AND public.conta_ativa()
$$;
REVOKE EXECUTE ON FUNCTION andamento_das_ocorrencias(INT[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION andamento_das_ocorrencias(INT[]) TO authenticated;
