-- ORB-57: associar, substituir e desassociar o responsável de uma área (designacoes_responsavel).
-- Só o síndico do condomínio, com a conta ativa. A API não grava na tabela: chama estas funções com o token da pessoa.
-- Concorrência: o pedido traz a designação que o cliente viu (nula, se a área estava sem responsável). A linha aberta
-- é travada com FOR UPDATE e conferida com ela; se mudou, a função recusa com 23505. O índice único parcial
-- (um aberto por condomínio e área) recusa com o mesmo 23505 quando dois pedidos abrem a área ao mesmo tempo.
-- Pedir o que já é verdade não muda nada: a resposta traz alterado = false.
-- Erros: 42501 = não é síndico do condomínio ou conta não ativa; P0002 = área ou designação que não existe;
-- 23514 = área inativa (não aceita responsável novo); 22023 = pessoa que não é elegível para a área;
-- 23505 = o responsável da área mudou desde o que o cliente viu.

-- Os dados de uma designação para a resposta: nome, papel no condomínio e quem designou. Função interna, nunca telefone.
CREATE FUNCTION detalhe_designacao(p_id INT)
RETURNS TABLE (
  designacao_id INT, usuario_id UUID, nome_completo TEXT, papel TEXT,
  desde TIMESTAMPTZ, designado_por UUID, designado_por_nome TEXT)
LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT d.id, d.usuario_id, p.nome_completo::text, v.papel::text, d.inicio_em, d.designado_por, a.nome_completo::text
  FROM public.designacoes_responsavel d
  LEFT JOIN public.perfis p ON p.id = d.usuario_id
  LEFT JOIN public.vinculos v ON v.usuario_id = d.usuario_id AND v.condominio_id = d.condominio_id
  LEFT JOIN public.perfis a ON a.id = d.designado_por
  WHERE d.id = p_id
$$;
REVOKE EXECUTE ON FUNCTION detalhe_designacao(INT) FROM PUBLIC, anon, authenticated;

CREATE FUNCTION definir_responsavel(
  p_condominio_id INT, p_area_id INT, p_usuario_id UUID, p_designacao_atual_id INT)
RETURNS TABLE (
  designacao_id INT, usuario_id UUID, nome_completo TEXT, papel TEXT,
  desde TIMESTAMPTZ, designado_por UUID, designado_por_nome TEXT, alterado BOOLEAN)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_autor UUID := auth.uid();
  v_ativa BOOLEAN;
  v_aberta public.designacoes_responsavel%ROWTYPE;
  v_id INT;
  v_alterado BOOLEAN;
  v_linhas INT;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.vinculos v
    WHERE v.usuario_id = v_autor AND v.condominio_id = p_condominio_id AND v.papel = 'sindico') THEN
    RAISE EXCEPTION 'Só o síndico do condomínio define o responsável.' USING ERRCODE = '42501';
  END IF;

  IF NOT public.conta_ativa() THEN
    RAISE EXCEPTION 'Só o síndico do condomínio define o responsável.' USING ERRCODE = '42501';
  END IF;

  SELECT a.ativo INTO v_ativa FROM public.areas_atendimento a WHERE a.id = p_area_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'A área não existe.' USING ERRCODE = 'P0002';
  END IF;
  IF NOT v_ativa THEN
    RAISE EXCEPTION 'A área está inativa e não aceita responsável.' USING ERRCODE = 'check_violation';
  END IF;

  -- a mesma regra de pessoas_elegiveis; pessoa de outro condomínio, sem perfil ou que não existe cai aqui, sem distinção
  IF NOT public.pessoa_elegivel_na_area(p_condominio_id, p_usuario_id, p_area_id) THEN
    RAISE EXCEPTION 'Escolha uma pessoa elegível para esta área neste condomínio.' USING ERRCODE = 'invalid_parameter_value';
  END IF;

  SELECT * INTO v_aberta FROM public.designacoes_responsavel d
  WHERE d.condominio_id = p_condominio_id AND d.area_id = p_area_id AND d.fim_em IS NULL
  FOR UPDATE;
  IF NOT FOUND THEN
    -- se outra sessão fechou a linha e abriu outra enquanto esta esperava, a nova só aparece numa leitura nova
    SELECT * INTO v_aberta FROM public.designacoes_responsavel d
    WHERE d.condominio_id = p_condominio_id AND d.area_id = p_area_id AND d.fim_em IS NULL;
  END IF;

  IF v_aberta.id IS NOT NULL AND v_aberta.usuario_id = p_usuario_id THEN
    v_id := v_aberta.id;
    v_alterado := FALSE;
  ELSIF v_aberta.id IS DISTINCT FROM p_designacao_atual_id THEN
    RAISE EXCEPTION 'O responsável desta área mudou. Atualize e tente de novo.' USING ERRCODE = 'unique_violation';
  ELSE
    IF v_aberta.id IS NOT NULL THEN
      UPDATE public.designacoes_responsavel d
      SET fim_em = now(), fim_motivo = 'substituida', encerrado_por = v_autor
      WHERE d.id = v_aberta.id AND d.fim_em IS NULL;
      GET DIAGNOSTICS v_linhas = ROW_COUNT;
      IF v_linhas = 0 THEN
        RAISE EXCEPTION 'O responsável desta área mudou. Atualize e tente de novo.' USING ERRCODE = 'unique_violation';
      END IF;
    END IF;
    INSERT INTO public.designacoes_responsavel (condominio_id, area_id, usuario_id, designado_por)
    VALUES (p_condominio_id, p_area_id, p_usuario_id, v_autor)
    RETURNING id INTO v_id;
    v_alterado := TRUE;
  END IF;

  RETURN QUERY SELECT t.*, v_alterado FROM public.detalhe_designacao(v_id) t;
END;
$$;

CREATE FUNCTION desassociar_responsavel(p_condominio_id INT, p_area_id INT, p_designacao_id INT)
RETURNS TABLE (alterado BOOLEAN)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_autor UUID := auth.uid();
  v_aberta public.designacoes_responsavel%ROWTYPE;
  v_referida public.designacoes_responsavel%ROWTYPE;
  v_linhas INT;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.vinculos v
    WHERE v.usuario_id = v_autor AND v.condominio_id = p_condominio_id AND v.papel = 'sindico') THEN
    RAISE EXCEPTION 'Só o síndico do condomínio desassocia o responsável.' USING ERRCODE = '42501';
  END IF;

  IF NOT public.conta_ativa() THEN
    RAISE EXCEPTION 'Só o síndico do condomínio desassocia o responsável.' USING ERRCODE = '42501';
  END IF;

  -- área inativa não recebe responsável novo, mas o síndico ainda pode encerrar o que existe
  IF NOT EXISTS (SELECT 1 FROM public.areas_atendimento a WHERE a.id = p_area_id) THEN
    RAISE EXCEPTION 'A área não existe.' USING ERRCODE = 'P0002';
  END IF;

  SELECT * INTO v_aberta FROM public.designacoes_responsavel d
  WHERE d.condominio_id = p_condominio_id AND d.area_id = p_area_id AND d.fim_em IS NULL
  FOR UPDATE;
  IF NOT FOUND THEN
    SELECT * INTO v_aberta FROM public.designacoes_responsavel d
    WHERE d.condominio_id = p_condominio_id AND d.area_id = p_area_id AND d.fim_em IS NULL;
  END IF;

  IF v_aberta.id IS NOT NULL AND v_aberta.id = p_designacao_id THEN
    UPDATE public.designacoes_responsavel d
    SET fim_em = now(), fim_motivo = 'desassociada', encerrado_por = v_autor
    WHERE d.id = v_aberta.id AND d.fim_em IS NULL;
    GET DIAGNOSTICS v_linhas = ROW_COUNT;
    IF v_linhas = 0 THEN
      RAISE EXCEPTION 'O responsável desta área mudou. Atualize e tente de novo.' USING ERRCODE = 'unique_violation';
    END IF;
    RETURN QUERY SELECT TRUE;
    RETURN;
  END IF;

  -- a designação que o cliente viu não é a aberta: ou já foi desassociada (repetição) ou o responsável mudou
  SELECT * INTO v_referida FROM public.designacoes_responsavel d
  WHERE d.id = p_designacao_id AND d.condominio_id = p_condominio_id AND d.area_id = p_area_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'A designação não existe nesta área deste condomínio.' USING ERRCODE = 'P0002';
  END IF;
  IF v_referida.fim_motivo = 'desassociada' THEN
    RETURN QUERY SELECT FALSE;
    RETURN;
  END IF;
  RAISE EXCEPTION 'O responsável desta área mudou. Atualize e tente de novo.' USING ERRCODE = 'unique_violation';
END;
$$;

REVOKE EXECUTE ON FUNCTION definir_responsavel(INT, INT, UUID, INT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION definir_responsavel(INT, INT, UUID, INT) TO authenticated;
REVOKE EXECUTE ON FUNCTION desassociar_responsavel(INT, INT, INT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION desassociar_responsavel(INT, INT, INT) TO authenticated;
