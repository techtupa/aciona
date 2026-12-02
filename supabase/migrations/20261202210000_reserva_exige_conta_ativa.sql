-- ORB-60: a reserva do lote de sugestões pendentes (ORB-98) recusa conta banida (banned_until) com token ainda válido.
-- É SECURITY DEFINER e lê vinculos sem passar pela RLS, então não herda a política "vinculos: conta ativa".
-- Mesmo erro de quem não é síndico (42501), que a API responde como 403 sem_acesso.
-- O prestador não chega aqui: a função já exige o papel sindico, e cada pessoa tem um papel por condomínio.
-- Corpo igual ao de 20261202135455_reserva_sugestoes_pendentes.sql, mais a checagem logo depois da do vínculo.

CREATE OR REPLACE FUNCTION reservar_sugestoes_pendentes(p_condominio_id INT, p_limite INT DEFAULT 5)
RETURNS TABLE (numero TEXT)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.vinculos v
    WHERE v.usuario_id = auth.uid()
      AND v.condominio_id = p_condominio_id
      AND v.papel = 'sindico') THEN
    RAISE EXCEPTION 'Só o síndico do condomínio recupera as sugestões pendentes.' USING ERRCODE = '42501';
  END IF;

  IF NOT public.conta_ativa() THEN
    RAISE EXCEPTION 'Só o síndico do condomínio recupera as sugestões pendentes.' USING ERRCODE = '42501';
  END IF;
  IF p_limite IS NULL OR p_limite NOT BETWEEN 1 AND 5 THEN
    RAISE EXCEPTION 'O lote vai de 1 a 5 ocorrências.' USING ERRCODE = '22023';
  END IF;

  RETURN QUERY
  WITH lote AS (
    SELECT o.id FROM public.ocorrencias o
    WHERE o.condominio_id = p_condominio_id
      AND o.classificacao = 'a_classificar'
      AND o.sugestao_tentada_em IS NULL
      AND o.criado_em < now() - interval '2 minutes'
    ORDER BY o.criado_em, o.id
    LIMIT p_limite
    FOR UPDATE SKIP LOCKED
  ), reservadas AS (
    UPDATE public.ocorrencias o SET sugestao_tentada_em = now()
    FROM lote
    WHERE o.id = lote.id
    RETURNING o.id, o.criado_em
  )
  SELECT public.formatar_numero(r.id) FROM reservadas r ORDER BY r.criado_em, r.id;
END;
$$;
