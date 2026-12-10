-- ORB-144: andamento e lista das ocorrências que a pessoa registrou (última atualização e conclusão).
-- Auxiliar interna (sem EXECUTE para fora): último evento visível ao morador e conclusão.
-- Contam só encaminhamento e conclusao: eventos internos de triagem (ex.: prioridade, ORB-135) ficam de fora.
CREATE FUNCTION eventos_visiveis_ao_morador(p_ocorrencia_id INT)
RETURNS TABLE (ultima TIMESTAMPTZ, conclusao JSONB)
LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT max(e.criado_em) AS ultima,
         (array_agg(jsonb_build_object('nota', e.nota, 'criado_em', e.criado_em))
            FILTER (WHERE e.tipo = 'conclusao'))[1] AS conclusao
  FROM public.eventos_ocorrencia e
  WHERE e.ocorrencia_id = p_ocorrencia_id
    AND e.tipo IN ('encaminhamento', 'conclusao')
$$;
REVOKE EXECUTE ON FUNCTION eventos_visiveis_ao_morador(INT) FROM PUBLIC, anon, authenticated;

-- Complementa o detalhe já autorizado (decisão 0001): para quem não passa, nenhuma linha e nenhum erro.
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
  CROSS JOIN LATERAL public.eventos_visiveis_ao_morador(o.id) ev
  WHERE o.id = ANY (p_ids)
    AND o.criado_por = auth.uid()
    AND public.conta_ativa()
$$;
REVOKE EXECUTE ON FUNCTION andamento_das_ocorrencias(INT[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION andamento_das_ocorrencias(INT[]) TO authenticated;

-- Lista dos relatos próprios do morador num condomínio, para paginação e ordenação via PostgREST
-- (order=ultima_atualizacao.desc,id.desc). Para quem não passa, nenhuma linha e nenhum erro (decisão 0001).
CREATE FUNCTION minhas_ocorrencias(p_condominio_id INT)
RETURNS TABLE (
  id INT, numero TEXT, local TEXT, resumo TEXT, status TEXT,
  criado_em TIMESTAMPTZ, ultima_atualizacao TIMESTAMPTZ
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT o.id,
         public.formatar_numero(o.id),
         o.local::text,
         LEFT(o.descricao, 120),
         o.status::text,
         o.criado_em,
         COALESCE(ev.ultima, o.criado_em)
  FROM public.ocorrencias o
  JOIN public.vinculos v
    ON v.condominio_id = o.condominio_id
   AND v.usuario_id = auth.uid()
   AND v.papel IN ('morador', 'sindico')
  CROSS JOIN LATERAL public.eventos_visiveis_ao_morador(o.id) ev
  WHERE o.condominio_id = p_condominio_id
    AND o.criado_por = auth.uid()
    AND public.conta_ativa()
$$;
REVOKE EXECUTE ON FUNCTION minhas_ocorrencias(INT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION minhas_ocorrencias(INT) TO authenticated;
