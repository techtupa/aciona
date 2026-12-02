-- ORB-60: perfis. Nome completo e telefone de cada conta do Supabase Auth, em relação 1:1 com auth.users.
-- O e-mail continua no Auth e a data de nascimento não é exigida.
-- A equipe provisiona os perfis (o MVP não tem cadastro): a pessoa só lê o próprio, e a API não grava.

CREATE TABLE perfis (
  id UUID PRIMARY KEY REFERENCES auth.users (id) ON DELETE CASCADE,
  nome_completo VARCHAR(120) NOT NULL CHECK (length(btrim(nome_completo)) > 0),
  telefone VARCHAR(20) CHECK (telefone IS NULL OR length(btrim(telefone)) > 0),
  criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE perfis ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON perfis FROM anon, authenticated;
GRANT SELECT ON perfis TO authenticated;

CREATE POLICY "perfis: ver o meu" ON perfis
  FOR SELECT TO authenticated
  USING (id = (SELECT auth.uid()));
