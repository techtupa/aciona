// Roteiro ponta a ponta do ORB-134 (história ORB-21) contra o Supabase LOCAL, com as contas do seed.
// Conclui ocorrências fictícias do Vista como síndico e como responsável, confere a fila, o detalhe e o histórico,
// quem não pode, a nota, o reenvio, a concorrência e uma resolvida antiga. Termina com código 1 se algum caso falhar.
//
// A conclusão não tem volta, e o caso do vínculo perdido apaga o da moradora do Vista: rode num banco com o seed
// recém-aplicado e reaplique-o depois. O vínculo é apagado por psql, no endereço de TESTE_DB_URL.
//
// O script sobe a própria API (server.mjs, numa porta livre), sem IA.
//
// Uso (Supabase local ligado; a API não precisa estar rodando):
//   TESTE_DB_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres \
//     node --env-file=api/.env api/teste-conclusao.mjs
// Para guardar a evidência, acrescente: | tee docs/evidencias/<data>-orb-134-<assunto>.txt
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { fileURLToPath } from 'node:url';

const {
  SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, TESTE_DB_URL,
  TESTE_EMAIL, TESTE_SENHA, TESTE_EMAIL_SINDICO, TESTE_SENHA_SINDICO, TESTE_EMAIL_AURORA, TESTE_SENHA_AURORA,
  TESTE_EMAIL_PRESTADOR, TESTE_SENHA_PRESTADOR,
} = process.env;
const condominioId = Number(process.env.TESTE_CONDOMINIO_ID ?? '1');
const SERVIDOR = fileURLToPath(new URL('./server.mjs', import.meta.url));
// A API sobe sem nenhuma variável OPENAI_*: ao abrir a fila, o lote chamaria a IA.
const SEM_IA = Object.fromEntries(Object.entries(process.env).filter(([nome]) => !nome.startsWith('OPENAI_')));

// Só banco local: o roteiro grava o que não se desfaz e apaga um vínculo.
for (const [nome, endereco] of Object.entries({ SUPABASE_URL, TESTE_DB_URL })) {
  assert.ok(endereco, `Informe ${nome} (veja o cabeçalho do roteiro).`);
  assert.ok(['127.0.0.1', 'localhost'].includes(new URL(endereco).hostname), `${nome} precisa ser local.`);
}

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

console.log(`Roteiro ORB-134 — ${new Date().toISOString()}`);
console.log(`Supabase: ${SUPABASE_URL} | condomínio do Vista: ${condominioId}\n`);

const api = await subirApi();
const tokens = {};
// Do seed: a Marina (moradora com área, conta ativa) e o Paulo (prestador, conta bloqueada).
const MARINA = '00000000-0000-0000-0000-0000000000a1';
const PAULO = '00000000-0000-0000-0000-0000000000a7';
const SERGIO = 'Sérgio Síndico Vista';

const pedir = async (caminho, opcoes = {}) => json(await api.pedir(caminho, { token: tokens.sindico, ...opcoes }));
const concluir = (numero, nota, token = tokens.sindico) =>
  pedir(`/ocorrencias/${numero}/conclusao`, { method: 'POST', token, corpo: { nota } });
const ler = async (numero) => (await pedir(`/ocorrencias/${numero}`)).corpo;
async function registrar(descricao, delegarPara) {
  const { status, corpo } = await pedir('/ocorrencias', {
    method: 'POST',
    token: tokens.morador,
    corpo: {
      condominio_id: condominioId, local: 'Hall do bloco A', descricao: `Teste ORB-134: ${descricao}`,
      id_solicitacao: randomUUID(),
    },
  });
  assert.equal(status, 201);
  if (delegarPara) {
    const envio = await pedir(`/ocorrencias/${corpo.numero}/encaminhamento`, {
      method: 'PUT', corpo: { acao: 'delegar', usuario_id: delegarPara },
    });
    assert.equal(envio.status, 200);
  }
  detalhe(corpo.numero);
  return corpo.numero;
}
async function naFila(numero) {
  const { corpo } = await pedir(`/ocorrencias?condominio_id=${condominioId}`);
  return corpo.ocorrencias.find((o) => o.numero === numero);
}
const tipos = async (numero) => (await ler(numero)).historico.map((e) => e.tipo);

await caso('0. logins do seed', async () => {
  tokens.morador = await entrar(TESTE_EMAIL, TESTE_SENHA);
  tokens.sindico = await entrar(TESTE_EMAIL_SINDICO, TESTE_SENHA_SINDICO);
  tokens.aurora = await entrar(TESTE_EMAIL_AURORA, TESTE_SENHA_AURORA);
  tokens.prestador = await entrar(TESTE_EMAIL_PRESTADOR, TESTE_SENHA_PRESTADOR);
});

let encaminhada;
await caso('1. nota vazia, só com espaços ou longa demais: 400, e nada muda', async () => {
  encaminhada = await registrar('lâmpada apagada.', PAULO);
  for (const nota of ['', '   \n ', 'x'.repeat(1001)]) {
    const { status, corpo } = await concluir(encaminhada, nota);
    assert.equal(status, 400);
    assert.ok(corpo.campos.nota);
  }
  assert.equal((await ler(encaminhada)).status, 'em_andamento');
});

await caso('2. quem não pode: moradora 403; prestador sem atribuição e síndico só do Aurora 404', async () => {
  const respostas = [];
  for (const quem of ['morador', 'prestador', 'aurora']) respostas.push((await concluir(encaminhada, 'x', tokens[quem])).status);
  detalhe(respostas.join(', '));
  assert.deepEqual(respostas, [403, 404, 404]);
  assert.deepEqual(await tipos(encaminhada), ['registro', 'encaminhamento']);
});

await caso('3. o síndico conclui a encaminhada: Resolvida na fila e no detalhe, com autor, data e encaminhamento', async () => {
  const { status, corpo } = await concluir(encaminhada, '  Lâmpada trocada.  ');
  assert.equal(status, 200);
  assert.equal(corpo.alterado, true);
  const relida = await ler(encaminhada);
  assert.equal(relida.status, 'resolvida');
  assert.equal(relida.conclusao.nota, 'Lâmpada trocada.');
  assert.equal(relida.conclusao.autor.nome_completo, SERGIO);
  assert.deepEqual(relida.historico.map((e) => e.tipo), ['registro', 'encaminhamento', 'conclusao']);
  assert.equal(relida.historico[0].autor.nome_completo, 'Marina Moradora Vista');
  assert.equal(relida.historico[0].criado_em, relida.criado_em);
  assert.equal(relida.historico[1].responsavel.usuario_id, PAULO);
  assert.equal((await naFila(encaminhada)).status, 'resolvida');
});

await caso('4. reenvio não grava de novo; outra nota é 409', async () => {
  const igual = await concluir(encaminhada, 'Lâmpada trocada.');
  assert.deepEqual([igual.status, igual.corpo.alterado], [200, false]);
  assert.deepEqual(await concluir(encaminhada, 'Outra.'), { status: 409, corpo: { error: 'ocorrencia_concluida' } });
});

await caso('5. o responsável ativo conclui, sem receber o histórico', async () => {
  const numero = await registrar('tomada sem energia.', MARINA);
  const { status, corpo } = await concluir(numero, 'Tomada trocada.', tokens.morador);
  assert.equal(status, 200);
  assert.equal(corpo.historico, null);
  assert.equal((await ler(numero)).conclusao.autor.usuario_id, MARINA);
});

await caso('6. duas conclusões diferentes em paralelo: uma grava e a outra recebe 409', async () => {
  const numero = await registrar('interfone mudo.');
  const respostas = await Promise.all([concluir(numero, 'Primeira.'), concluir(numero, 'Segunda.')]);
  detalhe(respostas.map((r) => r.status).join(' | '));
  assert.deepEqual(respostas.map((r) => r.status).sort(), [200, 409]);
  assert.deepEqual(await tipos(numero), ['registro', 'conclusao']);
});

await caso('7. resolvida antiga, sem eventos: só o registro, conclusao null e 409 ao tentar', async () => {
  const { corpo } = await pedir(`/ocorrencias?condominio_id=${condominioId}`);
  let antiga;
  for (const item of corpo.ocorrencias.filter((o) => o.status === 'resolvida')) {
    const lida = await ler(item.numero);
    if (!lida.conclusao) { antiga = lida; break; }
  }
  assert.ok(antiga, 'O seed deveria ter resolvidas sem conclusão.');
  detalhe(antiga.numero);
  assert.deepEqual(antiga.historico.map((e) => e.tipo), ['registro']);
  assert.equal((await concluir(antiga.numero, 'x')).status, 409);
});

await caso('8. o responsável que perdeu o vínculo recebe 404, e o síndico conclui no próprio nome', async () => {
  const numero = await registrar('porta emperrada.', MARINA);
  execFileSync('psql', ['-d', TESTE_DB_URL, '-XAtqc',
    `DELETE FROM vinculos WHERE usuario_id = '${MARINA}' AND condominio_id = ${condominioId}`], { stdio: 'pipe' });
  assert.equal((await concluir(numero, 'Porta ajustada.', tokens.morador)).status, 404);
  const { status, corpo } = await concluir(numero, 'Porta ajustada.');
  assert.equal(status, 200);
  assert.equal(corpo.conclusao.autor.nome_completo, SERGIO);
});

api.encerrar();

if (falhas > 0) {
  console.error(`\n${falhas} caso(s) com falha.`);
  process.exitCode = 1;
} else {
  console.log('\nRoteiro ORB-134 OK.');
}
