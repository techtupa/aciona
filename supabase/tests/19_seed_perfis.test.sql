-- ORB-60: o seed traz um perfil fictício para cada conta e uma conta provisionada que nasce banida, sem vínculo.
BEGIN;
SELECT plan(6);

SELECT is(
  (SELECT count(*) FROM perfis WHERE id::text LIKE '00000000-0000-0000-0000-0000000000a_'),
  6::bigint,
  'as 6 contas do seed têm perfil'
);
SELECT is(
  (SELECT count(*) FROM perfis p JOIN auth.users u ON u.id = p.id WHERE u.email LIKE '%@teste.local'),
  6::bigint,
  'cada perfil aponta para uma conta do Auth'
);
SELECT is(
  (SELECT count(*) FROM auth.users
   WHERE email LIKE '%@teste.local' AND email <> 'provisionada@teste.local' AND banned_until IS NULL),
  5::bigint,
  'as 5 contas de uso estão ativas'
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

SELECT * FROM finish();
ROLLBACK;
