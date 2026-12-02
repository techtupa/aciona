-- ORB-60: conta banida (banned_until, o mesmo campo que barra o login) não lê nem grava, mesmo com token ainda válido.
-- A política restritiva fica em vinculos: as políticas de condominios e ocorrencias consultam vinculos pela RLS
-- de quem pergunta, então herdam o bloqueio. A equipe ativa a conta zerando banned_until.

-- Só lê auth.users, que ninguém além do dono lê; confere auth.uid() por dentro e não recebe parâmetro.
-- Sem linha em auth.users (conta apagada) não há conta ativa.
CREATE FUNCTION conta_ativa() RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT 1 FROM auth.users u
    WHERE u.id = auth.uid() AND (u.banned_until IS NULL OR u.banned_until <= now()))
$$;
REVOKE EXECUTE ON FUNCTION conta_ativa() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION conta_ativa() TO authenticated;

-- RESTRICTIVE: soma-se (AND) às políticas de vinculos que já existem
CREATE POLICY "vinculos: conta ativa" ON vinculos
  AS RESTRICTIVE FOR SELECT TO authenticated
  USING ((SELECT conta_ativa()));
