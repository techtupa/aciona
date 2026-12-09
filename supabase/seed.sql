-- Dados fictícios para desenvolvimento local (LGPD: nada real).
-- 20 condomínios, cada um com 5 a 40 ocorrências em etapas diferentes.
-- Rodar de novo não duplica nada.

INSERT INTO condominios (nome, sigla, cidade, torres, andares, aptos_por_andar) VALUES
  ('Vista',          'VIS', 'São Paulo',       2, 12, 4),
  ('Aurora',         'AUR', 'São Paulo',       1,  8, 4),
  ('Bosque',         'BOS', 'Campinas',        4, 10, 6),
  ('Horizonte',      'HOR', 'Santos',          1, 25, 2),
  ('Jardim',         'JAR', 'Sorocaba',        3,  6, 8),
  ('Serra',          'SER', 'Jundiaí',         2,  4, 4),
  ('Atlântico',      'ATL', 'Santos',          2, 20, 4),
  ('Ipê',            'IPE', 'Ribeirão Preto',  5,  8, 4),
  ('Lago',           'LAG', 'São José dos Campos', 1, 5, 2),
  ('Sol Nascente',   'SOL', 'Guarulhos',       6, 15, 6),
  ('Primavera',      'PRI', 'Osasco',          3, 12, 4),
  ('Monte Verde',    'MON', 'Campinas',        8, 18, 8),
  ('Recanto',        'REC', 'Piracicaba',      2,  5, 4),
  ('Bela Vista',     'BEL', 'São Paulo',       4, 22, 4),
  ('Cristal',        'CRI', 'Santo André',     1, 16, 6),
  ('Parque das Águas', 'PAR', 'Indaiatuba',    6,  4, 8),
  ('Mirante',        'MIR', 'São Paulo',       2, 30, 2),
  ('Vila Nova',      'VIL', 'Mogi das Cruzes', 3,  8, 4),
  ('Cedro',          'CED', 'Bauru',           1,  6, 4),
  ('Porto Seguro',   'POR', 'Praia Grande',    4, 14, 6)
ON CONFLICT (nome) DO NOTHING;

-- Modelos de problema por tópico. {apto} vira "Torre B, apto 704" e {torre} vira "Torre B",
-- sempre dentro das torres e andares que o condomínio tem.
WITH modelos (n, categoria, local, descricao) AS (
  SELECT ROW_NUMBER() OVER (), * FROM (VALUES
    ('eletrica',   'Hall da {torre}, térreo',        'Lâmpada do hall apagada desde ontem à noite'),
    ('eletrica',   'Corredor da {torre}',            'Lâmpada do corredor piscando sem parar'),
    ('eletrica',   'Escada da {torre}',              'Sensor de presença da escada não acende a luz'),
    ('eletrica',   'Garagem, subsolo 1',             'Metade das luzes da garagem apagadas'),
    ('eletrica',   '{apto}',                         'Disjuntor do apartamento cai toda vez que liga o chuveiro'),
    ('eletrica',   'Portão social',                  'Iluminação da entrada desligada à noite'),
    ('hidraulica', '{apto}',                         'Infiltração no teto do banheiro vindo do apartamento de cima'),
    ('hidraulica', 'Garagem, subsolo 1',             'Cano pingando em cima das vagas'),
    ('hidraulica', 'Hall da {torre}, térreo',        'Vazamento de água perto do quadro de luz'),
    ('hidraulica', '{apto}',                         'Sem água quente desde a manhã'),
    ('hidraulica', 'Casa de bombas',                 'Bomba d''água fazendo barulho alto'),
    ('hidraulica', 'Área da piscina',                'Ralo da piscina entupido'),
    ('elevador',   'Elevador social da {torre}',     'Elevador parado no térreo com a porta aberta'),
    ('elevador',   'Elevador de serviço da {torre}', 'Elevador fazendo barulho forte ao subir'),
    ('elevador',   'Elevador social da {torre}',     'Botão do 5º andar não funciona'),
    ('elevador',   'Elevador social da {torre}',     'Elevador parando desnivelado com o andar'),
    ('estrutura',  '{apto}',                         'Trinca na parede da sala aumentando'),
    ('estrutura',  'Fachada da {torre}',             'Pedaço de reboco caiu da fachada perto da entrada'),
    ('estrutura',  'Teto da garagem',                'Mancha de umidade grande no teto'),
    ('estrutura',  '{apto}',                         'Mofo na parede do quarto depois da chuva'),
    ('gas',        'Cozinha do salão de festas',     'Cheiro forte de gás perto do fogão'),
    ('gas',        'Central de gás',                 'Medidor de gás com vazamento aparente'),
    ('gas',        '{apto}',                         'Cheiro de gás no corredor de serviço'),
    ('portaria',   'Portaria',                       'Interfone não chama os apartamentos'),
    ('portaria',   'Portão da garagem',              'Portão não fecha sozinho depois que o carro passa'),
    ('portaria',   'Portão de pedestres',            'Fechadura do portão travando'),
    ('portaria',   'Portaria',                       'Encomenda entregue no apartamento errado'),
    ('portaria',   'Portão da garagem',              'Controle remoto não abre o portão'),
    ('seguranca',  'Entrada principal',              'Câmera de segurança da entrada desligada'),
    ('seguranca',  'Garagem, subsolo 1',             'Câmera da garagem sem imagem'),
    ('seguranca',  'Escada da {torre}',              'Porta corta-fogo ficando aberta com calço'),
    ('seguranca',  'Muro dos fundos',                'Cerca elétrica desligada'),
    ('limpeza',    'Lixeira do térreo',              'Lixo acumulado e com mau cheiro'),
    ('limpeza',    'Hall da {torre}, térreo',        'Hall sem limpeza há dois dias'),
    ('limpeza',    'Área da piscina',                'Água da piscina turva e com folhas'),
    ('limpeza',    'Garagem, subsolo 1',             'Óleo derramado no chão da garagem'),
    ('barulho',    '{apto}',                         'Barulho alto vindo do vizinho depois das 22h'),
    ('barulho',    '{apto}',                         'Obra com barulho fora do horário permitido'),
    ('barulho',    'Salão de festas',                'Festa com som alto depois da meia-noite'),
    ('barulho',    '{apto}',                         'Cachorro latindo o dia inteiro'),
    ('garagem',    'Garagem, vaga 31',               'Carro de visitante ocupando vaga de morador'),
    ('garagem',    'Garagem, subsolo 2',             'Carro estacionado em cima da faixa de pedestre'),
    ('garagem',    'Garagem, vaga 12',               'Moto encostada na vaga e arranhando o carro'),
    ('lazer',      'Academia',                       'Esteira com a correia solta'),
    ('lazer',      'Parquinho',                      'Balanço com a corrente quebrada'),
    ('lazer',      'Quadra',                         'Rede da quadra rasgada'),
    ('lazer',      'Salão de festas',                'Ar-condicionado do salão não gela'),
    ('jardim',     'Jardim interno',                 'Galho grande da árvore quase caindo sobre o parquinho'),
    ('jardim',     'Jardim da entrada',              'Grama alta e mato tomando a calçada'),
    ('jardim',     'Jardim interno',                 'Irrigação ligada o dia todo'),
    ('outros',     'Portaria',                       'Pedido de cópia da ata da última assembleia'),
    ('outros',     'Hall da {torre}, térreo',        'Mural de avisos com recados vencidos'),
    ('outros',     '{apto}',                         'Correspondência de outro morador entregue aqui')
  ) AS m (categoria, local, descricao)
),
quantidade (sigla, qtd) AS (VALUES
  ('VIS', 12), ('AUR', 5),  ('BOS', 38), ('HOR', 9),  ('JAR', 22),
  ('SER', 6),  ('ATL', 27), ('IPE', 18), ('LAG', 5),  ('SOL', 40),
  ('PRI', 15), ('MON', 36), ('REC', 7),  ('BEL', 31), ('CRI', 11),
  ('PAR', 20), ('MIR', 14), ('VIL', 10), ('CED', 8),  ('POR', 25)
),
sorteio AS (
  -- "sorteio" fixo: o md5 do nome do item dá sempre os mesmos números,
  -- então todo mundo que roda o seed recebe exatamente os mesmos dados
  SELECT c.id AS condominio_id, c.sigla, c.torres, c.andares, c.aptos_por_andar, g.k,
         decode(md5(c.sigla || '-' || g.k), 'hex') AS h
  FROM condominios c
  JOIN quantidade q ON q.sigla = c.sigla
  CROSS JOIN LATERAL generate_series(1, q.qtd) AS g (k)
),
montado AS (
  SELECT s.*, m.categoria, m.descricao,
         'Torre ' || chr(65 + get_byte(s.h, 2) % s.torres) AS torre,
         (get_byte(s.h, 3) % s.andares + 1) * 100 + get_byte(s.h, 4) % s.aptos_por_andar + 1 AS apto,
         m.local AS local_modelo,
         -- até 60 dias atrás
         ((get_byte(s.h, 5) * 256 + get_byte(s.h, 6)) % (60 * 24)) * INTERVAL '1 hour'
           + (get_byte(s.h, 7) % 60) * INTERVAL '1 minute' AS idade,
         get_byte(s.h, 8) % 10 AS dado_origem,
         get_byte(s.h, 9) % 10 AS dado_status,
         get_byte(s.h, 10) % 10 AS dado_classificacao
  FROM sorteio s
  JOIN modelos m ON m.n = (get_byte(s.h, 0) * 256 + get_byte(s.h, 1)) % (SELECT COUNT(*) FROM modelos) + 1
)
-- ORB-87: a categoria do modelo vira sugestão e/ou decisão, numa mistura dos quatro estados para a demo:
-- 30% a_classificar, 30% sugerida, 20% confirmada e 20% corrigida (a sugestão foi "Outros" e o síndico trocou).
-- O seed não tem quem decidiu (classificada_por fica nulo); as contas de teste são criadas mais abaixo.
INSERT INTO ocorrencias (condominio_id, classificacao, sugestao_categoria, sugestao_motivo, sugestao_modelo,
                         sugerida_em, sugestao_tentativas, sugestao_tentada_em, categoria, classificada_em,
                         local, descricao, origem, status, id_solicitacao, criado_em, atualizado_em)
SELECT
  condominio_id,
  classificacao,
  sugestao,
  CASE WHEN sugestao IS NOT NULL THEN 'Exemplo do seed: o relato "' || descricao || '" combina com esta categoria.' END,
  CASE WHEN sugestao IS NOT NULL THEN 'seed' END,
  CASE WHEN sugestao IS NOT NULL THEN NOW() - idade END,
  CASE WHEN dado_classificacao < 3 THEN 0 ELSE 1 END,
  CASE WHEN dado_classificacao < 3 THEN NULL ELSE NOW() - idade END,
  CASE WHEN classificacao IN ('confirmada', 'corrigida') THEN categoria END,
  CASE WHEN classificacao IN ('confirmada', 'corrigida') THEN NOW() - idade / 2 END,
  replace(replace(local_modelo, '{apto}', torre || ', apto ' || apto), '{torre}', torre),
  descricao,
  CASE WHEN dado_origem < 6 THEN 'formulario'
       WHEN dado_origem < 8 THEN 'whatsapp'
       WHEN dado_origem < 9 THEN 'portaria'
       ELSE 'app' END,
  -- quanto mais antigo, mais chance de já estar resolvido
  CASE
    WHEN idade < INTERVAL '1 day'  THEN CASE WHEN dado_status < 8 THEN 'registrada' ELSE 'em_andamento' END
    WHEN idade < INTERVAL '7 days' THEN CASE WHEN dado_status < 4 THEN 'registrada'
                                             WHEN dado_status < 8 THEN 'em_andamento' ELSE 'resolvida' END
    ELSE CASE WHEN dado_status < 1 THEN 'registrada'
              WHEN dado_status < 3 THEN 'em_andamento' ELSE 'resolvida' END
  END,
  md5('aciona-seed-' || sigla || '-' || k)::uuid,
  NOW() - idade,
  NOW() - idade / 2
FROM (
  SELECT montado.*,
         CASE WHEN dado_classificacao < 3 THEN 'a_classificar'
              WHEN dado_classificacao < 6 THEN 'sugerida'
              WHEN dado_classificacao < 8 OR categoria = 'outros' THEN 'confirmada'
              ELSE 'corrigida' END AS classificacao,
         CASE WHEN dado_classificacao < 3 THEN NULL
              WHEN dado_classificacao < 8 OR categoria = 'outros' THEN categoria
              ELSE 'outros' END AS sugestao
  FROM montado
) AS montado
-- pula o que já existe (rodar de novo não gasta números)
WHERE NOT EXISTS (
  SELECT 1 FROM ocorrencias o WHERE o.id_solicitacao = md5('aciona-seed-' || montado.sigla || '-' || montado.k)::uuid
)
-- o mais antigo recebe o menor número, como aconteceria de verdade
ORDER BY idade DESC
ON CONFLICT (id_solicitacao) DO NOTHING;

-- ORB-18: contas de teste (SÓ no Supabase local; senha fictícia para todas: Teste@1234)
-- morador e síndico do Vista (o síndico do Vista também administra o Aurora),
-- morador e síndico do Aurora e uma conta sem vínculo
-- ORB-60: uma conta provisionada que nasce banida (banned_until distante) e sem vínculo; a equipe a ativa zerando o campo;
-- e um prestador do Vista, também com a conta bloqueada (elegível mesmo sem poder entrar)
-- ORB-111: um prestador ativo só no Vista e a Ana, prestadora no Vista e moradora no Aurora, ambos sem área
-- ORB-118: o João, prestador ativo só no Vista, com Elétrica, para o síndico delegar a quem consegue entrar
WITH contas (id, email, banida_ate) AS (VALUES
  ('00000000-0000-0000-0000-0000000000a1'::uuid, 'morador.vista@teste.local', NULL::timestamptz),
  ('00000000-0000-0000-0000-0000000000a2'::uuid, 'sindico.vista@teste.local', NULL),
  ('00000000-0000-0000-0000-0000000000a3'::uuid, 'morador.aurora@teste.local', NULL),
  ('00000000-0000-0000-0000-0000000000a4'::uuid, 'sindico.aurora@teste.local', NULL),
  ('00000000-0000-0000-0000-0000000000a5'::uuid, 'sem.vinculo@teste.local', NULL),
  ('00000000-0000-0000-0000-0000000000a6'::uuid, 'provisionada@teste.local', '2999-12-31 00:00:00+00'),
  ('00000000-0000-0000-0000-0000000000a7'::uuid, 'prestador.vista@teste.local', '2999-12-31 00:00:00+00'),
  ('00000000-0000-0000-0000-0000000000a8'::uuid, 'prestador.ativo@teste.local', NULL),
  ('00000000-0000-0000-0000-0000000000a9'::uuid, 'ana.vista.aurora@teste.local', NULL),
  ('00000000-0000-0000-0000-0000000000aa'::uuid, 'prestador.eletrica@teste.local', NULL)
)
INSERT INTO auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, email_change, email_change_token_new, recovery_token, banned_until
)
SELECT
  '00000000-0000-0000-0000-000000000000', id, 'authenticated', 'authenticated', email,
  extensions.crypt('Teste@1234', extensions.gen_salt('bf')), NOW(),
  '{"provider": "email", "providers": ["email"]}', '{}', NOW(), NOW(),
  '', '', '', '', banida_ate
FROM contas
ON CONFLICT (id) DO NOTHING;

-- identidade de e-mail de cada conta (o login por e-mail e senha precisa dela)
INSERT INTO auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
SELECT gen_random_uuid(), u.id, u.id::text,
       jsonb_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true),
       'email', NOW(), NOW(), NOW()
FROM auth.users u
WHERE u.email LIKE '%@teste.local'
ON CONFLICT DO NOTHING;

-- ORB-60: perfil de cada conta (nomes e telefones fictícios)
INSERT INTO perfis (id, nome_completo, telefone) VALUES
  ('00000000-0000-0000-0000-0000000000a1', 'Marina Moradora Vista',     '11 90000-0001'),
  ('00000000-0000-0000-0000-0000000000a2', 'Sérgio Síndico Vista',      '11 90000-0002'),
  ('00000000-0000-0000-0000-0000000000a3', 'Aline Moradora Aurora',     '11 90000-0003'),
  ('00000000-0000-0000-0000-0000000000a4', 'Augusto Síndico Aurora',    '11 90000-0004'),
  ('00000000-0000-0000-0000-0000000000a5', 'Sônia Sem Vínculo',         NULL),
  ('00000000-0000-0000-0000-0000000000a6', 'Paulo Provisionado',        '11 90000-0006'),
  ('00000000-0000-0000-0000-0000000000a7', 'Paulo Prestador Vista',     '11 90000-0007'),
  ('00000000-0000-0000-0000-0000000000a8', 'Pedro Prestador Ativo',      '11 90000-0008'),
  ('00000000-0000-0000-0000-0000000000a9', 'Ana Vista Aurora',           '11 90000-0009'),
  ('00000000-0000-0000-0000-0000000000aa', 'João Lima',                  '11 90000-0010')
ON CONFLICT (id) DO NOTHING;

-- vínculos: quem é morador ou síndico de qual condomínio
INSERT INTO vinculos (usuario_id, condominio_id, papel)
SELECT v.usuario_id, c.id, v.papel
FROM (VALUES
  ('00000000-0000-0000-0000-0000000000a1'::uuid, 'Vista',  'morador'),
  ('00000000-0000-0000-0000-0000000000a2'::uuid, 'Vista',  'sindico'),
  ('00000000-0000-0000-0000-0000000000a2'::uuid, 'Aurora', 'sindico'),
  ('00000000-0000-0000-0000-0000000000a3'::uuid, 'Aurora', 'morador'),
  ('00000000-0000-0000-0000-0000000000a4'::uuid, 'Aurora', 'sindico'),
  ('00000000-0000-0000-0000-0000000000a7'::uuid, 'Vista',  'prestador'),
  ('00000000-0000-0000-0000-0000000000a8'::uuid, 'Vista',  'prestador'),
  ('00000000-0000-0000-0000-0000000000a9'::uuid, 'Vista',  'prestador'),
  ('00000000-0000-0000-0000-0000000000a9'::uuid, 'Aurora', 'morador'),
  ('00000000-0000-0000-0000-0000000000aa'::uuid, 'Vista',  'prestador')
) AS v (usuario_id, condominio, papel)
JOIN condominios c ON c.nome = v.condominio
ON CONFLICT DO NOTHING;

-- ORB-60: áreas do vínculo. O prestador do Vista atende Elétrica e Hidráulica; a moradora do Vista, Jardinagem.
-- ORB-118: o João atende Elétrica.
-- Quem tem área é elegível a responsável, em qualquer papel; a área não muda o papel de acesso.
INSERT INTO vinculos_areas (usuario_id, condominio_id, area_id)
SELECT v.usuario_id, c.id, a.id
FROM (VALUES
  ('00000000-0000-0000-0000-0000000000a7'::uuid, 'Vista', 'eletrica'),
  ('00000000-0000-0000-0000-0000000000a7'::uuid, 'Vista', 'hidraulica'),
  ('00000000-0000-0000-0000-0000000000a1'::uuid, 'Vista', 'jardinagem-e-areas-externas'),
  ('00000000-0000-0000-0000-0000000000aa'::uuid, 'Vista', 'eletrica')
) AS v (usuario_id, condominio, area)
JOIN condominios c ON c.nome = v.condominio
JOIN areas_atendimento a ON a.slug = v.area
ON CONFLICT DO NOTHING;

-- ORB-57: responsáveis de demonstração. No Vista, a Elétrica é do prestador (conta bloqueada: pode ser responsável
-- mesmo assim) e a Jardinagem da moradora, ambas designadas pelo síndico do Vista; a Hidráulica fica sem responsável.
-- O Aurora fica sem nenhum, para mostrar o estado "Nenhum responsável configurado" e o isolamento entre condomínios.
INSERT INTO designacoes_responsavel (condominio_id, area_id, usuario_id, designado_por)
SELECT c.id, a.id, d.usuario_id, d.autor
FROM (VALUES
  ('00000000-0000-0000-0000-0000000000a7'::uuid, 'Vista', 'eletrica', '00000000-0000-0000-0000-0000000000a2'::uuid),
  ('00000000-0000-0000-0000-0000000000a1'::uuid, 'Vista', 'jardinagem-e-areas-externas', '00000000-0000-0000-0000-0000000000a2'::uuid)
) AS d (usuario_id, condominio, area, autor)
JOIN condominios c ON c.nome = d.condominio
JOIN areas_atendimento a ON a.slug = d.area
ON CONFLICT DO NOTHING;

-- ORB-91: relatos recentes para o agrupamento, com deslocamentos fixos a partir de agora (o resto do seed sorteia de
-- 0 a 60 dias, e a janela de comparação é de 48 h). No Vista: 3 de alagamento na garagem, 1 parecido sem relação
-- (vazamento numa pia) e 1 de alagamento já resolvido; no Aurora, 1 de alagamento. O primeiro é da moradora do Vista.
INSERT INTO ocorrencias (condominio_id, local, descricao, origem, status, criado_por, id_solicitacao, criado_em, atualizado_em)
SELECT c.id, r.local, r.descricao, 'formulario', r.status, r.criado_por, md5('aciona-seed-orb91-' || r.n)::uuid,
       NOW() - r.idade, NOW() - r.idade
FROM (VALUES
  (1, 'Vista',  'Garagem, subsolo 1, rampa de acesso', 'Água entrando pela rampa da garagem depois da chuva. O piso do subsolo está todo molhado.', 'registrada', '00000000-0000-0000-0000-0000000000a1'::uuid, INTERVAL '9 hours'),
  (2, 'Vista',  'Garagem, subsolo 1, vaga 12',         'Alagamento perto da vaga 12. A água já chega nas rodas dos carros.',                    'registrada', NULL, INTERVAL '5 hours'),
  (3, 'Vista',  'Garagem, subsolo 1, ralo central',    'O ralo central da garagem está transbordando e a água não escoa.',                       'registrada', NULL, INTERVAL '3 hours'),
  (4, 'Vista',  'Torre A, apto 302',                   'Vazamento embaixo da pia da cozinha, pingando dentro do armário.',                       'registrada', NULL, INTERVAL '4 hours'),
  (5, 'Vista',  'Garagem, subsolo 1, rampa de acesso', 'Água acumulada na rampa da garagem.',                                                    'resolvida',  NULL, INTERVAL '30 hours'),
  (6, 'Aurora', 'Garagem, rampa de acesso',            'Garagem alagada depois da chuva, a água desce pela rampa.',                              'registrada', NULL, INTERVAL '6 hours')
) AS r (n, condominio, local, descricao, status, criado_por, idade)
JOIN condominios c ON c.nome = r.condominio
ORDER BY r.n
ON CONFLICT (id_solicitacao) DO NOTHING;

-- ORB-91: a sugestão pendente com os 3 relatos de alagamento do Vista, como a IA do PR 2 faria. Só entra se nenhum
-- deles já estiver numa sugestão (rodar de novo não duplica).
WITH alvo AS (
  SELECT o.condominio_id, array_agg(o.id ORDER BY o.id) AS ids
  FROM ocorrencias o
  WHERE o.id_solicitacao IN (md5('aciona-seed-orb91-1')::uuid, md5('aciona-seed-orb91-2')::uuid, md5('aciona-seed-orb91-3')::uuid)
  GROUP BY o.condominio_id
  HAVING NOT EXISTS (SELECT 1 FROM sugestao_agrupamento_ocorrencias so WHERE so.ocorrencia_id = ANY (array_agg(o.id)))
),
nova AS (
  INSERT INTO sugestoes_agrupamento (condominio_id, titulo, motivo, criado_em)
  SELECT condominio_id, 'Alagamento na garagem',
         'Três relatos de água no subsolo 1 da garagem nas últimas horas: a rampa, a vaga 12 e o ralo central.',
         NOW() - INTERVAL '2 hours'
  FROM alvo
  RETURNING id, condominio_id
)
INSERT INTO sugestao_agrupamento_ocorrencias (sugestao_id, ocorrencia_id, condominio_id)
SELECT nova.id, unnest(alvo.ids), nova.condominio_id
FROM nova JOIN alvo ON alvo.condominio_id = nova.condominio_id;
