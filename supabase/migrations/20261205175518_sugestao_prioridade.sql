-- ORB-95: prioridade sugerida pela IA (urgente, alta, media, baixa ou revisao_humana), com motivo.
-- É só um rótulo para o síndico: não reordena a fila e não avisa ninguém (escalar é o ORB-16).
-- A sugestão guarda a "base" do que foi analisado (md5 de local, descrição e complementos em ordem):
-- se o relato mudar depois, a fila marca a sugestão como desatualizada, e uma resposta atrasada da IA
-- sobre o relato antigo é descartada. Nova tentativa após falha é o ORB-102; decisão do síndico, o ORB-15.

-- 1. Colunas novas. Nenhuma entra nos GRANTs de INSERT e UPDATE: só a função abaixo as grava.
ALTER TABLE ocorrencias
  ADD COLUMN sugestao_prioridade VARCHAR(20)
    CHECK (sugestao_prioridade IN ('urgente', 'alta', 'media', 'baixa', 'revisao_humana')),
  ADD COLUMN prioridade_motivo VARCHAR(300) CHECK (length(trim(prioridade_motivo)) > 0),
  ADD COLUMN prioridade_modelo VARCHAR(80),
  ADD COLUMN prioridade_sugerida_em TIMESTAMPTZ,
  -- tentativas com ou sem resultado: o ORB-102 separa a falha temporária (tentada, sem sugestão)
  -- da revisão humana (sugestao_prioridade = 'revisao_humana')
  ADD COLUMN prioridade_tentativas INT NOT NULL DEFAULT 0 CHECK (prioridade_tentativas >= 0),
  ADD COLUMN prioridade_tentada_em TIMESTAMPTZ,
  ADD COLUMN prioridade_base TEXT CHECK (prioridade_base ~ '^[0-9a-f]{32}$');

-- sugestão sempre vem com motivo, data e base; sem sugestão, nenhum dos três
ALTER TABLE ocorrencias ADD CONSTRAINT ocorrencias_prioridade_completa CHECK (
  (sugestao_prioridade IS NULL AND prioridade_motivo IS NULL AND prioridade_sugerida_em IS NULL AND prioridade_base IS NULL)
  OR (sugestao_prioridade IS NOT NULL AND prioridade_motivo IS NOT NULL AND prioridade_sugerida_em IS NOT NULL
      AND prioridade_base IS NOT NULL)
);

-- 2. A base do relato: md5 de local, descrição e complementos (pergunta e resposta, em ordem).
-- Roda com o acesso de quem chama: na fila, a RLS de complementos_ocorrencia mostra ao síndico e ao autor
-- os mesmos complementos que a função de gravação enxerga. Por isso quem está logado executa (a fila usa).
CREATE FUNCTION base_do_relato(p_id INT) RETURNS TEXT
LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT md5(jsonb_build_array(
    o.local,
    o.descricao,
    COALESCE((SELECT jsonb_agg(jsonb_build_array(c.pergunta, c.resposta) ORDER BY c.ordem)
              FROM public.complementos_ocorrencia c WHERE c.ocorrencia_id = o.id), '[]'::jsonb)
  )::text)
  FROM public.ocorrencias o WHERE o.id = p_id;
$$;

-- 3. O que a API manda para a IA, com a base, numa leitura só. A RLS decide: quem não enxerga
-- a ocorrência (outro condomínio, prestador, conta bloqueada) não recebe linha (404 na API).
CREATE FUNCTION relato_para_prioridade(p_id INT)
RETURNS TABLE (local TEXT, descricao TEXT, complementos JSONB, base TEXT)
LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT o.local::text, o.descricao::text,
         COALESCE((SELECT jsonb_agg(jsonb_build_object('pergunta', c.pergunta, 'resposta', c.resposta) ORDER BY c.ordem)
                   FROM public.complementos_ocorrencia c WHERE c.ocorrencia_id = o.id), '[]'::jsonb),
         public.base_do_relato(o.id)
  FROM public.ocorrencias o WHERE o.id = p_id;
$$;

-- 4. Fila: parte da versão de 20261201012026_sugestao_categoria.sql. As colunas antigas ficam na mesma ordem
-- e as da prioridade entram no fim. A ordem da fila (criado_em) não muda.
CREATE OR REPLACE VIEW fila_ocorrencias WITH (security_invoker = true) AS
SELECT
  formatar_numero(o.id) AS numero,
  o.id,
  o.condominio_id,
  c.nome AS condominio,
  cat.nome AS categoria,
  o.local,
  LEFT(o.descricao, 120) AS resumo,
  o.status,
  o.origem,
  o.criado_em,
  o.classificacao,
  o.categoria AS categoria_slug,
  o.sugestao_categoria AS sugestao_slug,
  sug.nome AS sugestao_nome,
  o.sugestao_motivo,
  o.sugestao_prioridade,
  o.prioridade_motivo,
  (o.sugestao_prioridade IS NOT NULL AND o.prioridade_base IS DISTINCT FROM base_do_relato(o.id)) AS prioridade_desatualizada
FROM ocorrencias o
JOIN condominios c ON c.id = o.condominio_id
LEFT JOIN categorias cat ON cat.slug = o.categoria
LEFT JOIN categorias sug ON sug.slug = o.sugestao_categoria;

-- 5. Estado atual no formato da API (a função de gravação devolve este).
CREATE FUNCTION prioridade_da_ocorrencia(p_id INT)
RETURNS TABLE (numero TEXT, sugestao_prioridade TEXT, prioridade_motivo TEXT, prioridade_desatualizada BOOLEAN)
LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT public.formatar_numero(o.id), o.sugestao_prioridade::text, o.prioridade_motivo::text,
         (o.sugestao_prioridade IS NOT NULL AND o.prioridade_base IS DISTINCT FROM public.base_do_relato(o.id))
  FROM public.ocorrencias o WHERE o.id = p_id;
$$;

-- 6. Grava a prioridade sugerida. SECURITY DEFINER porque grava colunas que os GRANTs não liberam:
-- confere por dentro quem pode, com as mesmas regras da sugestão de categoria
-- (20261202200000_sugestao_recusa_prestador.sql): síndico do condomínio ou o autor, com vínculo de morador
-- ou síndico e conta ativa. O prestador é recusado.
-- p_nivel nulo = a IA falhou, demorou ou respondeu fora da escala: só registra a tentativa.
-- Não sobrescreve uma sugestão já gravada. Com p_base diferente da base atual (o relato mudou enquanto
-- a IA respondia), descarta a resposta e registra só a tentativa.
-- Erros: P0002 = não encontrada (404), 42501 = sem acesso, 22023 = nível, motivo ou base inválidos.
CREATE FUNCTION registrar_sugestao_prioridade(
  p_numero TEXT,
  p_nivel TEXT,
  p_motivo TEXT DEFAULT NULL,
  p_modelo TEXT DEFAULT NULL,
  p_base TEXT DEFAULT NULL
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

  IF v_ocorrencia.sugestao_prioridade IS NULL THEN
    v_vale := p_nivel IS NOT NULL AND p_base = public.base_do_relato(v_id);
    UPDATE public.ocorrencias o SET
      prioridade_tentativas = o.prioridade_tentativas + 1,
      prioridade_tentada_em = now(),
      sugestao_prioridade = CASE WHEN v_vale THEN p_nivel END,
      prioridade_motivo = CASE WHEN v_vale THEN v_motivo END,
      prioridade_modelo = CASE WHEN v_vale THEN left(p_modelo, 80) END,
      prioridade_sugerida_em = CASE WHEN v_vale THEN now() END,
      prioridade_base = CASE WHEN v_vale THEN p_base END
    WHERE o.id = v_id AND o.sugestao_prioridade IS NULL;
  END IF;

  RETURN QUERY SELECT * FROM public.prioridade_da_ocorrencia(v_id);
END;
$$;

-- 7. Quem executa
REVOKE EXECUTE ON FUNCTION registrar_sugestao_prioridade(TEXT, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION registrar_sugestao_prioridade(TEXT, TEXT, TEXT, TEXT, TEXT) TO authenticated;
REVOKE EXECUTE ON FUNCTION relato_para_prioridade(INT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION relato_para_prioridade(INT) TO authenticated;
REVOKE EXECUTE ON FUNCTION base_do_relato(INT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION base_do_relato(INT) TO authenticated;
REVOKE EXECUTE ON FUNCTION prioridade_da_ocorrencia(INT) FROM PUBLIC, anon, authenticated;
