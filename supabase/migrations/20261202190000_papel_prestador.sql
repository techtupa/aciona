-- ORB-60: papel prestador. Cada pessoa tem um papel de acesso por condomínio (morador, síndico ou prestador).
-- O prestador não lê nem registra ocorrências: as políticas que liberam por vínculo passam a exigir morador ou síndico.
-- A política do síndico (leitura da fila e atualização) já exige o papel sindico e não muda.

ALTER TABLE vinculos DROP CONSTRAINT vinculos_papel_check;
ALTER TABLE vinculos ADD CONSTRAINT vinculos_papel_check CHECK (papel IN ('morador', 'sindico', 'prestador'));

DROP POLICY "ocorrencias: morador ve os seus" ON ocorrencias;
CREATE POLICY "ocorrencias: morador ve os seus" ON ocorrencias
  FOR SELECT TO authenticated
  USING (
    criado_por = (SELECT auth.uid())
    AND condominio_id IN (
      SELECT v.condominio_id FROM vinculos v
      WHERE v.usuario_id = (SELECT auth.uid()) AND v.papel IN ('morador', 'sindico')));

DROP POLICY "ocorrencias: registrar no meu condominio" ON ocorrencias;
CREATE POLICY "ocorrencias: registrar no meu condominio" ON ocorrencias
  FOR INSERT TO authenticated
  WITH CHECK (
    criado_por = (SELECT auth.uid())
    AND status = 'registrada'
    AND condominio_id IN (
      SELECT v.condominio_id FROM vinculos v
      WHERE v.usuario_id = (SELECT auth.uid()) AND v.papel IN ('morador', 'sindico')));
