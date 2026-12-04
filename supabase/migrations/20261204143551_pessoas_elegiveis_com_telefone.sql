-- ORB-65: pessoas_elegiveis passa a devolver o telefone do perfil (decisão do PO de 04/12), nulo quando não houver.
-- O telefone só vem aqui, na consulta que só o síndico do condomínio executa; a lista de responsáveis continua sem telefone.
-- E-mail nunca vem. O resto da regra não muda (ver 20261202230000_pessoas_elegiveis.sql).
-- O tipo de retorno muda, então a função é recriada (DROP e CREATE); nenhuma outra função depende dela.
DROP FUNCTION pessoas_elegiveis(INT, TEXT);

CREATE FUNCTION pessoas_elegiveis(p_condominio_id INT, p_busca TEXT DEFAULT NULL)
RETURNS TABLE (usuario_id UUID, nome_completo TEXT, papel TEXT, areas JSONB, telefone TEXT)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_busca TEXT := lower(btrim(p_busca));
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.vinculos v
    WHERE v.usuario_id = auth.uid()
      AND v.condominio_id = p_condominio_id
      AND v.papel = 'sindico') THEN
    RAISE EXCEPTION 'Só o síndico do condomínio consulta as pessoas elegíveis.' USING ERRCODE = '42501';
  END IF;

  IF NOT public.conta_ativa() THEN
    RAISE EXCEPTION 'Só o síndico do condomínio consulta as pessoas elegíveis.' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT v.usuario_id, p.nome_completo::text, v.papel::text,
         jsonb_agg(jsonb_build_object('id', a.id, 'nome', a.nome) ORDER BY a.nome, a.id),
         p.telefone::text
  FROM public.vinculos v
  JOIN public.perfis p ON p.id = v.usuario_id
  JOIN public.vinculos_areas va ON va.usuario_id = v.usuario_id AND va.condominio_id = v.condominio_id
  JOIN public.areas_atendimento a ON a.id = va.area_id AND a.ativo
  WHERE v.condominio_id = p_condominio_id
    AND (v_busca IS NULL OR v_busca = '' OR position(v_busca IN lower(p.nome_completo)) > 0)
  GROUP BY v.usuario_id, p.nome_completo, p.telefone, v.papel
  ORDER BY p.nome_completo, v.usuario_id;
END;
$$;

REVOKE EXECUTE ON FUNCTION pessoas_elegiveis(INT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION pessoas_elegiveis(INT, TEXT) TO authenticated;
