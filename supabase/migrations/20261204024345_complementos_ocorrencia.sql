-- ORB-83: perguntas e respostas complementares vinculadas à ocorrência, separadas da descrição.
-- A descrição original continua em ocorrencias.descricao (até 2000 caracteres). Cada ocorrência aceita
-- no máximo 2 pares (ordem 1 e 2), com pergunta de até 160 caracteres e resposta de até 500 caracteres.

-- 1. Tabela de complementos da ocorrência
CREATE TABLE complementos_ocorrencia (
  id SERIAL PRIMARY KEY,
  ocorrencia_id INT NOT NULL REFERENCES ocorrencias (id) ON DELETE CASCADE,
  ordem SMALLINT NOT NULL CHECK (ordem IN (1, 2)),
  pergunta VARCHAR(160) NOT NULL CHECK (length(btrim(pergunta, E' \t\n\r\f\v')) > 0),
  resposta VARCHAR(500) NOT NULL CHECK (length(btrim(resposta, E' \t\n\r\f\v')) > 0),
  criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (ocorrencia_id, ordem)
);

-- 2. Acesso por RLS e privilégios mínimos (imutável após gravação)
ALTER TABLE complementos_ocorrencia ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON complementos_ocorrencia FROM anon, authenticated;
GRANT SELECT, INSERT (ocorrencia_id, ordem, pergunta, resposta) ON complementos_ocorrencia TO authenticated;
REVOKE ALL ON SEQUENCE complementos_ocorrencia_id_seq FROM PUBLIC, anon;
GRANT USAGE ON SEQUENCE complementos_ocorrencia_id_seq TO authenticated;

CREATE POLICY "complementos_ocorrencia: ver os das minhas ocorrencias" ON complementos_ocorrencia
  FOR SELECT TO authenticated
  USING (ocorrencia_id IN (SELECT o.id FROM ocorrencias o));

CREATE POLICY "complementos_ocorrencia: registrar na minha ocorrencia" ON complementos_ocorrencia
  FOR INSERT TO authenticated
  WITH CHECK (
    ocorrencia_id IN (
      SELECT o.id FROM ocorrencias o
      WHERE o.criado_por = (SELECT auth.uid())
        AND o.status = 'registrada'
        AND o.criado_em = now()
    )
  );

-- 3. Substitui a assinatura de 6 argumentos de registrar_ocorrencia para evitar sobrecarga no PostgREST e no SQL.
DROP FUNCTION registrar_ocorrencia(INT, TEXT, TEXT, TEXT, TEXT, UUID);

CREATE FUNCTION registrar_ocorrencia(
  p_condominio_id INT,
  p_local TEXT,
  p_descricao TEXT,
  p_categoria TEXT DEFAULT 'outros',
  p_origem TEXT DEFAULT 'formulario',
  p_id_solicitacao UUID DEFAULT gen_random_uuid(),
  p_complementos JSONB DEFAULT NULL
) RETURNS TABLE (numero TEXT, ja_existia BOOLEAN)
LANGUAGE plpgsql AS $$
DECLARE
  v_id INT;
  v_condominio INT;
  v_item RECORD;
  v_pergunta TEXT;
  v_resposta TEXT;
BEGIN
  IF p_categoria IS NOT NULL AND NOT EXISTS (SELECT 1 FROM categorias c WHERE c.slug = p_categoria) THEN
    RAISE EXCEPTION 'A categoria "%" não existe no catálogo.', p_categoria USING ERRCODE = '23503';
  END IF;

  IF p_complementos IS NOT NULL THEN
    IF jsonb_typeof(p_complementos) IS DISTINCT FROM 'array' THEN
      RAISE EXCEPTION 'Os complementos precisam ser uma lista JSON.' USING ERRCODE = '23514';
    END IF;
    IF jsonb_array_length(p_complementos) > 2 THEN
      RAISE EXCEPTION 'São aceitos no máximo 2 complementos.' USING ERRCODE = '23514';
    END IF;
    FOR v_item IN SELECT valor FROM jsonb_array_elements(p_complementos) AS t(valor) LOOP
      IF jsonb_typeof(v_item.valor) IS DISTINCT FROM 'object'
         OR jsonb_typeof(v_item.valor -> 'pergunta') IS DISTINCT FROM 'string'
         OR jsonb_typeof(v_item.valor -> 'resposta') IS DISTINCT FROM 'string' THEN
        RAISE EXCEPTION 'Cada complemento precisa de pergunta e resposta em texto.' USING ERRCODE = '23514';
      END IF;
      v_pergunta := btrim(v_item.valor ->> 'pergunta', E' \t\n\r\f\v');
      v_resposta := btrim(v_item.valor ->> 'resposta', E' \t\n\r\f\v');
      IF length(v_pergunta) = 0 OR length(v_pergunta) > 160
         OR length(v_resposta) = 0 OR length(v_resposta) > 500 THEN
        RAISE EXCEPTION 'Complemento fora dos limites permitidos.' USING ERRCODE = '23514';
      END IF;
    END LOOP;
  END IF;

  -- envio repetido: devolve o número que já existe, se for do mesmo condomínio, sem alterar complementos
  SELECT o.id, o.condominio_id INTO v_id, v_condominio
  FROM ocorrencias o WHERE o.id_solicitacao = p_id_solicitacao;
  IF v_id IS NOT NULL THEN
    IF v_condominio <> p_condominio_id THEN
      RAISE EXCEPTION 'Sua conta não tem acesso a este condomínio.' USING ERRCODE = '42501';
    END IF;
    RETURN QUERY SELECT formatar_numero(v_id), TRUE;
    RETURN;
  END IF;

  INSERT INTO ocorrencias (condominio_id, local, descricao, origem, id_solicitacao)
  VALUES (p_condominio_id, trim(p_local), trim(p_descricao),
          COALESCE(p_origem, 'formulario'), p_id_solicitacao)
  ON CONFLICT (id_solicitacao) DO NOTHING
  RETURNING id INTO v_id;

  IF v_id IS NOT NULL THEN
    IF p_complementos IS NOT NULL AND jsonb_array_length(p_complementos) > 0 THEN
      INSERT INTO complementos_ocorrencia (ocorrencia_id, ordem, pergunta, resposta)
      SELECT v_id, t.ord::smallint, btrim(t.valor ->> 'pergunta', E' \t\n\r\f\v'), btrim(t.valor ->> 'resposta', E' \t\n\r\f\v')
      FROM jsonb_array_elements(p_complementos) WITH ORDINALITY AS t(valor, ord);
    END IF;
    RETURN QUERY SELECT formatar_numero(v_id), FALSE;
    RETURN;
  END IF;

  -- dois envios iguais chegaram ao mesmo tempo: o outro gravou primeiro
  SELECT o.id, o.condominio_id INTO v_id, v_condominio
  FROM ocorrencias o WHERE o.id_solicitacao = p_id_solicitacao;
  -- identificador de um registro que esta conta não enxerga: não volta nada (409 na API)
  IF v_id IS NULL THEN
    RETURN;
  END IF;
  IF v_condominio <> p_condominio_id THEN
    RAISE EXCEPTION 'Sua conta não tem acesso a este condomínio.' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY SELECT formatar_numero(v_id), TRUE;
END;
$$;

REVOKE EXECUTE ON FUNCTION registrar_ocorrencia(INT, TEXT, TEXT, TEXT, TEXT, UUID, JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION registrar_ocorrencia(INT, TEXT, TEXT, TEXT, TEXT, UUID, JSONB) TO authenticated;
