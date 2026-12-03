-- ORB-57: a listagem de responsáveis mostra a designação aberta como está no banco.
-- Antes, ela escondia quem deixou de ser elegível (por exemplo, sem perfil), mas a designação seguia aberta: a tela
-- mostrava a área sem responsável, e trocar com designacao_atual_id nulo dava 23505, sem saída para o síndico.
-- Perder a área já é tratado pelo fechamento (perdeu_area), então não há outra designação aberta sem elegibilidade
-- a esconder. Sem perfil, o responsável vem sem nome (nome_completo nulo) e a tela decide como mostrá-lo (ORB-58).
-- Área inativa continua fora da listagem.

CREATE OR REPLACE FUNCTION listar_responsaveis(p_condominio_id INT)
RETURNS TABLE (
  area_id INT, area_nome TEXT, area_slug TEXT,
  designacao_id INT, usuario_id UUID, nome_completo TEXT, papel TEXT,
  desde TIMESTAMPTZ, designado_por UUID, designado_por_nome TEXT)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.vinculos v
    WHERE v.usuario_id = auth.uid()
      AND v.condominio_id = p_condominio_id
      AND v.papel = 'sindico') THEN
    RAISE EXCEPTION 'Só o síndico do condomínio consulta os responsáveis.' USING ERRCODE = '42501';
  END IF;

  IF NOT public.conta_ativa() THEN
    RAISE EXCEPTION 'Só o síndico do condomínio consulta os responsáveis.' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT a.id, a.nome::text, a.slug::text,
         t.designacao_id, t.usuario_id, t.nome_completo, t.papel, t.desde, t.designado_por, t.designado_por_nome
  FROM public.areas_atendimento a
  LEFT JOIN public.designacoes_responsavel d
    ON d.condominio_id = p_condominio_id AND d.area_id = a.id AND d.fim_em IS NULL
  LEFT JOIN LATERAL public.detalhe_designacao(d.id) t ON TRUE
  WHERE a.ativo
  ORDER BY a.nome, a.id;
END;
$$;
