-- ORB-60: o seed traz um perfil fictício para cada conta, uma conta provisionada que nasce banida e sem vínculo,
-- e um prestador do Vista com a conta bloqueada, com Elétrica e Hidráulica. A moradora do Vista tem Jardinagem.
-- ORB-111: mais duas contas ativas e sem área: um prestador só no Vista e a Ana, prestadora no Vista e moradora no Aurora.
-- ORB-118: o João, prestador de conta ativa só no Vista, com Elétrica.
BEGIN;
SELECT plan(19);

SELECT is(
  (SELECT count(*) FROM perfis WHERE id::text LIKE '00000000-0000-0000-0000-0000000000a_'),
  10::bigint,
  'as 10 contas do seed têm perfil'
);
SELECT is(
  (SELECT count(*) FROM perfis p JOIN auth.users u ON u.id = p.id WHERE u.email LIKE '%@teste.local'),
  10::bigint,
  'cada perfil aponta para uma conta do Auth'
);
SELECT is(
  (SELECT count(*) FROM auth.users
   WHERE email LIKE '%@teste.local' AND email NOT IN ('provisionada@teste.local', 'prestador.vista@teste.local') AND banned_until IS NULL),
  8::bigint,
  'as 8 contas de uso estão ativas'
);
SELECT is(
  (SELECT banned_until FROM auth.users WHERE email = 'provisionada@teste.local'),
  '2999-12-31 00:00:00+00'::timestamptz,
  'a conta provisionada nasce banida, com data distante'
);
SELECT is(
  (SELECT count(*) FROM vinculos WHERE usuario_id = '00000000-0000-0000-0000-0000000000a6'),
  0::bigint,
  'a conta provisionada ainda não tem vínculo'
);
SELECT is(
  (SELECT count(*) FROM auth.identities WHERE user_id = '00000000-0000-0000-0000-0000000000a6' AND provider = 'email'),
  1::bigint,
  'a conta provisionada tem identidade de e-mail, para o login ser recusado por banimento'
);

SELECT is(
  (SELECT banned_until FROM auth.users WHERE email = 'prestador.vista@teste.local'),
  '2999-12-31 00:00:00+00'::timestamptz,
  'o prestador do Vista tem a conta bloqueada'
);
SELECT results_eq(
  $$ SELECT c.nome::text, v.papel::text FROM vinculos v JOIN condominios c ON c.id = v.condominio_id
     WHERE v.usuario_id = '00000000-0000-0000-0000-0000000000a7' $$,
  $$ VALUES ('Vista', 'prestador') $$,
  'o prestador é prestador só no Vista'
);
SELECT results_eq(
  $$ SELECT a.slug::text FROM vinculos_areas va JOIN areas_atendimento a ON a.id = va.area_id
     WHERE va.usuario_id = '00000000-0000-0000-0000-0000000000a7' ORDER BY a.slug $$,
  $$ VALUES ('eletrica'), ('hidraulica') $$,
  'o prestador tem Elétrica e Hidráulica'
);
SELECT results_eq(
  $$ SELECT a.slug::text FROM vinculos_areas va JOIN areas_atendimento a ON a.id = va.area_id
     WHERE va.usuario_id = '00000000-0000-0000-0000-0000000000a1' $$,
  $$ VALUES ('jardinagem-e-areas-externas') $$,
  'a moradora do Vista tem uma área'
);
SELECT is((SELECT count(*) FROM vinculos_areas), 4::bigint, 'o seed associa só essas 3 áreas e a do João');

-- ORB-111
SELECT results_eq(
  $$ SELECT c.nome::text, v.papel::text FROM vinculos v JOIN condominios c ON c.id = v.condominio_id
     WHERE v.usuario_id = '00000000-0000-0000-0000-0000000000a8' $$,
  $$ VALUES ('Vista', 'prestador') $$,
  'o prestador ativo é prestador só no Vista'
);
SELECT results_eq(
  $$ SELECT c.nome::text, v.papel::text FROM vinculos v JOIN condominios c ON c.id = v.condominio_id
     WHERE v.usuario_id = '00000000-0000-0000-0000-0000000000a9' ORDER BY c.nome $$,
  $$ VALUES ('Aurora', 'morador'), ('Vista', 'prestador') $$,
  'a Ana é moradora no Aurora e prestadora no Vista'
);
SELECT is(
  (SELECT count(*) FROM auth.users
   WHERE email IN ('prestador.ativo@teste.local', 'ana.vista.aurora@teste.local') AND banned_until IS NULL),
  2::bigint,
  'o prestador ativo e a Ana estão com a conta ativa'
);
SELECT is(
  (SELECT count(*) FROM vinculos_areas WHERE usuario_id IN
    ('00000000-0000-0000-0000-0000000000a8', '00000000-0000-0000-0000-0000000000a9')),
  0::bigint,
  'o prestador ativo e a Ana não têm área'
);

-- ORB-118
SELECT results_eq(
  $$ SELECT c.nome::text, v.papel::text FROM vinculos v JOIN condominios c ON c.id = v.condominio_id
     WHERE v.usuario_id = '00000000-0000-0000-0000-0000000000aa' $$,
  $$ VALUES ('Vista', 'prestador') $$,
  'o João é prestador só no Vista'
);
SELECT results_eq(
  $$ SELECT a.slug::text FROM vinculos_areas va JOIN areas_atendimento a ON a.id = va.area_id
     WHERE va.usuario_id = '00000000-0000-0000-0000-0000000000aa' $$,
  $$ VALUES ('eletrica') $$,
  'o João tem só a Elétrica'
);
SELECT is(
  (SELECT count(*) FROM auth.users WHERE email = 'prestador.eletrica@teste.local' AND banned_until IS NULL),
  1::bigint,
  'o João está com a conta ativa'
);
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a2","role":"authenticated"}';
SELECT results_eq(
  $$ SELECT nome_completo, papel FROM pessoas_elegiveis((SELECT id FROM condominios WHERE nome = 'Vista')) $$,
  $$ VALUES ('João Lima', 'prestador'), ('Marina Moradora Vista', 'morador'), ('Paulo Prestador Vista', 'prestador') $$,
  'o síndico do Vista vê as três pessoas elegíveis, inclusive o prestador com a conta bloqueada'
);

SELECT * FROM finish();
ROLLBACK;
