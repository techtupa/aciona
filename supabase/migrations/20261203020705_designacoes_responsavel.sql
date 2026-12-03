-- ORB-57: quem é o responsável de uma área em um condomínio, com histórico.
-- vinculos_areas (ORB-60) diz quem PODE atender; esta tabela diz quem É o responsável: um por área e condomínio,
-- com início, fim e quem alterou. Trocar ou desassociar fecha a linha e, se for o caso, abre outra; nada se apaga.
-- A API não lê nem grava aqui: as funções do banco (próximos passos do ORB-57) fazem a leitura e a escrita.

CREATE TABLE designacoes_responsavel (
  id SERIAL PRIMARY KEY,
  condominio_id INT NOT NULL REFERENCES condominios (id) ON DELETE RESTRICT,
  area_id INT NOT NULL REFERENCES areas_atendimento (id) ON DELETE RESTRICT,
  -- sem chave para vinculos: apagar o vínculo (CASCADE) levaria o histórico junto. A elegibilidade é conferida
  -- ao gravar (pessoa_elegivel_na_area), e quem perde a área tem a designação encerrada.
  -- RESTRICT: quem já foi designado não se apaga do Auth sem decisão da equipe sobre o histórico.
  usuario_id UUID NOT NULL REFERENCES auth.users (id) ON DELETE RESTRICT,
  inicio_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  designado_por UUID REFERENCES auth.users (id) ON DELETE SET NULL,
  fim_em TIMESTAMPTZ,
  fim_motivo VARCHAR(20) CHECK (fim_motivo IN ('substituida', 'desassociada', 'perdeu_area')),
  encerrado_por UUID REFERENCES auth.users (id) ON DELETE SET NULL,
  CONSTRAINT designacoes_fim_coerente CHECK ((fim_em IS NULL) = (fim_motivo IS NULL)),
  CONSTRAINT designacoes_fim_depois_do_inicio CHECK (fim_em IS NULL OR fim_em >= inicio_em),
  CONSTRAINT designacoes_encerrador_so_se_encerrada CHECK (encerrado_por IS NULL OR fim_em IS NOT NULL)
);

-- no máximo um responsável aberto por condomínio e área: é o que impede a duplicidade, mesmo com dois pedidos juntos
CREATE UNIQUE INDEX ux_designacoes_responsavel_aberta
  ON designacoes_responsavel (condominio_id, area_id) WHERE fim_em IS NULL;
CREATE INDEX idx_designacoes_responsavel_historico
  ON designacoes_responsavel (condominio_id, area_id, inicio_em DESC);
CREATE INDEX idx_designacoes_responsavel_usuario ON designacoes_responsavel (usuario_id);

ALTER TABLE designacoes_responsavel ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON designacoes_responsavel FROM anon, authenticated;

-- O histórico não se apaga nem se reescreve. Só se muda uma linha para fechá-la (fim, motivo e quem encerrou),
-- ou para tirar o nome de quem o Auth apagou (as chaves SET NULL de designado_por e encerrado_por).
-- Vale para qualquer papel do banco, não só para a API.
CREATE FUNCTION proteger_historico_designacoes() RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'O histórico de responsáveis não se apaga.' USING ERRCODE = 'restrict_violation';
  END IF;

  IF (NEW.id, NEW.condominio_id, NEW.area_id, NEW.usuario_id, NEW.inicio_em)
     IS DISTINCT FROM (OLD.id, OLD.condominio_id, OLD.area_id, OLD.usuario_id, OLD.inicio_em) THEN
    RAISE EXCEPTION 'Uma designação não muda de condomínio, área, pessoa nem início.' USING ERRCODE = 'restrict_violation';
  END IF;

  IF OLD.fim_em IS NOT NULL AND (NEW.fim_em, NEW.fim_motivo) IS DISTINCT FROM (OLD.fim_em, OLD.fim_motivo) THEN
    RAISE EXCEPTION 'Uma designação encerrada não se altera.' USING ERRCODE = 'restrict_violation';
  END IF;

  -- quem designou só pode sumir (conta apagada); quem encerrou só entra no ato de encerrar
  IF NEW.designado_por IS NOT NULL AND NEW.designado_por IS DISTINCT FROM OLD.designado_por THEN
    RAISE EXCEPTION 'Quem designou não muda.' USING ERRCODE = 'restrict_violation';
  END IF;
  IF OLD.fim_em IS NOT NULL AND NEW.encerrado_por IS NOT NULL AND NEW.encerrado_por IS DISTINCT FROM OLD.encerrado_por THEN
    RAISE EXCEPTION 'Quem encerrou não muda.' USING ERRCODE = 'restrict_violation';
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_designacoes_responsavel_historico
  BEFORE UPDATE OR DELETE ON designacoes_responsavel
  FOR EACH ROW EXECUTE FUNCTION proteger_historico_designacoes();

-- Elegibilidade de uma pessoa a responsável por uma área: a mesma regra de pessoas_elegiveis (ORB-60), para uma pessoa só.
-- Tem a área ATIVA no vínculo daquele condomínio e tem perfil (o nome vem de lá). Qualquer papel, mesmo com a conta bloqueada.
-- Função interna: não é SECURITY DEFINER e ninguém de fora a executa; as funções do ORB-57, que já conferem
-- síndico e conta ativa, a chamam. Nunca devolve nulo.
CREATE FUNCTION pessoa_elegivel_na_area(p_condominio_id INT, p_usuario_id UUID, p_area_id INT) RETURNS BOOLEAN
LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.vinculos_areas va
    JOIN public.areas_atendimento a ON a.id = va.area_id AND a.ativo
    JOIN public.perfis p ON p.id = va.usuario_id
    WHERE va.condominio_id = p_condominio_id
      AND va.usuario_id = p_usuario_id
      AND va.area_id = p_area_id)
$$;
REVOKE EXECUTE ON FUNCTION pessoa_elegivel_na_area(INT, UUID, INT) FROM PUBLIC, anon, authenticated;
