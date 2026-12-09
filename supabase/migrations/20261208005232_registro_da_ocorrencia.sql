-- ORB-120: quem registrou a ocorrência, para o detalhe do síndico.
-- SECURITY DEFINER porque lê o nome de outra pessoa; nunca o telefone. Para quem não é síndico do condomínio,
-- ou com a conta bloqueada, não devolve linha. Sem criado_por, registrado_por é nulo; sem perfil, o nome é nulo.
CREATE FUNCTION registro_da_ocorrencia(p_id INT)
RETURNS TABLE (registrado_por JSONB)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT CASE WHEN o.criado_por IS NOT NULL
              THEN jsonb_build_object('usuario_id', o.criado_por, 'nome_completo', p.nome_completo) END
  FROM public.ocorrencias o
  JOIN public.vinculos v
    ON v.condominio_id = o.condominio_id AND v.usuario_id = auth.uid() AND v.papel = 'sindico'
  LEFT JOIN public.perfis p ON p.id = o.criado_por
  WHERE o.id = p_id AND public.conta_ativa()
$$;
REVOKE EXECUTE ON FUNCTION registro_da_ocorrencia(INT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION registro_da_ocorrencia(INT) TO authenticated;
