-- ORB-135: revisão de prioridade dos relatos avulsos, prioridade vigente e histórico.

-- 1. Eventos de prioridade em eventos_ocorrencia (prioridade_anterior nula = Sem prioridade;
-- prioridade_nova obrigatória nos quatro níveis; justificativa na coluna nota).
ALTER TABLE eventos_ocorrencia
  ADD COLUMN prioridade_anterior VARCHAR(20)
    CHECK (prioridade_anterior IN ('urgente', 'alta', 'media', 'baixa')),
  ADD COLUMN prioridade_nova VARCHAR(20)
    CHECK (prioridade_nova IN ('urgente', 'alta', 'media', 'baixa')),
  DROP CONSTRAINT eventos_ocorrencia_tipo_check,
  ADD CONSTRAINT eventos_ocorrencia_tipo_check CHECK (tipo IN ('encaminhamento', 'conclusao', 'prioridade')),
  DROP CONSTRAINT eventos_ocorrencia_campos_do_tipo,
  ADD CONSTRAINT eventos_ocorrencia_campos_do_tipo CHECK (
    (tipo = 'encaminhamento' AND responsavel_id IS NOT NULL AND nota IS NULL
     AND prioridade_anterior IS NULL AND prioridade_nova IS NULL)
    OR (tipo = 'conclusao' AND responsavel_id IS NULL AND nota IS NOT NULL
        AND nota !~ '^\s|\s$' AND char_length(nota) BETWEEN 1 AND 1000
        AND prioridade_anterior IS NULL AND prioridade_nova IS NULL)
    OR (tipo = 'prioridade' AND responsavel_id IS NULL AND nota IS NOT NULL
        AND nota !~ '^\s|\s$' AND char_length(nota) BETWEEN 1 AND 1000
        AND prioridade_nova IS NOT NULL));

CREATE INDEX idx_eventos_ocorrencia_prioridade
  ON eventos_ocorrencia (ocorrencia_id, criado_em DESC, id DESC)
  WHERE tipo = 'prioridade';

-- 2. Histórico segue imutável, agora protegendo também prioridade_anterior e prioridade_nova.
CREATE OR REPLACE FUNCTION proteger_historico_ocorrencia() RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'O histórico da ocorrência não se apaga.' USING ERRCODE = 'restrict_violation';
  END IF;

  IF OLD.autor_id IS NOT NULL AND NEW.autor_id IS NULL
     AND (NEW.id, NEW.ocorrencia_id, NEW.tipo, NEW.responsavel_id, NEW.nota,
          NEW.prioridade_anterior, NEW.prioridade_nova, NEW.criado_em)
         IS NOT DISTINCT FROM (OLD.id, OLD.ocorrencia_id, OLD.tipo, OLD.responsavel_id, OLD.nota,
                               OLD.prioridade_anterior, OLD.prioridade_nova, OLD.criado_em) THEN
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'O histórico da ocorrência não se altera.' USING ERRCODE = 'restrict_violation';
END;
$$ LANGUAGE plpgsql;

-- 3. O histórico passa a incluir os eventos de prioridade. Parte da versão de 20261208185407.
CREATE OR REPLACE FUNCTION historico_da_ocorrencia(p_id INT)
RETURNS TABLE (historico JSONB, conclusao JSONB)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT jsonb_build_array(jsonb_build_object('tipo', 'registro', 'autor', r.registrado_por, 'criado_em', o.criado_em))
           || COALESCE(ev.itens, '[]'::jsonb),
         ev.conclusao
  FROM public.ocorrencias o
  CROSS JOIN public.registro_da_ocorrencia(o.id) r
  CROSS JOIN LATERAL (
    SELECT jsonb_agg(i.item ORDER BY i.criado_em, i.id) AS itens,
           (array_agg(i.item - 'tipo') FILTER (WHERE i.tipo = 'conclusao'))[1] AS conclusao
    FROM (
      SELECT e.id, e.criado_em, e.tipo,
             jsonb_build_object(
               'tipo', e.tipo,
               'autor', CASE WHEN e.autor_id IS NOT NULL
                             THEN jsonb_build_object('usuario_id', e.autor_id, 'nome_completo', a.nome_completo) END,
               'criado_em', e.criado_em)
             || CASE WHEN e.tipo = 'encaminhamento'
                     THEN jsonb_build_object('responsavel',
                            jsonb_build_object('usuario_id', e.responsavel_id, 'nome_completo', rp.nome_completo))
                     WHEN e.tipo = 'conclusao' THEN jsonb_build_object('nota', e.nota)
                     WHEN e.tipo = 'prioridade' THEN jsonb_build_object(
                       'prioridade_anterior', CASE WHEN e.prioridade_anterior IS NOT NULL THEN jsonb_build_object(
                         'nivel', e.prioridade_anterior,
                         'nome', CASE e.prioridade_anterior
                           WHEN 'urgente' THEN 'Urgente' WHEN 'alta' THEN 'Alta'
                           WHEN 'media' THEN 'Média' WHEN 'baixa' THEN 'Baixa' END) END,
                       'prioridade_nova', jsonb_build_object(
                         'nivel', e.prioridade_nova,
                         'nome', CASE e.prioridade_nova
                           WHEN 'urgente' THEN 'Urgente' WHEN 'alta' THEN 'Alta'
                           WHEN 'media' THEN 'Média' WHEN 'baixa' THEN 'Baixa' END),
                       'justificativa', e.nota)
                     ELSE '{}'::jsonb END AS item
      FROM public.eventos_ocorrencia e
      LEFT JOIN public.perfis a ON a.id = e.autor_id
      LEFT JOIN public.perfis rp ON rp.id = e.responsavel_id
      WHERE e.ocorrencia_id = o.id) i
  ) ev
  WHERE o.id = p_id
$$;

-- 4. Prioridade vigente, decisão humana, versão, sugestão da IA e vínculo a incidente,
-- só para o síndico ativo do condomínio. Para quem não passa, não devolve linha, sem 42501.
CREATE FUNCTION prioridade_vigente_da_ocorrencia(p_id INT)
RETURNS TABLE (
  prioridade_vigente TEXT,
  prioridade_origem TEXT,
  peso_vigente SMALLINT,
  decisao JSONB,
  versao INT,
  sugestao_prioridade TEXT,
  prioridade_motivo TEXT,
  prioridade_desatualizada BOOLEAN,
  em_incidente BOOLEAN
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT p.vigente,
         p.origem,
         CASE COALESCE(p.vigente, '')
           WHEN 'urgente' THEN 4::smallint
           WHEN 'alta' THEN 3::smallint
           WHEN 'media' THEN 2::smallint
           WHEN 'baixa' THEN 1::smallint
           ELSE 0::smallint
         END,
         CASE WHEN e.id IS NOT NULL THEN jsonb_build_object(
           'nivel', e.prioridade_nova,
           'nome', CASE e.prioridade_nova
             WHEN 'urgente' THEN 'Urgente' WHEN 'alta' THEN 'Alta'
             WHEN 'media' THEN 'Média' WHEN 'baixa' THEN 'Baixa' END,
           'justificativa', e.nota,
           'autor', CASE WHEN e.autor_id IS NOT NULL
                         THEN jsonb_build_object('usuario_id', e.autor_id, 'nome_completo', a.nome_completo) END,
           'criado_em', e.criado_em) END,
         e.id,
         o.sugestao_prioridade::text,
         o.prioridade_motivo::text,
         (o.sugestao_prioridade IS NOT NULL AND o.prioridade_base IS DISTINCT FROM b.base),
         EXISTS (SELECT 1 FROM public.incidente_ocorrencias io WHERE io.ocorrencia_id = o.id)
  FROM public.ocorrencias o
  LEFT JOIN LATERAL (
    SELECT ev.*
    FROM public.eventos_ocorrencia ev
    WHERE ev.ocorrencia_id = o.id AND ev.tipo = 'prioridade'
    ORDER BY ev.criado_em DESC, ev.id DESC
    LIMIT 1
  ) e ON TRUE
  LEFT JOIN public.perfis a ON a.id = e.autor_id
  CROSS JOIN LATERAL (
    SELECT CASE WHEN o.sugestao_prioridade IS NOT NULL THEN public.base_do_relato(o.id) END AS base
  ) b
  CROSS JOIN LATERAL (
    SELECT CASE
             WHEN e.id IS NOT NULL THEN e.prioridade_nova::text
             WHEN o.sugestao_prioridade IN ('urgente', 'alta', 'media', 'baixa')
                  AND o.prioridade_base = b.base
               THEN o.sugestao_prioridade::text
           END AS vigente,
           CASE
             WHEN e.id IS NOT NULL THEN 'sindico'
             WHEN o.sugestao_prioridade IN ('urgente', 'alta', 'media', 'baixa')
                  AND o.prioridade_base = b.base
               THEN 'ia'
           END AS origem
  ) p
  WHERE o.id = p_id AND public.sindico_ativo_do_condominio(o.condominio_id)
$$;
REVOKE EXECUTE ON FUNCTION prioridade_vigente_da_ocorrencia(INT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION prioridade_vigente_da_ocorrencia(INT) TO authenticated;

-- 5. A fila ganha prioridade_vigente, prioridade_origem e peso_vigente no fim (parte de 20261208211420).
-- Para quem não é síndico ativo, prioridade_vigente e prioridade_origem vêm nulos e peso_vigente vem 0.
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
  (SELECT e.responsavel FROM encaminhamento_da_ocorrencia(o.id) e) AS responsavel,
  io.incidente_id,
  pv.prioridade_vigente,
  pv.prioridade_origem,
  COALESCE(pv.peso_vigente, 0::smallint) AS peso_vigente
FROM ocorrencias o
JOIN condominios c ON c.id = o.condominio_id
LEFT JOIN categorias cat ON cat.slug = o.categoria
LEFT JOIN categorias sug ON sug.slug = o.sugestao_categoria
LEFT JOIN incidente_ocorrencias io ON io.ocorrencia_id = o.id
LEFT JOIN LATERAL prioridade_vigente_da_ocorrencia(o.id) pv ON TRUE;

-- 6. Revisão de prioridade pelo síndico, em relato avulso aberto, com trava e controle de versão.
-- Erros: P0002 = não encontrada (inclusive outro condomínio, prestador ou conta bloqueada);
-- 42501 = quem registrou como morador sem ser síndico; 22023 = nível, justificativa ou versão inválidos;
-- 55000 = ocorrência resolvida ou em incidente; 23505 = versão diferente da vigente.
CREATE FUNCTION revisar_prioridade(p_numero TEXT, p_nivel TEXT, p_justificativa TEXT, p_versao INT)
RETURNS TABLE (
  numero TEXT,
  alterado BOOLEAN,
  sugestao_prioridade TEXT,
  prioridade_motivo TEXT,
  prioridade_desatualizada BOOLEAN,
  prioridade_vigente TEXT,
  prioridade_origem TEXT,
  decisao JSONB,
  versao INT,
  historico JSONB
)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
#variable_conflict use_column
DECLARE
  v_autor UUID := auth.uid();
  v_id INT := public.id_do_numero(p_numero);
  v_justificativa TEXT := regexp_replace(p_justificativa, '^\s+|\s+$', '', 'g');
  v_condominio INT;
  v_criado_por UUID;
  v_papel TEXT;
  v_ocorrencia public.ocorrencias%ROWTYPE;
  v_ultimo public.eventos_ocorrencia%ROWTYPE;
  v_tem_ultimo BOOLEAN;
  v_penultimo_id INT;
  v_anterior TEXT;
  v_alterado BOOLEAN := FALSE;
BEGIN
  SELECT o.condominio_id, o.criado_por INTO v_condominio, v_criado_por
  FROM public.ocorrencias o WHERE o.id = v_id;
  SELECT v.papel INTO v_papel
  FROM public.vinculos v WHERE v.usuario_id = v_autor AND v.condominio_id = v_condominio;

  IF v_condominio IS NULL OR v_papel IS NULL OR NOT public.conta_ativa() THEN
    RAISE EXCEPTION 'Ocorrência % não encontrada.', p_numero USING ERRCODE = 'P0002';
  END IF;
  IF v_papel <> 'sindico' THEN
    IF v_papel = 'morador' AND v_criado_por = v_autor THEN
      RAISE EXCEPTION 'Só o síndico do condomínio revisa a prioridade.' USING ERRCODE = '42501';
    END IF;
    RAISE EXCEPTION 'Ocorrência % não encontrada.', p_numero USING ERRCODE = 'P0002';
  END IF;

  IF p_nivel IS NULL OR p_nivel NOT IN ('urgente', 'alta', 'media', 'baixa') THEN
    RAISE EXCEPTION 'Escolha uma prioridade válida.' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF v_justificativa IS NULL OR v_justificativa = '' THEN
    RAISE EXCEPTION 'Informe a justificativa.' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF char_length(v_justificativa) > 1000 THEN
    RAISE EXCEPTION 'Use no máximo 1000 caracteres.' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF p_versao IS NOT NULL AND p_versao <= 0 THEN
    RAISE EXCEPTION 'Informe a versão atual da prioridade, ou null se ainda não houve decisão.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;

  SELECT * INTO v_ocorrencia FROM public.ocorrencias o WHERE o.id = v_id FOR UPDATE;

  IF v_ocorrencia.status NOT IN ('registrada', 'em_andamento')
     OR EXISTS (SELECT 1 FROM public.incidente_ocorrencias io WHERE io.ocorrencia_id = v_id) THEN
    RAISE EXCEPTION 'A prioridade desta ocorrência não pode ser revisada.'
      USING ERRCODE = 'object_not_in_prerequisite_state';
  END IF;

  SELECT * INTO v_ultimo
  FROM public.eventos_ocorrencia e
  WHERE e.ocorrencia_id = v_id AND e.tipo = 'prioridade'
  ORDER BY e.criado_em DESC, e.id DESC
  LIMIT 1;
  v_tem_ultimo := FOUND;

  IF v_tem_ultimo THEN
    SELECT e.id INTO v_penultimo_id
    FROM public.eventos_ocorrencia e
    WHERE e.ocorrencia_id = v_id AND e.tipo = 'prioridade'
    ORDER BY e.criado_em DESC, e.id DESC
    OFFSET 1 LIMIT 1;
  END IF;

  IF v_tem_ultimo
     AND v_ultimo.autor_id = v_autor
     AND v_ultimo.prioridade_nova = p_nivel
     AND v_ultimo.nota = v_justificativa
     AND v_penultimo_id IS NOT DISTINCT FROM p_versao THEN
    v_alterado := FALSE;
  ELSIF (CASE WHEN v_tem_ultimo THEN v_ultimo.id END) IS DISTINCT FROM p_versao THEN
    RAISE EXCEPTION 'A prioridade foi alterada. Atualize e revise de novo.' USING ERRCODE = 'unique_violation';
  ELSIF v_tem_ultimo AND v_ultimo.prioridade_nova = p_nivel THEN
    v_alterado := FALSE;
  ELSE
    IF v_tem_ultimo THEN
      v_anterior := v_ultimo.prioridade_nova;
    ELSIF v_ocorrencia.sugestao_prioridade IN ('urgente', 'alta', 'media', 'baixa')
          AND v_ocorrencia.prioridade_base = public.base_do_relato(v_id) THEN
      v_anterior := v_ocorrencia.sugestao_prioridade;
    ELSE
      v_anterior := NULL;
    END IF;

    INSERT INTO public.eventos_ocorrencia (
      ocorrencia_id, tipo, autor_id, nota, prioridade_anterior, prioridade_nova)
    VALUES (v_id, 'prioridade', v_autor, v_justificativa, v_anterior, p_nivel);
    v_alterado := TRUE;
  END IF;

  RETURN QUERY
  SELECT public.formatar_numero(v_id),
         v_alterado,
         pv.sugestao_prioridade,
         pv.prioridade_motivo,
         pv.prioridade_desatualizada,
         pv.prioridade_vigente,
         pv.prioridade_origem,
         pv.decisao,
         pv.versao,
         h.historico
  FROM public.prioridade_vigente_da_ocorrencia(v_id) pv
  LEFT JOIN public.historico_da_ocorrencia(v_id) h ON TRUE;
END;
$$;
REVOKE EXECUTE ON FUNCTION revisar_prioridade(TEXT, TEXT, TEXT, INT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION revisar_prioridade(TEXT, TEXT, TEXT, INT) TO authenticated;
