-- ORB-98: reserva do lote de sugestões pendentes (reservar_sugestoes_pendentes).
-- Só elegíveis, janela de 2 minutos, limite e ordem, outro condomínio, quem pode reservar,
-- reservas seguidas sem repetição, decisão do síndico no meio e contagem de tentativas.
BEGIN;
SELECT plan(16);

INSERT INTO auth.users (id) VALUES
  ('00000000-0000-0000-0000-000000009801'),  -- morador do Vista
  ('00000000-0000-0000-0000-000000009803'),  -- síndico do Vista
  ('00000000-0000-0000-0000-000000009804');  -- síndico do Aurora

SELECT set_config('teste.vista', id::text, TRUE) FROM condominios WHERE nome = 'Vista';
SELECT set_config('teste.aurora', id::text, TRUE) FROM condominios WHERE nome = 'Aurora';

INSERT INTO vinculos (usuario_id, condominio_id, papel) VALUES
  ('00000000-0000-0000-0000-000000009801', current_setting('teste.vista')::int, 'morador'),
  ('00000000-0000-0000-0000-000000009803', current_setting('teste.vista')::int, 'sindico'),
  ('00000000-0000-0000-0000-000000009804', current_setting('teste.aurora')::int, 'sindico');

-- As ocorrências do seed ficam fora: este teste controla exatamente quem é elegível.
UPDATE ocorrencias SET sugestao_tentada_em = now()
WHERE condominio_id IN (current_setting('teste.vista')::int, current_setting('teste.aurora')::int)
  AND sugestao_tentada_em IS NULL;

-- Sete elegíveis no Vista, criadas de 20 a 14 minutos atrás (a ordem do lote é esta).
CREATE TEMP TABLE elegiveis (ordem INT, numero TEXT);
WITH novas AS (
  INSERT INTO ocorrencias (condominio_id, local, descricao, criado_por, criado_em)
  SELECT current_setting('teste.vista')::int, 'Bloco ' || n, 'Relato fictício ' || n,
         '00000000-0000-0000-0000-000000009801', now() - make_interval(mins => 21 - n)
  FROM generate_series(1, 7) AS n
  RETURNING id, criado_em
)
INSERT INTO elegiveis SELECT row_number() OVER (ORDER BY criado_em), formatar_numero(id) FROM novas;
SELECT set_config('teste.e' || ordem, numero, TRUE) FROM elegiveis;

-- Fora do lote: criada há 1 minuto, já tentada, já sugerida, já decidida e uma do Aurora.
WITH nova AS (
  INSERT INTO ocorrencias (condominio_id, local, descricao, criado_em)
  VALUES (current_setting('teste.vista')::int, 'Hall', 'Registrada agora', now() - interval '1 minute')
  RETURNING id)
SELECT set_config('teste.recente', formatar_numero(id), TRUE) FROM nova;
WITH nova AS (
  INSERT INTO ocorrencias (condominio_id, local, descricao, criado_em, sugestao_tentativas, sugestao_tentada_em)
  VALUES (current_setting('teste.vista')::int, 'Portão', 'IA falhou antes', now() - interval '1 hour', 1, now() - interval '50 minutes')
  RETURNING id)
SELECT set_config('teste.tentada', formatar_numero(id), TRUE) FROM nova;
WITH nova AS (
  INSERT INTO ocorrencias (condominio_id, local, descricao, criado_em, classificacao, sugestao_categoria,
                           sugestao_motivo, sugerida_em, sugestao_tentativas, sugestao_tentada_em)
  VALUES (current_setting('teste.vista')::int, 'Garagem', 'Já sugerida', now() - interval '1 hour', 'sugerida', 'hidraulica',
          'Ralo.', now() - interval '50 minutes', 1, now() - interval '50 minutes')
  RETURNING id)
SELECT set_config('teste.sugerida', formatar_numero(id), TRUE) FROM nova;
WITH nova AS (
  INSERT INTO ocorrencias (condominio_id, local, descricao, criado_em, classificacao, categoria, classificada_em)
  VALUES (current_setting('teste.vista')::int, 'Teto', 'Decidida à mão', now() - interval '1 hour', 'corrigida', 'estrutura', now())
  RETURNING id)
SELECT set_config('teste.decidida', formatar_numero(id), TRUE) FROM nova;
WITH nova AS (
  INSERT INTO ocorrencias (condominio_id, local, descricao, criado_em)
  VALUES (current_setting('teste.aurora')::int, 'Piscina', 'Relato do Aurora', now() - interval '2 hours')
  RETURNING id)
SELECT set_config('teste.aurora_elegivel', formatar_numero(id), TRUE) FROM nova;

-- ORB-102: o lote também reserva a prioridade. Aqui só a categoria importa, então nenhuma prioridade fica pendente.
UPDATE ocorrencias SET prioridade_tentada_em = now()
WHERE condominio_id IN (current_setting('teste.vista')::int, current_setting('teste.aurora')::int)
  AND prioridade_tentada_em IS NULL;

SELECT has_function('reservar_sugestoes_pendentes', ARRAY['integer', 'integer'], 'a função de reserva existe');

-- quem não pode reservar
SET LOCAL ROLE anon;
SELECT throws_ok(
  $$ SELECT * FROM reservar_sugestoes_pendentes(current_setting('teste.vista')::int) $$,
  '42501', NULL,
  'anon não executa a reserva'
);
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000009801","role":"authenticated"}';
SELECT throws_ok(
  $$ SELECT * FROM reservar_sugestoes_pendentes(current_setting('teste.vista')::int) $$,
  '42501', 'Só o síndico do condomínio recupera as sugestões pendentes.',
  'o morador não reserva'
);
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000009804","role":"authenticated"}';
SELECT throws_ok(
  $$ SELECT * FROM reservar_sugestoes_pendentes(current_setting('teste.vista')::int) $$,
  '42501', 'Só o síndico do condomínio recupera as sugestões pendentes.',
  'o síndico do Aurora não reserva ocorrências do Vista'
);

-- limite fora de 1 a 5
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000009803","role":"authenticated"}';
SELECT throws_ok(
  $$ SELECT * FROM reservar_sugestoes_pendentes(current_setting('teste.vista')::int, 0) $$,
  '22023', 'O lote vai de 1 a 5 ocorrências.',
  'limite 0 é recusado'
);
SELECT throws_ok(
  $$ SELECT * FROM reservar_sugestoes_pendentes(current_setting('teste.vista')::int, 6) $$,
  '22023', 'O lote vai de 1 a 5 ocorrências.',
  'limite acima de 5 é recusado'
);

-- primeira reserva: as 5 mais antigas, em ordem; nenhuma das que ficam fora
SELECT results_eq(
  $$ SELECT numero FROM reservar_sugestoes_pendentes(current_setting('teste.vista')::int) $$,
  $$ VALUES (current_setting('teste.e1')), (current_setting('teste.e2')), (current_setting('teste.e3')),
            (current_setting('teste.e4')), (current_setting('teste.e5')) $$,
  'o lote traz até 5 elegíveis, das mais antigas para as mais novas'
);
-- segunda reserva logo depois: só as que sobraram
SELECT results_eq(
  $$ SELECT numero FROM reservar_sugestoes_pendentes(current_setting('teste.vista')::int) $$,
  $$ VALUES (current_setting('teste.e6')), (current_setting('teste.e7')) $$,
  'a segunda reserva não repete nenhuma ocorrência da primeira'
);
SELECT is_empty(
  $$ SELECT numero FROM reservar_sugestoes_pendentes(current_setting('teste.vista')::int) $$,
  'sem elegíveis, a reserva volta vazia: a recente, a tentada, a sugerida e a decidida ficaram fora'
);

-- o síndico do Aurora reserva só a do Aurora
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000009804","role":"authenticated"}';
SELECT results_eq(
  $$ SELECT numero FROM reservar_sugestoes_pendentes(current_setting('teste.aurora')::int) $$,
  $$ VALUES (current_setting('teste.aurora_elegivel')) $$,
  'cada condomínio reserva só as próprias ocorrências'
);

RESET ROLE;
SELECT results_eq(
  $$ SELECT count(*)::int, count(*) FILTER (WHERE sugestao_tentativas = 0 AND sugestao_tentada_em IS NOT NULL)::int
     FROM ocorrencias o JOIN elegiveis e ON e.numero = formatar_numero(o.id) $$,
  $$ VALUES (7, 7) $$,
  'a reserva marca a data e não soma tentativa'
);
SELECT results_eq(
  $$ SELECT sugestao_tentada_em IS NULL, sugestao_tentativas FROM ocorrencias
     WHERE formatar_numero(id) = current_setting('teste.recente') $$,
  $$ VALUES (TRUE, 0) $$,
  'a ocorrência criada há menos de 2 minutos fica para a chamada do front'
);
SELECT results_eq(
  $$ SELECT classificacao::text, sugestao_tentativas FROM ocorrencias
     WHERE formatar_numero(id) IN (current_setting('teste.tentada'), current_setting('teste.sugerida'), current_setting('teste.decidida'))
     ORDER BY id $$,
  $$ VALUES ('a_classificar', 1), ('sugerida', 1), ('corrigida', 0) $$,
  'já tentada, sugerida e decidida continuam como estavam'
);

-- depois da IA: a gravação soma a tentativa uma vez só
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000009803","role":"authenticated"}';
SELECT * FROM registrar_sugestao_categoria(current_setting('teste.e1'), 'hidraulica', 'Relato de vazamento.', 'modelo-teste');
SELECT * FROM registrar_sugestao_categoria(current_setting('teste.e3'), NULL);
RESET ROLE;
SELECT results_eq(
  $$ SELECT classificacao::text, sugestao_tentativas FROM ocorrencias
     WHERE formatar_numero(id) IN (current_setting('teste.e1'), current_setting('teste.e3')) ORDER BY id $$,
  $$ VALUES ('sugerida', 1), ('a_classificar', 1) $$,
  'reservada e gravada fica com 1 tentativa, com ou sem sugestão'
);

-- o síndico decide entre a reserva e a resposta da IA: a decisão fica
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000009803","role":"authenticated"}';
SELECT * FROM classificar_ocorrencia(current_setting('teste.e2'), 'estrutura');
SELECT results_eq(
  $$ SELECT classificacao, sugestao_slug, categoria_slug
     FROM registrar_sugestao_categoria(current_setting('teste.e2'), 'hidraulica', 'Chegou depois.', 'modelo-teste') $$,
  $$ VALUES ('corrigida', NULL::text, 'estrutura') $$,
  'a sugestão que chega depois da decisão do síndico não muda nada'
);
RESET ROLE;
SELECT results_eq(
  $$ SELECT sugestao_tentativas, sugestao_tentada_em IS NOT NULL FROM ocorrencias
     WHERE formatar_numero(id) = current_setting('teste.e2') $$,
  $$ VALUES (0, TRUE) $$,
  'reservada sem gravação: data preenchida e contador 0, fora do lote por 30 minutos (ORB-102)'
);

SELECT * FROM finish();
ROLLBACK;
