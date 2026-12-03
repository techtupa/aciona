-- ORB-57: quem perde a área (ou o vínculo) deixa de ser responsável. A designação aberta fecha com perdeu_area,
-- inclusive quando o vínculo é apagado e o CASCADE leva as áreas. Recuperar a área não traz a designação de volta:
-- designar de novo é decisão do síndico (autor e data em cada mudança, ORB-19). Inativar a área não fecha nada (ORB-54).
BEGIN;
SELECT plan(23);

-- as áreas associadas pelo seed ficam fora: este teste controla exatamente quem tem área
DELETE FROM vinculos_areas;

-- as designações do seed ficam fora: este teste controla exatamente quem é responsável
-- (o gatilho do histórico barra o DELETE, então ele sai de cena só dentro desta transação, que termina em ROLLBACK)
ALTER TABLE designacoes_responsavel DISABLE TRIGGER trg_designacoes_responsavel_historico;
DELETE FROM designacoes_responsavel;
ALTER TABLE designacoes_responsavel ENABLE TRIGGER trg_designacoes_responsavel_historico;

SELECT has_trigger('public', 'vinculos_areas', 'trg_vinculos_areas_apagada_fecha_designacao',
  'apagar uma área do vínculo dispara o fechamento');
SELECT has_trigger('public', 'vinculos_areas', 'trg_vinculos_areas_trocada_fecha_designacao',
  'trocar a chave de uma área do vínculo dispara o fechamento');

-- Vista: Sérgio (síndico), Ana (Elétrica e Hidráulica), Bruno (Elevadores), Carla (Jardinagem).
-- Aurora: Ana também atende a Elétrica lá.
INSERT INTO auth.users (id) VALUES
  ('00000000-0000-0000-0000-000000002901'),  -- Sérgio
  ('00000000-0000-0000-0000-000000002902'),  -- Ana
  ('00000000-0000-0000-0000-000000002903'),  -- Bruno
  ('00000000-0000-0000-0000-000000002904');  -- Carla
SELECT set_config('teste.vista', id::text, TRUE) FROM condominios WHERE nome = 'Vista';
SELECT set_config('teste.aurora', id::text, TRUE) FROM condominios WHERE nome = 'Aurora';
SELECT set_config('teste.eletrica', id::text, TRUE) FROM areas_atendimento WHERE slug = 'eletrica';
SELECT set_config('teste.hidraulica', id::text, TRUE) FROM areas_atendimento WHERE slug = 'hidraulica';
SELECT set_config('teste.elevadores', id::text, TRUE) FROM areas_atendimento WHERE slug = 'elevadores';
SELECT set_config('teste.jardinagem', id::text, TRUE) FROM areas_atendimento WHERE slug = 'jardinagem-e-areas-externas';
INSERT INTO vinculos (usuario_id, condominio_id, papel) VALUES
  ('00000000-0000-0000-0000-000000002901', current_setting('teste.vista')::int, 'sindico'),
  ('00000000-0000-0000-0000-000000002902', current_setting('teste.vista')::int, 'prestador'),
  ('00000000-0000-0000-0000-000000002902', current_setting('teste.aurora')::int, 'prestador'),
  ('00000000-0000-0000-0000-000000002903', current_setting('teste.vista')::int, 'prestador'),
  ('00000000-0000-0000-0000-000000002904', current_setting('teste.vista')::int, 'morador');
INSERT INTO vinculos_areas (usuario_id, condominio_id, area_id) VALUES
  ('00000000-0000-0000-0000-000000002902', current_setting('teste.vista')::int, current_setting('teste.eletrica')::int),
  ('00000000-0000-0000-0000-000000002902', current_setting('teste.vista')::int, current_setting('teste.hidraulica')::int),
  ('00000000-0000-0000-0000-000000002902', current_setting('teste.aurora')::int, current_setting('teste.eletrica')::int),
  ('00000000-0000-0000-0000-000000002903', current_setting('teste.vista')::int, current_setting('teste.elevadores')::int),
  ('00000000-0000-0000-0000-000000002904', current_setting('teste.vista')::int, current_setting('teste.jardinagem')::int);
-- designações abertas: Ana em duas áreas do Vista e na Elétrica do Aurora; Bruno em Elevadores; Carla em Jardinagem
INSERT INTO designacoes_responsavel (condominio_id, area_id, usuario_id, designado_por) VALUES
  (current_setting('teste.vista')::int, current_setting('teste.eletrica')::int,
   '00000000-0000-0000-0000-000000002902', '00000000-0000-0000-0000-000000002901'),
  (current_setting('teste.vista')::int, current_setting('teste.hidraulica')::int,
   '00000000-0000-0000-0000-000000002902', '00000000-0000-0000-0000-000000002901'),
  (current_setting('teste.aurora')::int, current_setting('teste.eletrica')::int,
   '00000000-0000-0000-0000-000000002902', '00000000-0000-0000-0000-000000002901'),
  (current_setting('teste.vista')::int, current_setting('teste.elevadores')::int,
   '00000000-0000-0000-0000-000000002903', '00000000-0000-0000-0000-000000002901'),
  (current_setting('teste.vista')::int, current_setting('teste.jardinagem')::int,
   '00000000-0000-0000-0000-000000002904', '00000000-0000-0000-0000-000000002901');

-- a equipe tira a Elétrica da Ana no Vista
SELECT lives_ok(
  $$ DELETE FROM vinculos_areas
     WHERE usuario_id = '00000000-0000-0000-0000-000000002902'
       AND condominio_id = current_setting('teste.vista')::int AND area_id = current_setting('teste.eletrica')::int $$,
  'tirar a área do vínculo funciona');
SELECT is(
  (SELECT count(*) FROM designacoes_responsavel
   WHERE usuario_id = '00000000-0000-0000-0000-000000002902'
     AND condominio_id = current_setting('teste.vista')::int AND area_id = current_setting('teste.eletrica')::int
     AND fim_motivo = 'perdeu_area' AND fim_em IS NOT NULL AND encerrado_por IS NULL),
  1::bigint, 'a designação da Ana na Elétrica fecha como perdeu_area, sem autor (foi a equipe), e a linha fica');
SELECT is(
  (SELECT count(*) FROM designacoes_responsavel
   WHERE usuario_id = '00000000-0000-0000-0000-000000002902'
     AND condominio_id = current_setting('teste.vista')::int AND area_id = current_setting('teste.hidraulica')::int
     AND fim_em IS NULL),
  1::bigint, 'a outra área da Ana no mesmo vínculo continua aberta');
SELECT is(
  (SELECT count(*) FROM designacoes_responsavel
   WHERE usuario_id = '00000000-0000-0000-0000-000000002902'
     AND condominio_id = current_setting('teste.aurora')::int AND fim_em IS NULL),
  1::bigint, 'a Ana no outro condomínio continua aberta');
SELECT is(
  (SELECT count(*) FROM designacoes_responsavel WHERE usuario_id <> '00000000-0000-0000-0000-000000002902'
     AND fim_em IS NOT NULL),
  0::bigint, 'as designações de outras pessoas não fecham');

-- recuperou a área: a designação NÃO volta
INSERT INTO vinculos_areas (usuario_id, condominio_id, area_id) VALUES
  ('00000000-0000-0000-0000-000000002902', current_setting('teste.vista')::int, current_setting('teste.eletrica')::int);
SELECT is(
  (SELECT count(*) FROM designacoes_responsavel
   WHERE condominio_id = current_setting('teste.vista')::int AND area_id = current_setting('teste.eletrica')::int
     AND fim_em IS NULL),
  0::bigint, 'recuperar a área não reabre a designação: a Elétrica fica sem responsável');
SELECT is(
  (SELECT count(*) FROM designacoes_responsavel
   WHERE condominio_id = current_setting('teste.vista')::int AND area_id = current_setting('teste.eletrica')::int),
  1::bigint, 'nem cria outra: o histórico tem só a que fechou');
SELECT lives_ok(
  $$ INSERT INTO designacoes_responsavel (condominio_id, area_id, usuario_id, designado_por)
     VALUES (current_setting('teste.vista')::int, current_setting('teste.eletrica')::int,
             '00000000-0000-0000-0000-000000002902', '00000000-0000-0000-0000-000000002901') $$,
  'o síndico designa de novo, e então vale');

-- apagar o vínculo: o CASCADE leva as áreas e cada uma fecha a sua designação
SELECT lives_ok(
  $$ DELETE FROM vinculos
     WHERE usuario_id = '00000000-0000-0000-0000-000000002902' AND condominio_id = current_setting('teste.vista')::int $$,
  'apagar o vínculo funciona');
SELECT is(
  (SELECT count(*) FROM designacoes_responsavel
   WHERE usuario_id = '00000000-0000-0000-0000-000000002902'
     AND condominio_id = current_setting('teste.vista')::int AND fim_em IS NULL),
  0::bigint, 'a Ana não tem mais designação aberta no Vista');
SELECT is(
  (SELECT count(*) FROM designacoes_responsavel
   WHERE usuario_id = '00000000-0000-0000-0000-000000002902'
     AND condominio_id = current_setting('teste.vista')::int AND area_id = current_setting('teste.hidraulica')::int
     AND fim_motivo = 'perdeu_area'),
  1::bigint, 'a Hidráulica fechou pelo CASCADE como perdeu_area');
SELECT is(
  (SELECT count(*) FROM designacoes_responsavel
   WHERE usuario_id = '00000000-0000-0000-0000-000000002902'
     AND condominio_id = current_setting('teste.vista')::int AND area_id = current_setting('teste.eletrica')::int
     AND fim_motivo = 'perdeu_area'),
  2::bigint, 'a Elétrica tem as duas fechadas por perdeu_area: a primeira e a que foi designada de novo');
SELECT is(
  (SELECT count(*) FROM designacoes_responsavel
   WHERE usuario_id = '00000000-0000-0000-0000-000000002902'
     AND condominio_id = current_setting('teste.aurora')::int AND fim_em IS NULL),
  1::bigint, 'o vínculo da Ana no Aurora não foi tocado');
SELECT is(
  (SELECT count(*) FROM designacoes_responsavel WHERE usuario_id = '00000000-0000-0000-0000-000000002902'),
  4::bigint, 'o histórico da Ana segue inteiro: nada se apagou');

-- trocar a chave de uma área do vínculo é perder a área antiga
UPDATE vinculos_areas SET criado_em = criado_em - interval '1 day'
WHERE usuario_id = '00000000-0000-0000-0000-000000002903';
SELECT is(
  (SELECT count(*) FROM designacoes_responsavel
   WHERE usuario_id = '00000000-0000-0000-0000-000000002903' AND fim_em IS NULL),
  1::bigint, 'mexer em outra coluna da área do vínculo não fecha nada');
UPDATE vinculos_areas SET area_id = area_id WHERE usuario_id = '00000000-0000-0000-0000-000000002903';
SELECT is(
  (SELECT count(*) FROM designacoes_responsavel
   WHERE usuario_id = '00000000-0000-0000-0000-000000002903' AND fim_em IS NULL),
  1::bigint, 'regravar a mesma área não fecha nada');
UPDATE vinculos_areas SET area_id = current_setting('teste.jardinagem')::int
WHERE usuario_id = '00000000-0000-0000-0000-000000002903';
SELECT is(
  (SELECT count(*) FROM designacoes_responsavel
   WHERE usuario_id = '00000000-0000-0000-0000-000000002903'
     AND area_id = current_setting('teste.elevadores')::int AND fim_motivo = 'perdeu_area'),
  1::bigint, 'trocar a área do vínculo fecha a designação da área antiga');

-- quando se sabe quem agiu, o autor fica registrado
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000002901","role":"authenticated"}';
DELETE FROM vinculos_areas WHERE usuario_id = '00000000-0000-0000-0000-000000002904';
SELECT is(
  (SELECT encerrado_por FROM designacoes_responsavel
   WHERE usuario_id = '00000000-0000-0000-0000-000000002904' AND fim_motivo = 'perdeu_area'),
  '00000000-0000-0000-0000-000000002901'::uuid,
  'com a sessão de alguém, o fechamento leva o autor');
SET LOCAL request.jwt.claims = '';

-- apagar uma área que ninguém designou não dá erro
SELECT lives_ok(
  $$ DELETE FROM vinculos WHERE usuario_id = '00000000-0000-0000-0000-000000002903' $$,
  'apagar o vínculo de quem não tem designação aberta funciona');

-- inativar a área não fecha nem apaga a designação (ORB-54: preserva o histórico)
INSERT INTO vinculos_areas (usuario_id, condominio_id, area_id) VALUES
  ('00000000-0000-0000-0000-000000002902', current_setting('teste.aurora')::int, current_setting('teste.hidraulica')::int);
INSERT INTO designacoes_responsavel (condominio_id, area_id, usuario_id, designado_por) VALUES
  (current_setting('teste.aurora')::int, current_setting('teste.hidraulica')::int,
   '00000000-0000-0000-0000-000000002902', '00000000-0000-0000-0000-000000002901');
UPDATE areas_atendimento SET ativo = FALSE WHERE id = current_setting('teste.hidraulica')::int;
SELECT is(
  (SELECT count(*) FROM designacoes_responsavel
   WHERE condominio_id = current_setting('teste.aurora')::int AND area_id = current_setting('teste.hidraulica')::int
     AND fim_em IS NULL),
  1::bigint, 'inativar a área não fecha a designação aberta');
UPDATE areas_atendimento SET ativo = TRUE WHERE id = current_setting('teste.hidraulica')::int;
SELECT is(
  (SELECT count(*) FROM designacoes_responsavel
   WHERE condominio_id = current_setting('teste.aurora')::int AND area_id = current_setting('teste.hidraulica')::int
     AND fim_em IS NULL),
  1::bigint, 'reativar a área encontra a designação como estava');

SELECT * FROM finish();
ROLLBACK;
