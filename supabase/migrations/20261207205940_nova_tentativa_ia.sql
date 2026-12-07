-- ORB-102: nova tentativa das sugestões de IA após falha temporária, e a prioridade no lote da fila (ORB-98).
-- Cada tipo de sugestão guarda o motivo da última falha (temporaria ou permanente). O lote reserva tarefas
-- (numero, tipo, tentativa), no máximo 5 por abertura, categoria primeiro. Só a falha temporária volta, uma vez,
-- 10 minutos depois; com 2 tentativas a ocorrência fica para tratamento manual. Ocorrência resolvida não entra.
-- Recalcular a prioridade desatualizada fica fora.

-- 1. Colunas novas. Nenhuma entra nos GRANTs de INSERT e UPDATE: só as funções abaixo gravam.
-- Nulas quando a última tentativa deu certo (inclusive a_classificar por falta de informação e revisão humana)
-- e quando nunca houve tentativa.
ALTER TABLE ocorrencias
  ADD COLUMN sugestao_falha VARCHAR(10) CHECK (sugestao_falha IN ('temporaria', 'permanente')),
  ADD COLUMN prioridade_falha VARCHAR(10) CHECK (prioridade_falha IN ('temporaria', 'permanente'));
ALTER TABLE ocorrencias ADD CONSTRAINT ocorrencias_falha_sem_sugestao CHECK (
  (sugestao_falha IS NULL OR sugestao_categoria IS NULL)
  AND (prioridade_falha IS NULL OR sugestao_prioridade IS NULL)
);

-- 2. Categoria: recebe a falha. Corpo igual ao de 20261202200000_sugestao_recusa_prestador.sql, mais p_falha.
DROP FUNCTION registrar_sugestao_categoria(TEXT, TEXT, TEXT, TEXT);
CREATE FUNCTION registrar_sugestao_categoria(
  p_numero TEXT,
  p_slug TEXT,
  p_motivo TEXT DEFAULT NULL,
  p_modelo TEXT DEFAULT NULL,
  p_falha TEXT DEFAULT NULL
) RETURNS TABLE (
  numero TEXT, classificacao TEXT,
  sugestao_slug TEXT, sugestao_nome TEXT, sugestao_motivo TEXT,
  categoria_slug TEXT, categoria_nome TEXT)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_id INT := public.id_do_numero(p_numero);
  v_usuario UUID := auth.uid();
  v_ocorrencia public.ocorrencias%ROWTYPE;
  v_motivo TEXT := left(trim(p_motivo), 300);
BEGIN
  -- trava a linha: uma decisão do síndico chegando ao mesmo tempo espera esta função terminar, ou vice-versa
  SELECT * INTO v_ocorrencia FROM public.ocorrencias o WHERE o.id = v_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Ocorrência % não encontrada.', p_numero USING ERRCODE = 'P0002';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.vinculos v
    WHERE v.usuario_id = v_usuario
      AND v.condominio_id = v_ocorrencia.condominio_id
      AND v.papel IN ('morador', 'sindico')
      AND (v.papel = 'sindico' OR v_ocorrencia.criado_por = v_usuario)) THEN
    RAISE EXCEPTION 'Sua conta não tem acesso a esta ocorrência.' USING ERRCODE = '42501';
  END IF;
  IF NOT public.conta_ativa() THEN
    RAISE EXCEPTION 'Sua conta não tem acesso a esta ocorrência.' USING ERRCODE = '42501';
  END IF;
  IF p_slug IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.categorias c WHERE c.slug = p_slug) THEN
    RAISE EXCEPTION 'A categoria "%" não existe no catálogo.', p_slug USING ERRCODE = '23503';
  END IF;
  IF p_slug IS NOT NULL AND (v_motivo IS NULL OR v_motivo = '') THEN
    RAISE EXCEPTION 'A sugestão precisa de um motivo.' USING ERRCODE = '22023';
  END IF;
  IF p_falha IS NOT NULL AND p_falha NOT IN ('temporaria', 'permanente') THEN
    RAISE EXCEPTION 'A falha "%" não é temporaria nem permanente.', p_falha USING ERRCODE = '22023';
  END IF;
  IF p_falha IS NOT NULL AND p_slug IS NOT NULL THEN
    RAISE EXCEPTION 'Uma sugestão não vem com falha.' USING ERRCODE = '22023';
  END IF;
  IF v_ocorrencia.classificacao = 'a_classificar' THEN
    UPDATE public.ocorrencias o SET
      sugestao_tentativas = o.sugestao_tentativas + 1,
      sugestao_tentada_em = now(),
      sugestao_falha = p_falha,
      classificacao = CASE WHEN p_slug IS NULL THEN 'a_classificar' ELSE 'sugerida' END,
      sugestao_categoria = p_slug,
      sugestao_motivo = CASE WHEN p_slug IS NULL THEN NULL ELSE v_motivo END,
      sugestao_modelo = CASE WHEN p_slug IS NULL THEN NULL ELSE left(p_modelo, 80) END,
      sugerida_em = CASE WHEN p_slug IS NULL THEN NULL ELSE now() END
    -- conferido de novo aqui: é o que vale se outra gravação tiver passado na frente
    WHERE o.id = v_id AND o.classificacao = 'a_classificar';
  END IF;
  RETURN QUERY SELECT * FROM public.classificacao_da_ocorrencia(v_id);
END;
$$;

-- 3. Prioridade: recebe a falha. Corpo igual ao de 20261207204357_peso_prioridade.sql, mais p_falha.
-- A resposta descartada porque o relato mudou não é falha: a tentativa conta, sem motivo de falha.
DROP FUNCTION registrar_sugestao_prioridade(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT);
CREATE FUNCTION registrar_sugestao_prioridade(
  p_numero TEXT,
  p_nivel TEXT,
  p_motivo TEXT DEFAULT NULL,
  p_modelo TEXT DEFAULT NULL,
  p_base TEXT DEFAULT NULL,
  p_categoria TEXT DEFAULT NULL,
  p_falha TEXT DEFAULT NULL
) RETURNS TABLE (numero TEXT, sugestao_prioridade TEXT, prioridade_motivo TEXT, prioridade_desatualizada BOOLEAN)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_id INT := public.id_do_numero(p_numero);
  v_usuario UUID := auth.uid();
  v_ocorrencia public.ocorrencias%ROWTYPE;
  v_motivo TEXT := left(trim(p_motivo), 300);
  v_vale BOOLEAN;
BEGIN
  -- trava a linha: duas chamadas ao mesmo tempo gravam uma depois da outra, e a segunda não sobrescreve
  SELECT * INTO v_ocorrencia FROM public.ocorrencias o WHERE o.id = v_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Ocorrência % não encontrada.', p_numero USING ERRCODE = 'P0002';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.vinculos v
    WHERE v.usuario_id = v_usuario
      AND v.condominio_id = v_ocorrencia.condominio_id
      AND v.papel IN ('morador', 'sindico')
      AND (v.papel = 'sindico' OR v_ocorrencia.criado_por = v_usuario)) THEN
    RAISE EXCEPTION 'Sua conta não tem acesso a esta ocorrência.' USING ERRCODE = '42501';
  END IF;

  IF NOT public.conta_ativa() THEN
    RAISE EXCEPTION 'Sua conta não tem acesso a esta ocorrência.' USING ERRCODE = '42501';
  END IF;

  IF p_nivel IS NOT NULL AND p_nivel NOT IN ('urgente', 'alta', 'media', 'baixa', 'revisao_humana') THEN
    RAISE EXCEPTION 'O nível "%" não está na escala.', p_nivel USING ERRCODE = '22023';
  END IF;
  IF p_nivel IS NOT NULL AND (v_motivo IS NULL OR v_motivo = '') THEN
    RAISE EXCEPTION 'A sugestão precisa de um motivo.' USING ERRCODE = '22023';
  END IF;
  IF p_nivel IS NOT NULL AND p_base IS NULL THEN
    RAISE EXCEPTION 'A sugestão precisa da base analisada.' USING ERRCODE = '22023';
  END IF;
  IF p_categoria IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.categorias c WHERE c.slug = p_categoria) THEN
    RAISE EXCEPTION 'A categoria "%" não está no catálogo.', p_categoria USING ERRCODE = '22023';
  END IF;
  IF p_falha IS NOT NULL AND p_falha NOT IN ('temporaria', 'permanente') THEN
    RAISE EXCEPTION 'A falha "%" não é temporaria nem permanente.', p_falha USING ERRCODE = '22023';
  END IF;
  IF p_falha IS NOT NULL AND p_nivel IS NOT NULL THEN
    RAISE EXCEPTION 'Uma sugestão não vem com falha.' USING ERRCODE = '22023';
  END IF;

  IF v_ocorrencia.sugestao_prioridade IS NULL THEN
    v_vale := p_nivel IS NOT NULL AND p_base = public.base_do_relato(v_id);
    UPDATE public.ocorrencias o SET
      prioridade_tentativas = o.prioridade_tentativas + 1,
      prioridade_tentada_em = now(),
      prioridade_falha = p_falha,
      sugestao_prioridade = CASE WHEN v_vale THEN p_nivel END,
      prioridade_motivo = CASE WHEN v_vale THEN v_motivo END,
      prioridade_modelo = CASE WHEN v_vale THEN left(p_modelo, 80) END,
      prioridade_sugerida_em = CASE WHEN v_vale THEN now() END,
      prioridade_base = CASE WHEN v_vale THEN p_base END,
      prioridade_categoria = CASE WHEN v_vale THEN p_categoria END
    WHERE o.id = v_id AND o.sugestao_prioridade IS NULL;
  END IF;

  RETURN QUERY SELECT * FROM public.prioridade_da_ocorrencia(v_id);
END;
$$;

-- 4. Reserva de tarefas. Corpo de 20261202210000_reserva_exige_conta_ativa.sql (vínculo de síndico,
-- conta_ativa() e limite de 1 a 5), agora com o tipo e a tentativa. O retorno muda: DROP e CREATE.
-- Grupos, nesta ordem, e as mais antigas primeiro em cada um:
--   1. categoria nunca tentada, criada há mais de 2 minutos (ORB-98), ou reservada e nunca gravada há mais de
--      30 minutos (reserva órfã: a API caiu ou a sessão expirou no meio do lote);
--   2. categoria com falha temporária, 1 tentativa, há 10 minutos ou mais;
--   3. prioridade nunca tentada, criada há mais de 2 minutos (ou reservada e nunca gravada há mais de 30 minutos),
--      com a categoria já tentada (sugerida, decidida ou falhou) ou reservada nesta mesma chamada;
--   4. prioridade com falha temporária, 1 tentativa, há 10 minutos ou mais.
-- Como toda tarefa de prioridade vem depois de todas as de categoria, a prioridade de um relato do grupo 1
-- só cabe no lote se a categoria dele coube antes.
-- A marca da reserva é o *_tentada_em, como no ORB-98: outra aba não pega a mesma tarefa, e a tentativa
-- extra só volta 10 minutos depois. A reserva órfã volta com o contador como estava: não conta como tentativa
-- extra. A nova tentativa reservada e não gravada já volta pelo grupo 2 ou 4, porque o contador continua em 1.
DROP FUNCTION reservar_sugestoes_pendentes(INT, INT);
CREATE FUNCTION reservar_sugestoes_pendentes(p_condominio_id INT, p_limite INT DEFAULT 5)
RETURNS TABLE (numero TEXT, tipo TEXT, tentativa INT)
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
  WITH candidatas AS (
    SELECT o.id, o.criado_em, o.sugestao_tentativas, o.prioridade_tentativas,
      CASE
        WHEN o.classificacao = 'a_classificar' AND o.sugestao_tentativas = 0
             AND ((o.sugestao_tentada_em IS NULL AND o.criado_em < now() - interval '2 minutes')
               OR o.sugestao_tentada_em <= now() - interval '30 minutes') THEN 1
        WHEN o.classificacao = 'a_classificar' AND o.sugestao_tentativas = 1 AND o.sugestao_falha = 'temporaria'
             AND o.sugestao_tentada_em <= now() - interval '10 minutes' THEN 2
      END AS grupo_categoria,
      CASE
        WHEN o.sugestao_prioridade IS NULL AND o.prioridade_tentativas = 0
             AND ((o.prioridade_tentada_em IS NULL AND o.criado_em < now() - interval '2 minutes')
               OR o.prioridade_tentada_em <= now() - interval '30 minutes') THEN 3
        WHEN o.sugestao_prioridade IS NULL AND o.prioridade_tentativas = 1 AND o.prioridade_falha = 'temporaria'
             AND o.prioridade_tentada_em <= now() - interval '10 minutes' THEN 4
      END AS grupo_prioridade,
      (o.sugestao_tentativas > 0 OR o.classificacao <> 'a_classificar') AS categoria_tentada
    FROM public.ocorrencias o
    WHERE o.condominio_id = p_condominio_id
      AND o.status <> 'resolvida'
      AND ((o.classificacao = 'a_classificar' AND (o.sugestao_tentada_em IS NULL
             OR (o.sugestao_tentativas = 0 AND o.sugestao_tentada_em <= now() - interval '30 minutes')
             OR (o.sugestao_tentativas = 1 AND o.sugestao_falha = 'temporaria')))
        OR (o.sugestao_prioridade IS NULL AND (o.prioridade_tentada_em IS NULL
             OR (o.prioridade_tentativas = 0 AND o.prioridade_tentada_em <= now() - interval '30 minutes')
             OR (o.prioridade_tentativas = 1 AND o.prioridade_falha = 'temporaria'))))
    FOR UPDATE SKIP LOCKED
  ), tarefas AS (
    SELECT c.id, c.criado_em, 'categoria' AS tipo, c.grupo_categoria AS grupo, c.sugestao_tentativas + 1 AS tentativa
    FROM candidatas c WHERE c.grupo_categoria IS NOT NULL
    UNION ALL
    SELECT c.id, c.criado_em, 'prioridade', c.grupo_prioridade, c.prioridade_tentativas + 1
    FROM candidatas c
    WHERE c.grupo_prioridade = 4
       OR (c.grupo_prioridade = 3 AND (c.categoria_tentada OR c.grupo_categoria = 1))
  ), lote AS (
    SELECT t.* FROM tarefas t ORDER BY t.grupo, t.criado_em, t.id LIMIT p_limite
  ), marcadas AS (
    -- um UPDATE só por linha, mesmo quando a ocorrência tem as duas tarefas no lote
    UPDATE public.ocorrencias o SET
      sugestao_tentada_em = CASE WHEN m.categoria THEN now() ELSE o.sugestao_tentada_em END,
      prioridade_tentada_em = CASE WHEN m.prioridade THEN now() ELSE o.prioridade_tentada_em END
    FROM (SELECT l.id, bool_or(l.tipo = 'categoria') AS categoria, bool_or(l.tipo = 'prioridade') AS prioridade
          FROM lote l GROUP BY l.id) m
    WHERE o.id = m.id
    RETURNING o.id
  )
  SELECT public.formatar_numero(l.id), l.tipo, l.tentativa
  FROM lote l
  WHERE l.id IN (SELECT id FROM marcadas)
  ORDER BY l.grupo, l.criado_em, l.id;
END;
$$;

-- 5. Quem executa (as funções recriadas voltam com o EXECUTE padrão para PUBLIC)
REVOKE EXECUTE ON FUNCTION registrar_sugestao_categoria(TEXT, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION registrar_sugestao_categoria(TEXT, TEXT, TEXT, TEXT, TEXT) TO authenticated;
REVOKE EXECUTE ON FUNCTION registrar_sugestao_prioridade(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION registrar_sugestao_prioridade(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) TO authenticated;
REVOKE EXECUTE ON FUNCTION reservar_sugestoes_pendentes(INT, INT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION reservar_sugestoes_pendentes(INT, INT) TO authenticated;
