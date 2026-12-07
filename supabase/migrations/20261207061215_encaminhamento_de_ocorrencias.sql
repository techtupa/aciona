-- ORB-116: o síndico assume ou delega uma ocorrência. O responsável atual é o do último encaminhamento no
-- histórico (eventos_ocorrencia); ocorrencias não ganha coluna, porque quem registrou lê a linha inteira.
-- O status passa a mudar só por função, que grava o histórico junto.

-- 1. Fecha a escrita direta do status (a política e o GRANT são de 20261118022024_vinculos_e_acesso.sql).
DROP POLICY "ocorrencias: sindico atualiza" ON ocorrencias;
REVOKE UPDATE (status) ON ocorrencias FROM authenticated;

-- 2. Histórico da ocorrência, só de inserção. Hoje há um tipo de evento; o ORB-21 amplia ao registrar a conclusão.
CREATE TABLE eventos_ocorrencia (
  id SERIAL PRIMARY KEY,
  ocorrencia_id INT NOT NULL REFERENCES ocorrencias (id) ON DELETE RESTRICT,
  tipo VARCHAR(20) NOT NULL CHECK (tipo IN ('encaminhamento')),
  autor_id UUID REFERENCES auth.users (id) ON DELETE SET NULL,
  -- RESTRICT: quem já recebeu uma ocorrência não se apaga do Auth sem decisão da equipe sobre o histórico
  responsavel_id UUID NOT NULL REFERENCES auth.users (id) ON DELETE RESTRICT,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_eventos_ocorrencia_data ON eventos_ocorrencia (ocorrencia_id, criado_em);

ALTER TABLE eventos_ocorrencia ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON eventos_ocorrencia FROM anon, authenticated;

-- Vale para qualquer papel do banco. A única mudança aceita é o autor sumir (o SET NULL da chave,
-- quando o Auth apaga a conta de quem agiu).
CREATE FUNCTION proteger_historico_ocorrencia() RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'O histórico da ocorrência não se apaga.' USING ERRCODE = 'restrict_violation';
  END IF;

  IF OLD.autor_id IS NOT NULL AND NEW.autor_id IS NULL
     AND (NEW.id, NEW.ocorrencia_id, NEW.tipo, NEW.responsavel_id, NEW.criado_em)
         IS NOT DISTINCT FROM (OLD.id, OLD.ocorrencia_id, OLD.tipo, OLD.responsavel_id, OLD.criado_em) THEN
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'O histórico da ocorrência não se altera.' USING ERRCODE = 'restrict_violation';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_eventos_ocorrencia_historico
  BEFORE UPDATE OR DELETE ON eventos_ocorrencia
  FOR EACH ROW EXECUTE FUNCTION proteger_historico_ocorrencia();

-- 3. A regra de elegibilidade passa a aceitar área nula = qualquer área ativa do vínculo (Delegar).
-- Com área, é a mesma de antes (20261203020705_designacoes_responsavel.sql); os privilégios não mudam.
CREATE OR REPLACE FUNCTION pessoa_elegivel_na_area(p_condominio_id INT, p_usuario_id UUID, p_area_id INT) RETURNS BOOLEAN
LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.vinculos_areas va
    JOIN public.areas_atendimento a ON a.id = va.area_id AND a.ativo
    JOIN public.perfis p ON p.id = va.usuario_id
    WHERE va.condominio_id = p_condominio_id
      AND va.usuario_id = p_usuario_id
      AND (p_area_id IS NULL OR va.area_id = p_area_id))
$$;

-- 4. Responsável e autor do último encaminhamento, para a fila e para a consulta do detalhe.
-- SECURITY DEFINER porque lê o histórico (sem acesso direto) e o nome de outras pessoas; nunca o telefone.
-- A fila a chama linha a linha: para quem não é síndico do condomínio, ou com a conta bloqueada,
-- não devolve linha em vez de recusar com 42501, que derrubaria a consulta inteira.
CREATE FUNCTION encaminhamento_da_ocorrencia(p_id INT)
RETURNS TABLE (responsavel JSONB, encaminhamento JSONB)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT jsonb_build_object('usuario_id', e.responsavel_id, 'nome_completo', r.nome_completo),
         jsonb_build_object(
           'autor', CASE WHEN e.autor_id IS NOT NULL
                         THEN jsonb_build_object('usuario_id', e.autor_id, 'nome_completo', a.nome_completo) END,
           'criado_em', e.criado_em)
  FROM public.eventos_ocorrencia e
  JOIN public.ocorrencias o ON o.id = e.ocorrencia_id
  JOIN public.vinculos v
    ON v.condominio_id = o.condominio_id AND v.usuario_id = auth.uid() AND v.papel = 'sindico'
  LEFT JOIN public.perfis r ON r.id = e.responsavel_id
  LEFT JOIN public.perfis a ON a.id = e.autor_id
  WHERE e.ocorrencia_id = p_id AND e.tipo = 'encaminhamento' AND public.conta_ativa()
  ORDER BY e.criado_em DESC, e.id DESC
  LIMIT 1
$$;
REVOKE EXECUTE ON FUNCTION encaminhamento_da_ocorrencia(INT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION encaminhamento_da_ocorrencia(INT) TO authenticated;

-- 5. Assumir ou delegar, numa transação só. p_usuario_id nulo significa assumir: quem chama vira o responsável.
-- Ordem: síndico do condomínio e conta ativa; a linha travada (FOR UPDATE); mesma pessoa não muda nada;
-- já ter outro responsável ou estar resolvida é conflito; por último, a elegibilidade de quem recebe.
-- Erros: P0002 = não encontrada; 42501 = não é síndico ou conta não ativa; 23505 = outro responsável ou resolvida;
-- 22023 = pessoa não elegível (a mesma recusa para outro condomínio, sem perfil ou inexistente).
CREATE FUNCTION encaminhar_ocorrencia(p_numero TEXT, p_usuario_id UUID DEFAULT NULL)
RETURNS TABLE (numero TEXT, status TEXT, responsavel JSONB, encaminhamento JSONB, alterado BOOLEAN)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_autor UUID := auth.uid();
  v_responsavel UUID := COALESCE(p_usuario_id, auth.uid());
  v_id INT := public.id_do_numero(p_numero);
  v_condominio INT;
  v_status TEXT;
  v_atual UUID;
  v_alterado BOOLEAN := FALSE;
BEGIN
  SELECT o.condominio_id INTO v_condominio FROM public.ocorrencias o WHERE o.id = v_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Ocorrência % não encontrada.', p_numero USING ERRCODE = 'P0002';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.vinculos v
    WHERE v.usuario_id = v_autor AND v.condominio_id = v_condominio AND v.papel = 'sindico') THEN
    RAISE EXCEPTION 'Só o síndico do condomínio encaminha a ocorrência.' USING ERRCODE = '42501';
  END IF;

  IF NOT public.conta_ativa() THEN
    RAISE EXCEPTION 'Só o síndico do condomínio encaminha a ocorrência.' USING ERRCODE = '42501';
  END IF;

  -- dois pedidos ao mesmo tempo: o segundo espera aqui e já lê o encaminhamento do primeiro
  SELECT o.status INTO v_status FROM public.ocorrencias o WHERE o.id = v_id FOR UPDATE;
  SELECT e.responsavel_id INTO v_atual FROM public.eventos_ocorrencia e
  WHERE e.ocorrencia_id = v_id AND e.tipo = 'encaminhamento'
  ORDER BY e.criado_em DESC, e.id DESC
  LIMIT 1;

  IF v_atual IS DISTINCT FROM v_responsavel THEN
    IF v_atual IS NOT NULL OR v_status = 'resolvida' THEN
      RAISE EXCEPTION 'Esta ocorrência já tem responsável ou foi resolvida. Atualize e tente de novo.'
        USING ERRCODE = 'unique_violation';
    END IF;
    IF p_usuario_id IS NOT NULL
       AND NOT public.pessoa_elegivel_na_area(v_condominio, p_usuario_id, NULL) THEN
      RAISE EXCEPTION 'Escolha uma pessoa elegível neste condomínio.' USING ERRCODE = 'invalid_parameter_value';
    END IF;

    v_status := 'em_andamento';
    UPDATE public.ocorrencias o SET status = v_status WHERE o.id = v_id;
    INSERT INTO public.eventos_ocorrencia (ocorrencia_id, tipo, autor_id, responsavel_id)
    VALUES (v_id, 'encaminhamento', v_autor, v_responsavel);
    v_alterado := TRUE;
  END IF;

  RETURN QUERY
  SELECT public.formatar_numero(v_id), v_status, e.responsavel, e.encaminhamento, v_alterado
  FROM public.encaminhamento_da_ocorrencia(v_id) e;
END;
$$;
REVOKE EXECUTE ON FUNCTION encaminhar_ocorrencia(TEXT, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION encaminhar_ocorrencia(TEXT, UUID) TO authenticated;

-- 6. Fila: parte da versão de 20261205175518_sugestao_prioridade.sql, com o responsável no fim.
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
  (o.sugestao_prioridade IS NOT NULL AND o.prioridade_base IS DISTINCT FROM base_do_relato(o.id)) AS prioridade_desatualizada,
  (SELECT e.responsavel FROM encaminhamento_da_ocorrencia(o.id) e) AS responsavel
FROM ocorrencias o
JOIN condominios c ON c.id = o.condominio_id
LEFT JOIN categorias cat ON cat.slug = o.categoria
LEFT JOIN categorias sug ON sug.slug = o.sugestao_categoria;

-- 7. pessoas_elegiveis ganha a área: p_area_id filtra quem a atende; p_area_primeiro traz todo o condomínio
-- com quem a atende na frente. atende_area serve à ordenação. Sem os dois, a lista é a de antes.
-- Área inativa ou que não existe não é erro: o filtro não traz ninguém e a ordem não destaca ninguém.
-- O resto da regra não muda (20261204143551). O tipo de retorno muda, então a função é recriada.
DROP FUNCTION pessoas_elegiveis(INT, TEXT);

CREATE FUNCTION pessoas_elegiveis(
  p_condominio_id INT, p_busca TEXT DEFAULT NULL, p_area_id INT DEFAULT NULL, p_area_primeiro INT DEFAULT NULL)
RETURNS TABLE (usuario_id UUID, nome_completo TEXT, papel TEXT, areas JSONB, telefone TEXT, atende_area BOOLEAN)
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
         p.telefone::text,
         COALESCE(bool_or(a.id = COALESCE(p_area_primeiro, p_area_id)), FALSE)
  FROM public.vinculos v
  JOIN public.perfis p ON p.id = v.usuario_id
  JOIN public.vinculos_areas va ON va.usuario_id = v.usuario_id AND va.condominio_id = v.condominio_id
  JOIN public.areas_atendimento a ON a.id = va.area_id AND a.ativo
  WHERE v.condominio_id = p_condominio_id
    AND (v_busca IS NULL OR v_busca = '' OR position(v_busca IN lower(p.nome_completo)) > 0)
  GROUP BY v.usuario_id, p.nome_completo, p.telefone, v.papel
  HAVING p_area_id IS NULL OR bool_or(a.id = p_area_id)
  ORDER BY 6 DESC, p.nome_completo, v.usuario_id;
END;
$$;

REVOKE EXECUTE ON FUNCTION pessoas_elegiveis(INT, TEXT, INT, INT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION pessoas_elegiveis(INT, TEXT, INT, INT) TO authenticated;
