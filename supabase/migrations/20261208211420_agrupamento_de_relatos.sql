-- ORB-91: agrupamento de relatos em incidente (PR 1: banco, sem IA). Uma sugestão pendente junta relatos abertos do
-- mesmo condomínio; o síndico confirma (nasce o incidente) ou rejeita, sempre com a base que viu. Leitura só para o
-- síndico do condomínio com a conta ativa; escrita só pelas funções. A fila ganha o incidente_id de cada relato.

-- 1. Chaves compostas: (id, condominio_id) único em ocorrencias, para os vínculos não misturarem condomínios.
ALTER TABLE ocorrencias ADD CONSTRAINT ocorrencias_id_condominio_id_key UNIQUE (id, condominio_id);

-- 2. A sugestão. A decidida guarda a base usada na decisão: depois de confirmar, a base atual muda (o vínculo ao
-- incidente entra nela), e é a base guardada que reconhece a repetição.
CREATE TABLE sugestoes_agrupamento (
  id SERIAL PRIMARY KEY,
  condominio_id INT NOT NULL REFERENCES condominios (id) ON DELETE RESTRICT,
  estado TEXT NOT NULL DEFAULT 'pendente' CHECK (estado IN ('pendente', 'confirmada', 'rejeitada')),
  titulo TEXT NOT NULL CHECK (titulo !~ '^\s|\s$' AND char_length(titulo) BETWEEN 1 AND 80),
  motivo TEXT NOT NULL CHECK (motivo !~ '^\s|\s$' AND char_length(motivo) BETWEEN 1 AND 500),
  base_decidida TEXT,
  decidida_por UUID REFERENCES auth.users (id) ON DELETE SET NULL,
  decidida_em TIMESTAMPTZ,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (id, condominio_id),
  CONSTRAINT sugestoes_agrupamento_decisao CHECK (
    (estado = 'pendente') = (base_decidida IS NULL) AND (estado = 'pendente') = (decidida_em IS NULL))
);

-- pendente acompanha o estado da sugestão, para o índice único: um relato em no máximo uma sugestão pendente.
CREATE TABLE sugestao_agrupamento_ocorrencias (
  sugestao_id INT NOT NULL,
  ocorrencia_id INT NOT NULL,
  condominio_id INT NOT NULL,
  pendente BOOLEAN NOT NULL DEFAULT TRUE,
  PRIMARY KEY (sugestao_id, ocorrencia_id),
  FOREIGN KEY (sugestao_id, condominio_id) REFERENCES sugestoes_agrupamento (id, condominio_id) ON DELETE RESTRICT,
  FOREIGN KEY (ocorrencia_id, condominio_id) REFERENCES ocorrencias (id, condominio_id) ON DELETE RESTRICT
);
CREATE UNIQUE INDEX idx_sugestao_agrupamento_uma_pendente ON sugestao_agrupamento_ocorrencias (ocorrencia_id)
  WHERE pendente;

-- 3. O incidente, sem coluna de estado: desfazer não faz parte desta entrega, então todo incidente é ativo.
-- Um vínculo por relato (UNIQUE): em vez de ocorrencias.incidente_id, que o morador leria pelo PostgREST.
CREATE TABLE incidentes (
  id SERIAL PRIMARY KEY,
  condominio_id INT NOT NULL,
  sugestao_id INT NOT NULL UNIQUE,
  titulo TEXT NOT NULL CHECK (titulo !~ '^\s|\s$' AND char_length(titulo) BETWEEN 1 AND 80),
  motivo TEXT NOT NULL CHECK (motivo !~ '^\s|\s$' AND char_length(motivo) BETWEEN 1 AND 500),
  confirmado_por UUID REFERENCES auth.users (id) ON DELETE SET NULL,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (id, condominio_id),
  FOREIGN KEY (sugestao_id, condominio_id) REFERENCES sugestoes_agrupamento (id, condominio_id) ON DELETE RESTRICT
);

CREATE TABLE incidente_ocorrencias (
  incidente_id INT NOT NULL,
  ocorrencia_id INT NOT NULL UNIQUE,
  condominio_id INT NOT NULL,
  PRIMARY KEY (incidente_id, ocorrencia_id),
  FOREIGN KEY (incidente_id, condominio_id) REFERENCES incidentes (id, condominio_id) ON DELETE RESTRICT,
  FOREIGN KEY (ocorrencia_id, condominio_id) REFERENCES ocorrencias (id, condominio_id) ON DELETE RESTRICT
);

-- 4. Leitura só para o síndico do condomínio (a política "vinculos: conta ativa" esconde quem está bloqueado);
-- nenhuma escrita direta.
ALTER TABLE sugestoes_agrupamento ENABLE ROW LEVEL SECURITY;
ALTER TABLE sugestao_agrupamento_ocorrencias ENABLE ROW LEVEL SECURITY;
ALTER TABLE incidentes ENABLE ROW LEVEL SECURITY;
ALTER TABLE incidente_ocorrencias ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON sugestoes_agrupamento, sugestao_agrupamento_ocorrencias, incidentes, incidente_ocorrencias
  FROM anon, authenticated;
GRANT SELECT ON sugestoes_agrupamento, sugestao_agrupamento_ocorrencias, incidentes, incidente_ocorrencias
  TO authenticated;

CREATE POLICY "sugestoes_agrupamento: sindico le" ON sugestoes_agrupamento
  FOR SELECT TO authenticated
  USING (condominio_id IN (
    SELECT v.condominio_id FROM vinculos v WHERE v.usuario_id = (SELECT auth.uid()) AND v.papel = 'sindico'));
CREATE POLICY "sugestao_agrupamento_ocorrencias: sindico le" ON sugestao_agrupamento_ocorrencias
  FOR SELECT TO authenticated
  USING (condominio_id IN (
    SELECT v.condominio_id FROM vinculos v WHERE v.usuario_id = (SELECT auth.uid()) AND v.papel = 'sindico'));
CREATE POLICY "incidentes: sindico le" ON incidentes
  FOR SELECT TO authenticated
  USING (condominio_id IN (
    SELECT v.condominio_id FROM vinculos v WHERE v.usuario_id = (SELECT auth.uid()) AND v.papel = 'sindico'));
CREATE POLICY "incidente_ocorrencias: sindico le" ON incidente_ocorrencias
  FOR SELECT TO authenticated
  USING (condominio_id IN (
    SELECT v.condominio_id FROM vinculos v WHERE v.usuario_id = (SELECT auth.uid()) AND v.papel = 'sindico'));

-- 5. A fila ganha o incidente_id no fim (parte da versão de 20261207061215). O filtro dos relatos agrupados fica no
-- GET /ocorrencias do síndico, não aqui: o detalhe, a categoria e a prioridade leem por esta view. Pela RLS de
-- incidente_ocorrencias, o morador recebe sempre nulo.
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
  io.incidente_id
FROM ocorrencias o
JOIN condominios c ON c.id = o.condominio_id
LEFT JOIN categorias cat ON cat.slug = o.categoria
LEFT JOIN categorias sug ON sug.slug = o.sugestao_categoria
LEFT JOIN incidente_ocorrencias io ON io.ocorrencia_id = o.id;

-- 6. Funções de apoio, sem SECURITY DEFINER: leem pela RLS de quem chama, ou como o dono quando uma função
-- SECURITY DEFINER as chama.
-- Quem chama é síndico do condomínio, com a conta ativa?
CREATE FUNCTION sindico_ativo_do_condominio(p_condominio_id INT) RETURNS BOOLEAN
LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.vinculos v
    WHERE v.usuario_id = auth.uid() AND v.condominio_id = p_condominio_id AND v.papel = 'sindico')
  AND public.conta_ativa()
$$;

-- Os relatos no formato do contrato, do mais antigo ao mais novo.
CREATE FUNCTION relatos_agrupados(p_ids INT[]) RETURNS JSONB
LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
           'numero', public.formatar_numero(o.id), 'local', o.local, 'resumo', LEFT(o.descricao, 120),
           'status', o.status, 'criado_em', o.criado_em) ORDER BY o.criado_em, o.id), '[]'::jsonb)
  FROM public.ocorrencias o
  WHERE o.id = ANY (p_ids)
$$;

-- A base, calculada na hora: o id, o status, o incidente e o base_do_relato de cada relato, em ordem de id.
CREATE FUNCTION base_da_sugestao(p_sugestao_id INT) RETURNS TEXT
LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT md5(COALESCE(jsonb_agg(jsonb_build_array(o.id, o.status, io.incidente_id, public.base_do_relato(o.id))
                                ORDER BY o.id), '[]'::jsonb)::text)
  FROM public.sugestao_agrupamento_ocorrencias so
  JOIN public.ocorrencias o ON o.id = so.ocorrencia_id
  LEFT JOIN public.incidente_ocorrencias io ON io.ocorrencia_id = o.id
  WHERE so.sugestao_id = p_sugestao_id
$$;

-- 7. Registrar (a IA chama pelo PR 2). Pelo menos 2 relatos, do condomínio, abertos e fora de incidente.
-- Não toca nenhuma pendente: nasce uma. Toca uma: ela cresce (entram os relatos novos, e o título e o motivo mudam);
-- sem relato novo, nada muda. Toca duas ou mais: nada muda, porque não juntamos sugestões.
-- Trava as pendentes tocadas e depois os relatos, em ordem de id, e confere de novo: se algo mudou no meio
-- (outra sugestão nasceu, um relato foi agrupado ou fechado), 23505 sem gravar, e a próxima análise tenta de novo.
-- Erros: 42501 = não é síndico ativo do condomínio; 22023 = dados inválidos; 23505 = mudou no meio.
CREATE FUNCTION registrar_sugestao_agrupamento(p_condominio_id INT, p_numeros TEXT[], p_titulo TEXT, p_motivo TEXT)
RETURNS TABLE (sugestao_id INT, alterado BOOLEAN)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
#variable_conflict use_column
DECLARE
  v_titulo TEXT := regexp_replace(p_titulo, '^\s+|\s+$', '', 'g');
  v_motivo TEXT := regexp_replace(p_motivo, '^\s+|\s+$', '', 'g');
  v_ids INT[];
  v_tocadas INT[];
  v_sugestao INT;
  v_novos INT[];
BEGIN
  IF NOT public.sindico_ativo_do_condominio(p_condominio_id) THEN
    RAISE EXCEPTION 'Só o síndico do condomínio acessa o agrupamento de relatos.' USING ERRCODE = '42501';
  END IF;
  IF v_titulo IS NULL OR v_titulo = '' THEN
    RAISE EXCEPTION 'Informe o título.' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF char_length(v_titulo) > 80 THEN
    RAISE EXCEPTION 'Use no máximo 80 caracteres no título.' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF v_motivo IS NULL OR v_motivo = '' THEN
    RAISE EXCEPTION 'Informe o motivo.' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF char_length(v_motivo) > 500 THEN
    RAISE EXCEPTION 'Use no máximo 500 caracteres no motivo.' USING ERRCODE = 'invalid_parameter_value';
  END IF;

  -- o mesmo número repetido conta uma vez; número fora do formato vira nulo e é recusado abaixo
  SELECT array_agg(DISTINCT public.id_do_numero(n)) INTO v_ids FROM unnest(p_numeros) AS n;
  IF COALESCE(cardinality(v_ids), 0) < 2 THEN
    RAISE EXCEPTION 'Agrupe pelo menos 2 relatos.' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF (SELECT count(*) FROM public.ocorrencias o
      WHERE o.id = ANY (v_ids) AND o.condominio_id = p_condominio_id AND o.status IN ('registrada', 'em_andamento')
        AND NOT EXISTS (SELECT 1 FROM public.incidente_ocorrencias io WHERE io.ocorrencia_id = o.id))
     <> cardinality(v_ids) THEN
    RAISE EXCEPTION 'Os relatos precisam ser abertos, deste condomínio e fora de incidente.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;

  SELECT array_agg(DISTINCT so.sugestao_id) INTO v_tocadas
  FROM public.sugestao_agrupamento_ocorrencias so
  WHERE so.pendente AND so.ocorrencia_id = ANY (v_ids);
  IF cardinality(v_tocadas) > 1 THEN
    RETURN QUERY SELECT NULL::INT, FALSE;
    RETURN;
  END IF;

  -- a ordem das travas é a de confirmar e rejeitar: a sugestão, depois os relatos
  PERFORM 1 FROM public.sugestoes_agrupamento s WHERE s.id = ANY (v_tocadas) ORDER BY s.id FOR UPDATE;
  PERFORM 1 FROM public.ocorrencias o WHERE o.id = ANY (v_ids) ORDER BY o.id FOR UPDATE;

  IF (SELECT count(*) FROM public.ocorrencias o
      WHERE o.id = ANY (v_ids) AND o.status IN ('registrada', 'em_andamento')
        AND NOT EXISTS (SELECT 1 FROM public.incidente_ocorrencias io WHERE io.ocorrencia_id = o.id))
     <> cardinality(v_ids)
     OR (SELECT array_agg(DISTINCT so.sugestao_id) FROM public.sugestao_agrupamento_ocorrencias so
         WHERE so.pendente AND so.ocorrencia_id = ANY (v_ids)) IS DISTINCT FROM v_tocadas THEN
    RAISE EXCEPTION 'As sugestões mudaram. Tente de novo.' USING ERRCODE = 'unique_violation';
  END IF;

  IF v_tocadas IS NULL THEN
    INSERT INTO public.sugestoes_agrupamento (condominio_id, titulo, motivo)
    VALUES (p_condominio_id, v_titulo, v_motivo)
    RETURNING id INTO v_sugestao;
    INSERT INTO public.sugestao_agrupamento_ocorrencias (sugestao_id, ocorrencia_id, condominio_id)
    SELECT v_sugestao, i, p_condominio_id FROM unnest(v_ids) AS i;
    RETURN QUERY SELECT v_sugestao, TRUE;
    RETURN;
  END IF;

  v_sugestao := v_tocadas[1];
  SELECT array_agg(i) INTO v_novos FROM unnest(v_ids) AS i
  WHERE NOT EXISTS (SELECT 1 FROM public.sugestao_agrupamento_ocorrencias so
                    WHERE so.sugestao_id = v_sugestao AND so.ocorrencia_id = i);
  IF v_novos IS NULL THEN
    RETURN QUERY SELECT v_sugestao, FALSE;
    RETURN;
  END IF;
  INSERT INTO public.sugestao_agrupamento_ocorrencias (sugestao_id, ocorrencia_id, condominio_id)
  SELECT v_sugestao, i, p_condominio_id FROM unnest(v_novos) AS i;
  UPDATE public.sugestoes_agrupamento s SET titulo = v_titulo, motivo = v_motivo WHERE s.id = v_sugestao;
  RETURN QUERY SELECT v_sugestao, TRUE;
END;
$$;

-- 8. Confirmar com a base que o síndico viu. Trava a sugestão e depois os relatos, em ordem de id.
-- A mesma base numa sugestão já confirmada devolve o mesmo incidente (alterado false). Base diferente, ou sugestão
-- já decidida de outro jeito, é conflito. O relato resolvido depois de entrar na sugestão vai junto: a base mudou,
-- e o síndico, que viu o status de cada relato, confirmou com a base nova.
-- Erros: 42501 = não é síndico ativo; 22023 = sem base; P0002 = sugestão de outro condomínio ou inexistente;
-- 23505 = a sugestão mudou.
CREATE FUNCTION confirmar_sugestao_agrupamento(p_condominio_id INT, p_sugestao_id INT, p_base TEXT)
RETURNS TABLE (alterado BOOLEAN, incidente JSONB)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
#variable_conflict use_column
DECLARE
  v_sugestao public.sugestoes_agrupamento;
  v_ids INT[];
  v_incidente INT;
  v_alterado BOOLEAN := FALSE;
BEGIN
  IF NOT public.sindico_ativo_do_condominio(p_condominio_id) THEN
    RAISE EXCEPTION 'Só o síndico do condomínio acessa o agrupamento de relatos.' USING ERRCODE = '42501';
  END IF;
  IF p_base IS NULL OR p_base = '' THEN
    RAISE EXCEPTION 'Informe a base da sugestão.' USING ERRCODE = 'invalid_parameter_value';
  END IF;

  SELECT * INTO v_sugestao FROM public.sugestoes_agrupamento s
  WHERE s.id = p_sugestao_id AND s.condominio_id = p_condominio_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Sugestão não encontrada.' USING ERRCODE = 'P0002';
  END IF;

  IF v_sugestao.estado = 'confirmada' AND v_sugestao.base_decidida = p_base THEN
    SELECT i.id INTO v_incidente FROM public.incidentes i WHERE i.sugestao_id = v_sugestao.id;
  ELSIF v_sugestao.estado <> 'pendente' THEN
    RAISE EXCEPTION 'A sugestão mudou. Atualize e revise de novo.' USING ERRCODE = 'unique_violation';
  ELSE
    SELECT array_agg(so.ocorrencia_id) INTO v_ids
    FROM public.sugestao_agrupamento_ocorrencias so WHERE so.sugestao_id = v_sugestao.id;
    PERFORM 1 FROM public.ocorrencias o WHERE o.id = ANY (v_ids) ORDER BY o.id FOR UPDATE;
    IF public.base_da_sugestao(v_sugestao.id) <> p_base THEN
      RAISE EXCEPTION 'A sugestão mudou. Atualize e revise de novo.' USING ERRCODE = 'unique_violation';
    END IF;

    INSERT INTO public.incidentes (condominio_id, sugestao_id, titulo, motivo, confirmado_por)
    VALUES (p_condominio_id, v_sugestao.id, v_sugestao.titulo, v_sugestao.motivo, auth.uid())
    RETURNING id INTO v_incidente;
    INSERT INTO public.incidente_ocorrencias (incidente_id, ocorrencia_id, condominio_id)
    SELECT v_incidente, i, p_condominio_id FROM unnest(v_ids) AS i;
    UPDATE public.sugestoes_agrupamento s
    SET estado = 'confirmada', base_decidida = p_base, decidida_por = auth.uid(), decidida_em = NOW()
    WHERE s.id = v_sugestao.id;
    UPDATE public.sugestao_agrupamento_ocorrencias so SET pendente = FALSE WHERE so.sugestao_id = v_sugestao.id;
    v_alterado := TRUE;
  END IF;

  RETURN QUERY
  SELECT v_alterado,
         jsonb_build_object(
           'id', i.id, 'titulo', i.titulo, 'motivo', i.motivo, 'criado_em', i.criado_em,
           'relatos', public.relatos_agrupados(ARRAY(
             SELECT io.ocorrencia_id FROM public.incidente_ocorrencias io WHERE io.incidente_id = i.id)))
  FROM public.incidentes i
  WHERE i.id = v_incidente;
END;
$$;

-- 9. Rejeitar com a base que o síndico viu: os relatos seguem separados e saem da pendência. Mesmas travas e erros
-- de confirmar; repetir com a mesma base não muda nada.
CREATE FUNCTION rejeitar_sugestao_agrupamento(p_condominio_id INT, p_sugestao_id INT, p_base TEXT)
RETURNS TABLE (id INT, estado TEXT, alterado BOOLEAN)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
#variable_conflict use_column
DECLARE
  v_sugestao public.sugestoes_agrupamento;
  v_ids INT[];
  v_alterado BOOLEAN := FALSE;
BEGIN
  IF NOT public.sindico_ativo_do_condominio(p_condominio_id) THEN
    RAISE EXCEPTION 'Só o síndico do condomínio acessa o agrupamento de relatos.' USING ERRCODE = '42501';
  END IF;
  IF p_base IS NULL OR p_base = '' THEN
    RAISE EXCEPTION 'Informe a base da sugestão.' USING ERRCODE = 'invalid_parameter_value';
  END IF;

  SELECT * INTO v_sugestao FROM public.sugestoes_agrupamento s
  WHERE s.id = p_sugestao_id AND s.condominio_id = p_condominio_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Sugestão não encontrada.' USING ERRCODE = 'P0002';
  END IF;

  IF v_sugestao.estado = 'rejeitada' AND v_sugestao.base_decidida = p_base THEN
    NULL;
  ELSIF v_sugestao.estado <> 'pendente' THEN
    RAISE EXCEPTION 'A sugestão mudou. Atualize e revise de novo.' USING ERRCODE = 'unique_violation';
  ELSE
    SELECT array_agg(so.ocorrencia_id) INTO v_ids
    FROM public.sugestao_agrupamento_ocorrencias so WHERE so.sugestao_id = v_sugestao.id;
    PERFORM 1 FROM public.ocorrencias o WHERE o.id = ANY (v_ids) ORDER BY o.id FOR UPDATE;
    IF public.base_da_sugestao(v_sugestao.id) <> p_base THEN
      RAISE EXCEPTION 'A sugestão mudou. Atualize e revise de novo.' USING ERRCODE = 'unique_violation';
    END IF;

    UPDATE public.sugestoes_agrupamento s
    SET estado = 'rejeitada', base_decidida = p_base, decidida_por = auth.uid(), decidida_em = NOW()
    WHERE s.id = v_sugestao.id;
    UPDATE public.sugestao_agrupamento_ocorrencias so SET pendente = FALSE WHERE so.sugestao_id = v_sugestao.id;
    v_alterado := TRUE;
  END IF;

  RETURN QUERY SELECT v_sugestao.id, 'rejeitada'::TEXT, v_alterado;
END;
$$;

-- 10. Leituras do síndico (42501 para os outros, inclusive condomínio que não existe), no máximo 20, as mais recentes.
-- As sugestões pendentes leem pela RLS; os incidentes precisam do nome de quem confirmou, que a RLS de perfis não
-- libera, por isso SECURITY DEFINER (nunca o telefone).
CREATE FUNCTION sugestoes_pendentes(p_condominio_id INT)
RETURNS TABLE (id INT, titulo TEXT, motivo TEXT, base TEXT, criado_em TIMESTAMPTZ, relatos JSONB)
LANGUAGE plpgsql STABLE SET search_path = '' AS $$
#variable_conflict use_column
BEGIN
  IF NOT public.sindico_ativo_do_condominio(p_condominio_id) THEN
    RAISE EXCEPTION 'Só o síndico do condomínio acessa o agrupamento de relatos.' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  SELECT s.id, s.titulo, s.motivo, public.base_da_sugestao(s.id), s.criado_em,
         public.relatos_agrupados(ARRAY(
           SELECT so.ocorrencia_id FROM public.sugestao_agrupamento_ocorrencias so WHERE so.sugestao_id = s.id))
  FROM public.sugestoes_agrupamento s
  WHERE s.condominio_id = p_condominio_id AND s.estado = 'pendente'
  ORDER BY s.criado_em DESC, s.id DESC
  LIMIT 20;
END;
$$;

CREATE FUNCTION incidentes_ativos(p_condominio_id INT)
RETURNS TABLE (id INT, titulo TEXT, motivo TEXT, criado_em TIMESTAMPTZ, confirmado_por JSONB, relatos JSONB)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
#variable_conflict use_column
BEGIN
  IF NOT public.sindico_ativo_do_condominio(p_condominio_id) THEN
    RAISE EXCEPTION 'Só o síndico do condomínio acessa o agrupamento de relatos.' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  SELECT i.id, i.titulo, i.motivo, i.criado_em,
         CASE WHEN i.confirmado_por IS NOT NULL
              THEN jsonb_build_object('usuario_id', i.confirmado_por, 'nome_completo', p.nome_completo) END,
         public.relatos_agrupados(ARRAY(
           SELECT io.ocorrencia_id FROM public.incidente_ocorrencias io WHERE io.incidente_id = i.id))
  FROM public.incidentes i
  LEFT JOIN public.perfis p ON p.id = i.confirmado_por
  WHERE i.condominio_id = p_condominio_id
  ORDER BY i.criado_em DESC, i.id DESC
  LIMIT 20;
END;
$$;

-- 11. Só quem está logado executa.
REVOKE EXECUTE ON FUNCTION sindico_ativo_do_condominio(INT), relatos_agrupados(INT[]), base_da_sugestao(INT),
  registrar_sugestao_agrupamento(INT, TEXT[], TEXT, TEXT), confirmar_sugestao_agrupamento(INT, INT, TEXT),
  rejeitar_sugestao_agrupamento(INT, INT, TEXT), sugestoes_pendentes(INT), incidentes_ativos(INT)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION sindico_ativo_do_condominio(INT), relatos_agrupados(INT[]), base_da_sugestao(INT),
  registrar_sugestao_agrupamento(INT, TEXT[], TEXT, TEXT), confirmar_sugestao_agrupamento(INT, INT, TEXT),
  rejeitar_sugestao_agrupamento(INT, INT, TEXT), sugestoes_pendentes(INT), incidentes_ativos(INT)
  TO authenticated;
