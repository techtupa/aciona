-- ORB-119: peso de prioridade por categoria e a categoria usada na análise da prioridade.
-- O peso é um sinal para a análise: 0 neutro, 1 verificar dano ativo ou interrupção sem alternativa,
-- 2 conferir sinais de risco físico. A API lê o peso, manda o nome da categoria e o sinal do peso como dica no prompt da
-- prioridade e grava a categoria usada.
-- A categoria não entra na base da prioridade (base_do_relato): corrigir a categoria depois não deixa a prioridade
-- desatualizada. Recalcular quando a categoria mudar é o ORB-102.

-- 1. O peso no catálogo do ORB-55. Só acrescenta a coluna: slugs, nomes, ordem e áreas não mudam.
ALTER TABLE categorias
  ADD COLUMN peso_prioridade SMALLINT NOT NULL DEFAULT 0 CHECK (peso_prioridade BETWEEN 0 AND 2);

UPDATE categorias SET peso_prioridade = 1 WHERE slug IN ('hidraulica', 'elevador', 'portaria', 'garagem');
UPDATE categorias SET peso_prioridade = 2 WHERE slug IN ('eletrica', 'estrutura', 'gas', 'seguranca');

-- 2. A categoria que a análise usou, gravada junto com a sugestão (nula se não havia categoria).
-- Não entra nos GRANTs de INSERT e UPDATE: só registrar_sugestao_prioridade a grava.
ALTER TABLE ocorrencias
  ADD COLUMN prioridade_categoria VARCHAR(30) REFERENCES categorias(slug),
  ADD CONSTRAINT ocorrencias_prioridade_categoria_com_sugestao
    CHECK (prioridade_categoria IS NULL OR sugestao_prioridade IS NOT NULL);

-- 3. O que a API lê para a análise ganha a categoria que vale: a decidida pelo síndico (confirmada ou
-- corrigida), senão a sugerida pela IA. Sem nenhuma, peso 0. O tipo de retorno muda, então a função
-- é recriada. Parte da versão de 20261205175518_sugestao_prioridade.sql.
DROP FUNCTION relato_para_prioridade(INT);
CREATE FUNCTION relato_para_prioridade(p_id INT)
RETURNS TABLE (local TEXT, descricao TEXT, complementos JSONB, base TEXT,
               categoria TEXT, categoria_nome TEXT, peso_prioridade SMALLINT)
LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT o.local::text, o.descricao::text,
         COALESCE((SELECT jsonb_agg(jsonb_build_object('pergunta', c.pergunta, 'resposta', c.resposta) ORDER BY c.ordem)
                   FROM public.complementos_ocorrencia c WHERE c.ocorrencia_id = o.id), '[]'::jsonb),
         public.base_do_relato(o.id),
         cat.slug::text, cat.nome::text, COALESCE(cat.peso_prioridade, 0)::smallint
  FROM public.ocorrencias o
  LEFT JOIN public.categorias cat ON cat.slug = COALESCE(o.categoria, o.sugestao_categoria)
  WHERE o.id = p_id;
$$;

-- 4. A gravação recebe a categoria usada. Um argumento novo muda a assinatura, então a função é recriada.
-- Parte da versão de 20261205175518_sugestao_prioridade.sql; o que muda é só p_categoria.
-- A função grava a categoria que a API diz ter usado, sem conferir se ainda é a vigente: é o registro do que a
-- análise viu. Gravar uma categoria qualquer pela RPC é o mesmo risco aceito para o nível (ORB-87).
-- Erros: P0002 = não encontrada (404), 42501 = sem acesso, 22023 = nível, motivo, base ou categoria inválidos.
DROP FUNCTION registrar_sugestao_prioridade(TEXT, TEXT, TEXT, TEXT, TEXT);
CREATE FUNCTION registrar_sugestao_prioridade(
  p_numero TEXT,
  p_nivel TEXT,
  p_motivo TEXT DEFAULT NULL,
  p_modelo TEXT DEFAULT NULL,
  p_base TEXT DEFAULT NULL,
  p_categoria TEXT DEFAULT NULL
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

  IF v_ocorrencia.sugestao_prioridade IS NULL THEN
    v_vale := p_nivel IS NOT NULL AND p_base = public.base_do_relato(v_id);
    UPDATE public.ocorrencias o SET
      prioridade_tentativas = o.prioridade_tentativas + 1,
      prioridade_tentada_em = now(),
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

-- 5. Quem executa (as funções recriadas voltam com o EXECUTE padrão para PUBLIC)
REVOKE EXECUTE ON FUNCTION registrar_sugestao_prioridade(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION registrar_sugestao_prioridade(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) TO authenticated;
REVOKE EXECUTE ON FUNCTION relato_para_prioridade(INT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION relato_para_prioridade(INT) TO authenticated;
