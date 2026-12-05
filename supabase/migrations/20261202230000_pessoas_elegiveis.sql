-- ORB-60: pessoas elegíveis a responsável de um condomínio (consulta do síndico, para o ORB-57).
-- Elegível é quem tem pelo menos uma área ATIVA no vínculo daquele condomínio (vinculos_areas), em qualquer papel,
-- mesmo com a conta bloqueada, e tem perfil (o nome vem de lá). Área inativa sai de uso (ORB-54): não aparece na lista
-- de áreas, e quem só tem áreas inativas não é elegível. A área não muda o papel de acesso.
-- SECURITY DEFINER porque lê os vínculos, os perfis e as áreas de outras pessoas, que a RLS não libera para ninguém.
-- Confere por dentro: quem chama é síndico do condomínio (auth.uid() e vinculos) e está com a conta ativa (public.conta_ativa()).
-- Devolve só id, nome, papel e áreas; nunca telefone nem e-mail. Condomínio que não existe recusa como quem não é síndico.
-- Ordem por nome. STABLE: a API consulta por GET, e a paginação (limit e offset) e o total vêm do PostgREST sobre esta ordem.
-- p_busca: parte do nome, sem diferenciar maiúsculas; em branco ou nula é o mesmo que sem busca.
-- Erro: 42501 = não é síndico do condomínio ou conta não ativa (403 na API).
CREATE FUNCTION pessoas_elegiveis(p_condominio_id INT, p_busca TEXT DEFAULT NULL)
RETURNS TABLE (usuario_id UUID, nome_completo TEXT, papel TEXT, areas JSONB)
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
         jsonb_agg(jsonb_build_object('id', a.id, 'nome', a.nome) ORDER BY a.nome, a.id)
  FROM public.vinculos v
  JOIN public.perfis p ON p.id = v.usuario_id
  JOIN public.vinculos_areas va ON va.usuario_id = v.usuario_id AND va.condominio_id = v.condominio_id
  JOIN public.areas_atendimento a ON a.id = va.area_id AND a.ativo
  WHERE v.condominio_id = p_condominio_id
    AND (v_busca IS NULL OR v_busca = '' OR position(v_busca IN lower(p.nome_completo)) > 0)
  GROUP BY v.usuario_id, p.nome_completo, v.papel
  ORDER BY p.nome_completo, v.usuario_id;
END;
$$;

REVOKE EXECUTE ON FUNCTION pessoas_elegiveis(INT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION pessoas_elegiveis(INT, TEXT) TO authenticated;
