// Roteiro ponta a ponta do ORB-122 (história ORB-110) e do ORB-144 (consulta do morador) contra o Supabase LOCAL,
// com as contas do seed. Registra relatos fictícios no Vista ("Teste ORB-122: …") com 0, 1 e 2 complementos, como
// moradora e como síndico, e confere o detalhe pela API: texto integral, ordem dos pares, quem registrou, o recorte
// do morador que registrou e quem não tem acesso. Termina com código 1 se algum caso falhar.
//
// O script sobe a própria API (server.mjs, numa porta livre), sem IA: o registro aceita os pares sem chamá-la.
//
// Uso (Supabase local ligado; a API não precisa estar rodando):
//   node --env-file=api/.env api/teste-detalhe.mjs
// Para guardar a evidência, acrescente: | tee docs/evidencias/<data>-orb-122-<assunto>.txt
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { fileURLToPath } from 'node:url';

const {
  SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY,
  TESTE_EMAIL, TESTE_SENHA, TESTE_EMAIL_SINDICO, TESTE_SENHA_SINDICO, TESTE_EMAIL_AURORA, TESTE_SENHA_AURORA,
  TESTE_EMAIL_PRESTADOR, TESTE_SENHA_PRESTADOR,
} = process.env;
const condominioId = Number(process.env.TESTE_CONDOMINIO_ID ?? '1');
const SERVIDOR = fileURLToPath(new URL('./server.mjs', import.meta.url));
// A API sobe sem nenhuma variável OPENAI_*: ao abrir a fila, o lote chamaria a IA.
const SEM_IA = Object.fromEntries(Object.entries(process.env).filter(([nome]) => !nome.startsWith('OPENAI_')));

// Só banco local: não há rota para apagar o que o roteiro registra.
assert.ok(SUPABASE_URL, 'Informe SUPABASE_URL (veja o api/.env.example).');
assert.ok(['127.0.0.1', 'localhost'].includes(new URL(SUPABASE_URL).hostname), 'SUPABASE_URL precisa ser local.');

// Contas do supabase/seed.sql
const conta = (final, nome) => ({ usuario_id: `00000000-0000-0000-0000-0000000000${final}`, nome_completo: nome });
const MARINA = conta('a1', 'Marina Moradora Vista');
const SERGIO = conta('a2', 'Sérgio Síndico Vista');

// Relatos fictícios. O longo tem o tamanho máximo do registro (2000 caracteres) e duas linhas.
const LONGO = `${'Teste ORB-122: relato longo.\n'
  + 'A água desce pela rampa da garagem e já chega ao portão de pedestres. '.repeat(30)}`.slice(0, 1999) + '.';
const DOIS_PARES = [
  { pergunta: 'A água continua correndo agora?', resposta: 'Sim, sem parar.' },
  { pergunta: 'A água chegou a algum equipamento elétrico?', resposta: 'Ainda não.' },
];
const UM_PAR = [{ pergunta: 'Desde quando?', resposta: 'Desde ontem à noite.' }];

// ---------- API local, como processo filho ----------

async function portaLivre() {
  const sonda = createServer().listen(0, '127.0.0.1');
  await once(sonda, 'listening');
  const { port } = sonda.address();
  sonda.close();
  await once(sonda, 'close');
  return port;
}

async function subirApi() {
  const porta = await portaLivre();
  const processo = spawn(process.execPath, [SERVIDOR], {
    env: { ...SEM_IA, PORT: String(porta) },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  process.on('exit', () => processo.kill());
  let saida = '';
  const ler = (texto) => { saida += texto; };
  processo.stdout.setEncoding('utf8').on('data', ler);
  processo.stderr.setEncoding('utf8').on('data', ler);

  await new Promise((resolve, reject) => {
    const prazo = setTimeout(() => reject(new Error('A API não subiu em 10 s.')), 10000);
    const conferir = setInterval(() => {
      if (saida.includes(`listening on port ${porta}`)) {
        clearTimeout(prazo);
        clearInterval(conferir);
        resolve();
      }
    }, 50);
    processo.once('exit', (codigo) => {
      clearTimeout(prazo);
      clearInterval(conferir);
      reject(new Error(`A API encerrou ao subir (código ${codigo}).`));
    });
  });

  return {
    pedir: (caminho, { method = 'GET', token, corpo } = {}) => fetch(`http://127.0.0.1:${porta}${caminho}`, {
      method,
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(corpo !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: corpo !== undefined ? JSON.stringify(corpo) : undefined,
      signal: AbortSignal.timeout(20000),
    }),
    encerrar: () => processo.kill(),
  };
}

// ---------- Apoio ----------

async function entrar(email, senha) {
  assert.ok(email && senha, 'Preencha no api/.env as variáveis de e-mail e senha de teste (veja o api/.env.example).');
  const login = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { apikey: SUPABASE_PUBLISHABLE_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: senha }),
    signal: AbortSignal.timeout(10000),
  });
  const sessao = await login.json();
  assert.equal(login.status, 200, `Login de ${email} falhou: ${sessao.msg ?? sessao.error_description ?? 'sem detalhe'}`);
  return sessao.access_token;
}

async function json(resposta) {
  return { status: resposta.status, corpo: await resposta.json().catch(() => null) };
}

let falhas = 0;
async function caso(nome, verificar) {
  try {
    await verificar();
    console.log(`ok     ${nome}`);
  } catch (erro) {
    falhas += 1;
    console.error(`FALHOU ${nome}\n       ${erro.message.replaceAll('\n', '\n       ')}`);
  }
}
const detalhe = (texto) => console.log(`       ${texto}`);

// ---------- Roteiro ----------

console.log(`Roteiro ORB-122 — ${new Date().toISOString()}`);
console.log(`Supabase: ${SUPABASE_URL} | condomínio do Vista: ${condominioId}\n`);

const api = await subirApi();
const tokens = {};
const registros = {};

const consultar = async (numero, token = tokens.sindico) => json(await api.pedir(`/ocorrencias/${numero}`, { token }));

async function registrar(letra, token, descricao, complementos) {
  const enviado = { condominio_id: condominioId, local: 'Rampa da garagem', descricao, complementos };
  const { status, corpo } = await json(await api.pedir('/ocorrencias', {
    method: 'POST', token, corpo: { ...enviado, id_solicitacao: randomUUID() },
  }));
  assert.equal(status, 201, `O registro deveria responder 201 (veio ${status}).`);
  registros[letra] = { ...enviado, numero: corpo.numero };
  detalhe(`${letra} = ${corpo.numero} | ${descricao.length} caracteres, ${complementos.length} complemento(s)`);
  return registros[letra];
}

// O detalhe que o síndico recebe tem de ser exatamente o que foi enviado.
async function conferirDetalhe({ numero, descricao, local, complementos }, autor) {
  const { status, corpo } = await consultar(numero);
  assert.equal(status, 200);
  const { criado_em: criadoEm, historico, ...resto } = corpo;
  assert.ok(!Number.isNaN(Date.parse(criadoEm)), 'O detalhe precisa ter a data do registro.');
  assert.deepEqual(resto, {
    papel: 'sindico',
    numero,
    condominio_id: condominioId,
    condominio: 'Vista',
    local,
    resumo: descricao.slice(0, 120),
    status: 'registrada',
    descricao,
    complementos: complementos.map((par, indice) => ({ ordem: indice + 1, ...par })),
    registrado_por: autor,
    conclusao: null,
  });
  assert.deepEqual(historico, [{ tipo: 'registro', autor, criado_em: criadoEm }]);
  detalhe(`GET ${numero}: 200, descrição com ${corpo.descricao.length} caracteres, ordem dos pares ` +
    `[${corpo.complementos.map((c) => c.ordem).join(', ')}], registrado por ${corpo.registrado_por.nome_completo}`);
}

await caso('0. logins do seed (moradora e síndico do Vista, síndico só do Aurora, prestador de conta ativa)', async () => {
  tokens.morador = await entrar(TESTE_EMAIL, TESTE_SENHA);
  tokens.sindico = await entrar(TESTE_EMAIL_SINDICO, TESTE_SENHA_SINDICO);
  tokens.aurora = await entrar(TESTE_EMAIL_AURORA, TESTE_SENHA_AURORA);
  tokens.prestador = await entrar(TESTE_EMAIL_PRESTADOR, TESTE_SENHA_PRESTADOR);
  detalhe(`${TESTE_EMAIL}, ${TESTE_EMAIL_SINDICO}, ${TESTE_EMAIL_AURORA}, ${TESTE_EMAIL_PRESTADOR}`);
});

await caso('1. relato longo com duas respostas, da moradora: texto integral e pares em ordem', async () => {
  await conferirDetalhe(await registrar('A', tokens.morador, LONGO, DOIS_PARES), MARINA);
});

await caso('2. relato com uma resposta', async () => {
  const registro = await registrar('B', tokens.morador, 'Teste ORB-122: luz do hall piscando.', UM_PAR);
  await conferirDetalhe(registro, MARINA);
});

await caso('3. relato sem respostas: complementos vem como lista vazia', async () => {
  const registro = await registrar('C', tokens.morador, 'Teste ORB-122: portão da garagem sem fechar.', []);
  await conferirDetalhe(registro, MARINA);
});

await caso('4. relato com respostas registrado pelo síndico: quem registrou é o síndico', async () => {
  const registro = await registrar('D', tokens.sindico, 'Teste ORB-122: câmera da entrada desligada.', DOIS_PARES);
  await conferirDetalhe(registro, SERGIO);
});

await caso('5. as quatro estão na primeira página da fila, com o resumo de até 120 caracteres', async () => {
  const { status, corpo } = await json(await api.pedir(`/ocorrencias?condominio_id=${condominioId}`, { token: tokens.sindico }));
  assert.equal(status, 200);
  for (const { numero, descricao } of Object.values(registros)) {
    const item = corpo.ocorrencias.find((o) => o.numero === numero);
    assert.ok(item, `${numero} deveria estar na primeira página da fila.`);
    assert.equal(item.resumo, descricao.slice(0, 120));
  }
});

const NAO_ENCONTRADA = { error: 'nao_encontrada', mensagem: 'Ocorrência não encontrada.' };

await caso('6. o síndico do Aurora recebe 404, igual a um número que não existe', async () => {
  const doVista = await consultar(registros.A.numero, tokens.aurora);
  const inexistente = await consultar('AC-9999999', tokens.aurora);
  detalhe(`${registros.A.numero}: ${doVista.status} ${JSON.stringify(doVista.corpo)}`);
  assert.deepEqual(doVista, { status: 404, corpo: NAO_ENCONTRADA });
  assert.deepEqual(inexistente, doVista);
});

await caso('7. moradora: 200 na que ela registrou, só com os campos de consulta, e 404 na de outra pessoa', async () => {
  const propria = await consultar(registros.A.numero, tokens.morador);
  const alheia = await consultar(registros.D.numero, tokens.morador);
  detalhe(`${registros.A.numero}: ${propria.status} ${JSON.stringify(propria.corpo)} | ${registros.D.numero}: ${alheia.status}`);
  assert.equal(propria.status, 200);
  const { criado_em: criadoEm, ultima_atualizacao: ultimaAtualizacao, ...resto } = propria.corpo;
  assert.ok(!Number.isNaN(Date.parse(criadoEm)), 'O detalhe do morador precisa ter a data do registro.');
  assert.equal(ultimaAtualizacao, criadoEm, 'Sem eventos, ultima_atualizacao deve ser o criado_em.');
  assert.deepEqual(resto, {
    papel: 'morador',
    numero: registros.A.numero,
    condominio_id: condominioId,
    condominio: 'Vista',
    local: registros.A.local,
    resumo: registros.A.descricao.slice(0, 120),
    status: 'registrada',
    conclusao: null,
  });
  for (const interno of ['descricao', 'complementos', 'registrado_por', 'historico']) {
    assert.equal(Object.hasOwn(propria.corpo, interno), false, `Não deveria expor ${interno} ao morador.`);
  }
  assert.deepEqual(alheia, { status: 404, corpo: NAO_ENCONTRADA });
});

await caso('8. prestador de conta ativa recebe 404', async () => {
  const resposta = await consultar(registros.A.numero, tokens.prestador);
  detalhe(`${registros.A.numero}: ${resposta.status} ${JSON.stringify(resposta.corpo)}`);
  assert.deepEqual(resposta, { status: 404, corpo: NAO_ENCONTRADA });
});

api.encerrar();

console.log(`\nOcorrências de teste: ${Object.entries(registros).map(([letra, r]) => `${letra} ${r.numero}`).join(', ')}`);
if (falhas > 0) {
  console.error(`${falhas} caso(s) com falha.`);
  process.exitCode = 1;
} else {
  console.log('Roteiro ORB-122 OK.');
}
