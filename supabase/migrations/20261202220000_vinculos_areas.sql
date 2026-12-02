-- ORB-60: áreas do catálogo (ORB-55) associadas ao vínculo da pessoa com o condomínio.
-- Quem tem pelo menos uma área ativa no vínculo é elegível a responsável daquele condomínio, em qualquer papel
-- e mesmo com a conta bloqueada. A associação não muda o papel de acesso do vínculo.
-- A equipe grava por SQL; a API lê pela função pessoas_elegiveis. Nenhuma leitura nem escrita direta pela API.

CREATE TABLE vinculos_areas (
  usuario_id UUID NOT NULL,
  condominio_id INT NOT NULL,
  area_id INT NOT NULL REFERENCES areas_atendimento (id) ON DELETE RESTRICT,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (usuario_id, condominio_id, area_id),
  FOREIGN KEY (usuario_id, condominio_id) REFERENCES vinculos (usuario_id, condominio_id) ON DELETE CASCADE
);
CREATE INDEX idx_vinculos_areas_condominio ON vinculos_areas (condominio_id);
ALTER TABLE vinculos_areas ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON vinculos_areas FROM anon, authenticated;

-- Área inativa não recebe associação nova: a chave estrangeira não vê o "ativo", então a conferência é aqui
-- (o mesmo desenho de impedir_area_inativa, do ORB-55, com a mensagem desta tabela).
CREATE FUNCTION impedir_area_inativa_no_vinculo() RETURNS TRIGGER AS $$
DECLARE
  v_nome VARCHAR(60);
BEGIN
  -- reenviar a mesma área não é associação nova
  IF TG_OP = 'UPDATE' AND NEW.area_id = OLD.area_id THEN
    RETURN NEW;
  END IF;
  SELECT a.nome INTO v_nome FROM areas_atendimento a WHERE a.id = NEW.area_id AND NOT a.ativo;
  IF FOUND THEN
    RAISE EXCEPTION 'A área "%" está inativa e não aceita associações.', v_nome
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_vinculos_areas_area_ativa
  BEFORE INSERT OR UPDATE OF area_id ON vinculos_areas
  FOR EACH ROW EXECUTE FUNCTION impedir_area_inativa_no_vinculo();
