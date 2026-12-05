-- ORB-57: quem perde a área do vínculo deixa de ser responsável, e a listagem dos responsáveis do condomínio.
--
-- 1. Fechamento. Quando uma linha de vinculos_areas some (DELETE, inclusive pelo CASCADE de quem apaga o vínculo)
-- ou troca a pessoa, o condomínio ou a área (UPDATE), a designação aberta daquela combinação fecha com perdeu_area.
-- Se a pessoa recuperar a área, a designação NÃO volta: voltar sozinha seria uma designação sem autor, e o ORB-19
-- exige autor e data em cada mudança. O síndico designa de novo, se quiser. O histórico fica (ORB-54).
-- encerrado_por leva auth.uid() quando há uma sessão; a equipe que mexe direto no banco deixa nulo.
-- Inativar a área NÃO fecha nada: o ORB-54 só impede associações novas e preserva o histórico.

CREATE FUNCTION fechar_designacao_da_area_perdida() RETURNS TRIGGER AS $$
BEGIN
  UPDATE designacoes_responsavel d
  SET fim_em = now(), fim_motivo = 'perdeu_area', encerrado_por = auth.uid()
  WHERE d.usuario_id = OLD.usuario_id
    AND d.condominio_id = OLD.condominio_id
    AND d.area_id = OLD.area_id
    AND d.fim_em IS NULL;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_vinculos_areas_apagada_fecha_designacao
  AFTER DELETE ON vinculos_areas
  FOR EACH ROW EXECUTE FUNCTION fechar_designacao_da_area_perdida();

CREATE TRIGGER trg_vinculos_areas_trocada_fecha_designacao
  AFTER UPDATE OF usuario_id, condominio_id, area_id ON vinculos_areas
  FOR EACH ROW
  WHEN ((OLD.usuario_id, OLD.condominio_id, OLD.area_id) IS DISTINCT FROM (NEW.usuario_id, NEW.condominio_id, NEW.area_id))
  EXECUTE FUNCTION fechar_designacao_da_area_perdida();

-- 2. Listagem. Uma linha por área ATIVA do catálogo, na ordem do nome (como GET /areas), com o responsável vigente
-- ou os campos dele nulos. Vigente = designação aberta de quem ainda é elegível para a área (a verificação extra
-- cobre o que o fechamento não alcança, como um perfil apagado). Área inativa fica de fora: a designação aberta
-- continua no banco e volta à listagem se a área for reativada. O histórico não sai por aqui.
-- Confere por dentro: quem chama é síndico do condomínio (auth.uid() e vinculos) e está com a conta ativa.
-- Devolve só nome, papel e autor; nunca telefone nem e-mail.
-- Erro: 42501 = não é síndico do condomínio ou conta não ativa (403 na API).
CREATE FUNCTION listar_responsaveis(p_condominio_id INT)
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
   AND public.pessoa_elegivel_na_area(p_condominio_id, d.usuario_id, a.id)
  LEFT JOIN LATERAL public.detalhe_designacao(d.id) t ON TRUE
  WHERE a.ativo
  ORDER BY a.nome, a.id;
END;
$$;

REVOKE EXECUTE ON FUNCTION listar_responsaveis(INT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION listar_responsaveis(INT) TO authenticated;
