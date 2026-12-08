-- ORB-133: concluir a ocorrência e consultar o histórico. A conclusão é um evento de eventos_ocorrencia
-- (20261207061215_encaminhamento_de_ocorrencias.sql), com nota e sem responsável, e há uma só por ocorrência.

-- 1. Cada tipo com os seus campos: o encaminhamento tem responsável e não tem nota; a conclusão tem nota
-- (sem espaços nas pontas, de 1 a 1000 caracteres) e não tem responsável.
ALTER TABLE eventos_ocorrencia
  ADD COLUMN nota TEXT,
  ALTER COLUMN responsavel_id DROP NOT NULL,
  DROP CONSTRAINT eventos_ocorrencia_tipo_check,
  ADD CONSTRAINT eventos_ocorrencia_tipo_check CHECK (tipo IN ('encaminhamento', 'conclusao')),
  ADD CONSTRAINT eventos_ocorrencia_campos_do_tipo CHECK (
    (tipo = 'encaminhamento' AND responsavel_id IS NOT NULL AND nota IS NULL)
    OR (tipo = 'conclusao' AND responsavel_id IS NULL AND nota IS NOT NULL
        AND nota !~ '^\s|\s$' AND char_length(nota) BETWEEN 1 AND 1000));

-- 2. Uma conclusão por ocorrência, garantida pelo banco mesmo fora da função.
CREATE UNIQUE INDEX idx_eventos_ocorrencia_uma_conclusao ON eventos_ocorrencia (ocorrencia_id)
  WHERE tipo = 'conclusao';

-- 3. O histórico continua só de inserção, agora com a nota. Parte da versão de 20261207061215:
-- a única mudança aceita segue sendo o autor sumir (o SET NULL da chave).
CREATE OR REPLACE FUNCTION proteger_historico_ocorrencia() RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'O histórico da ocorrência não se apaga.' USING ERRCODE = 'restrict_violation';
  END IF;

  IF OLD.autor_id IS NOT NULL AND NEW.autor_id IS NULL
     AND (NEW.id, NEW.ocorrencia_id, NEW.tipo, NEW.responsavel_id, NEW.nota, NEW.criado_em)
         IS NOT DISTINCT FROM (OLD.id, OLD.ocorrencia_id, OLD.tipo, OLD.responsavel_id, OLD.nota, OLD.criado_em) THEN
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'O histórico da ocorrência não se altera.' USING ERRCODE = 'restrict_violation';
END;
$$ LANGUAGE plpgsql;

-- 4. O histórico para o detalhe do síndico: o registro primeiro (quem registrou, pela registro_da_ocorrencia do
-- ORB-120, e a data da ocorrência), depois os eventos por data e id, e a conclusão também à parte.
-- SECURITY DEFINER porque lê o histórico (sem acesso direto) e o nome de outras pessoas; nunca o telefone.
-- O acesso é o da registro_da_ocorrencia (síndico do condomínio e conta ativa): para os outros, nenhuma linha.
CREATE FUNCTION historico_da_ocorrencia(p_id INT)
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
                     ELSE '{}'::jsonb END AS item
      FROM public.eventos_ocorrencia e
      LEFT JOIN public.perfis a ON a.id = e.autor_id
      LEFT JOIN public.perfis rp ON rp.id = e.responsavel_id
      WHERE e.ocorrencia_id = o.id) i
  ) ev
  WHERE o.id = p_id
$$;
REVOKE EXECUTE ON FUNCTION historico_da_ocorrencia(INT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION historico_da_ocorrencia(INT) TO authenticated;

-- 5. Concluir, numa transação só. Não depende da RLS de ocorrencias: o responsável prestador não enxerga a linha.
-- Ordem: o acesso (sem revelar que o número existe); a nota; a linha travada (FOR UPDATE); a mesma pessoa com
-- a mesma nota não muda nada; outra conclusão, ou resolvida sem conclusão, é conflito.
-- Concluem: o síndico do condomínio e o responsável do último encaminhamento com vínculo no condomínio, os dois
-- com a conta ativa. Quem registrou e enxerga a ocorrência pela RLS (vínculo de morador ou síndico e conta ativa),
-- sem poder concluir: 42501. Qualquer outro caso, inclusive o responsável sem vínculo: P0002.
-- Erros: P0002 = não encontrada; 42501 = sem permissão; 22023 = nota vazia ou longa; 23505 = já concluída.
-- O histórico vem só para o síndico (historico_da_ocorrencia); para o responsável, nulo.
CREATE FUNCTION concluir_ocorrencia(p_numero TEXT, p_nota TEXT)
RETURNS TABLE (numero TEXT, status TEXT, conclusao JSONB, historico JSONB, alterado BOOLEAN)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_autor UUID := auth.uid();
  v_id INT := public.id_do_numero(p_numero);
  v_nota TEXT := regexp_replace(p_nota, '^\s+|\s+$', '', 'g');
  v_condominio INT;
  v_criado_por UUID;
  v_papel TEXT;
  v_responsavel UUID;
  v_status TEXT;
  v_conclusao public.eventos_ocorrencia;
  v_alterado BOOLEAN := FALSE;
BEGIN
  SELECT o.condominio_id, o.criado_por INTO v_condominio, v_criado_por FROM public.ocorrencias o WHERE o.id = v_id;
  SELECT v.papel INTO v_papel FROM public.vinculos v WHERE v.usuario_id = v_autor AND v.condominio_id = v_condominio;
  SELECT e.responsavel_id INTO v_responsavel FROM public.eventos_ocorrencia e
  WHERE e.ocorrencia_id = v_id AND e.tipo = 'encaminhamento'
  ORDER BY e.criado_em DESC, e.id DESC
  LIMIT 1;

  IF v_condominio IS NULL OR v_papel IS NULL OR NOT public.conta_ativa() THEN
    RAISE EXCEPTION 'Ocorrência % não encontrada.', p_numero USING ERRCODE = 'P0002';
  END IF;
  IF v_papel <> 'sindico' AND v_responsavel IS DISTINCT FROM v_autor THEN
    IF v_criado_por = v_autor AND v_papel = 'morador' THEN
      RAISE EXCEPTION 'Só o síndico ou o responsável concluem a ocorrência.' USING ERRCODE = '42501';
    END IF;
    RAISE EXCEPTION 'Ocorrência % não encontrada.', p_numero USING ERRCODE = 'P0002';
  END IF;

  IF v_nota IS NULL OR v_nota = '' THEN
    RAISE EXCEPTION 'Descreva o que foi feito.' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF char_length(v_nota) > 1000 THEN
    RAISE EXCEPTION 'Use no máximo 1000 caracteres.' USING ERRCODE = 'invalid_parameter_value';
  END IF;

  -- dois pedidos ao mesmo tempo: o segundo espera aqui e já lê a conclusão do primeiro.
  -- O responsável foi lido antes da trava porque hoje ele não muda (ORB-116: encaminhar não tem volta).
  -- Quando existir a troca de responsável, reler o responsável aqui, depois do FOR UPDATE.
  SELECT o.status INTO v_status FROM public.ocorrencias o WHERE o.id = v_id FOR UPDATE;
  SELECT * INTO v_conclusao FROM public.eventos_ocorrencia e WHERE e.ocorrencia_id = v_id AND e.tipo = 'conclusao';

  IF FOUND THEN
    IF v_conclusao.autor_id IS DISTINCT FROM v_autor OR v_conclusao.nota <> v_nota THEN
      RAISE EXCEPTION 'Esta ocorrência já foi concluída. Atualize e tente de novo.' USING ERRCODE = 'unique_violation';
    END IF;
  ELSIF v_status = 'resolvida' THEN
    RAISE EXCEPTION 'Esta ocorrência já foi concluída. Atualize e tente de novo.' USING ERRCODE = 'unique_violation';
  ELSE
    UPDATE public.ocorrencias o SET status = 'resolvida' WHERE o.id = v_id;
    INSERT INTO public.eventos_ocorrencia (ocorrencia_id, tipo, autor_id, nota)
    VALUES (v_id, 'conclusao', v_autor, v_nota)
    RETURNING * INTO v_conclusao;
    v_alterado := TRUE;
  END IF;

  RETURN QUERY
  SELECT public.formatar_numero(v_id), 'resolvida'::text,
         jsonb_build_object(
           'nota', v_conclusao.nota,
           'autor', jsonb_build_object('usuario_id', v_conclusao.autor_id, 'nome_completo', p.nome_completo),
           'criado_em', v_conclusao.criado_em),
         h.historico, v_alterado
  FROM (SELECT 1) um
  LEFT JOIN public.perfis p ON p.id = v_conclusao.autor_id
  LEFT JOIN public.historico_da_ocorrencia(v_id) h ON TRUE;
END;
$$;
REVOKE EXECUTE ON FUNCTION concluir_ocorrencia(TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION concluir_ocorrencia(TEXT, TEXT) TO authenticated;
