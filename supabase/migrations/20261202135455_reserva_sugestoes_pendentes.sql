-- ORB-98: recupera a sugestão de categoria das ocorrências que nunca tiveram tentativa
-- (o morador saiu da página antes de o front pedir a sugestão). Quando o síndico abre a fila,
-- a API reserva aqui um lote pequeno e só depois chama a IA, uma ocorrência de cada vez.
-- Reservar antes de chamar a IA, numa operação só, é o que impede duas abas (ou duas aberturas)
-- de chamarem a IA para a mesma ocorrência. Decisões em supabase/README.md (seção do ORB-98).
--
-- A reserva só preenche sugestao_tentada_em; o contador sugestao_tentativas continua sendo somado
-- pela registrar_sugestao_categoria (ORB-87), depois da resposta da IA, e assim fica em 1.
-- Data preenchida com contador 0 = reservada, mas a sugestão não foi gravada (a API caiu no meio
-- ou o síndico decidiu antes). Essa ocorrência não volta ao lote: fica para o síndico classificar.

-- Elegíveis: do condomínio, em a_classificar, nunca tentadas nem reservadas e criadas há mais de 2 minutos.
-- A janela evita a corrida com a chamada que o front faz logo depois do registro: a rota do ORB-87
-- só registra a tentativa depois da resposta da IA.
-- Ordem: das mais antigas para as mais novas. Limite de 1 a 5, conferido aqui também, para quem chama
-- a função direto não marcar todas as pendentes de uma vez (elas perderiam a sugestão).
-- SKIP LOCKED: duas reservas ao mesmo tempo pulam as linhas que a outra está reservando.
-- Quem pode: só o síndico do condomínio. Erros: 42501 = não é síndico (403), 22023 = limite fora de 1 a 5.
CREATE FUNCTION reservar_sugestoes_pendentes(p_condominio_id INT, p_limite INT DEFAULT 5)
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

REVOKE EXECUTE ON FUNCTION reservar_sugestoes_pendentes(INT, INT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION reservar_sugestoes_pendentes(INT, INT) TO authenticated;
