// Roteiro ponta a ponta do ORB-93 (história ORB-90) contra o Supabase LOCAL, com as contas do seed.
// Confere a sugestão de agrupamento do seed, quem fica de fora, o acesso por perfil, o conjunto alterado, a
// confirmação (com reenvio em paralelo), a persistência e a rejeição. Termina com código 1 se algum caso falhar.
//
// A confirmação não tem volta: rode num banco com o seed recém-aplicado.
//
// O script sobe a própria API (server.mjs, numa porta livre), sem IA. A segunda sugestão, para rejeitar, é criada
// pela função registrar_sugestao_agrupamento com o token do síndico, como a IA fará.
//
// Uso (Supabase local ligado; a API não precisa estar rodando):
//   node --env-file=api/.env api/teste-agrupamento.mjs
// Para guardar a evidência, acrescente: | tee docs/evidencias/<data>-orb-93-<assunto>.txt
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

// Só banco local: não há rota para desfazer o que o roteiro grava.
assert.ok(SUPABASE_URL, 'Informe SUPABASE_URL (veja o api/.env.example).');
assert.ok(['127.0.0.1', 'localhost'].includes(new URL(SUPABASE_URL).hostname), 'SUPABASE_URL precisa ser local.');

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

console.log(`Roteiro ORB-93 — ${new Date().toISOString()}`);
console.log(`Supabase: ${SUPABASE_URL} | condomínio do Vista: ${condominioId}\n`);

const api = await subirApi();
const tokens = {};
const base = `/condominios/${condominioId}`;
let sugestao;
let incidente;
let numeros = [];

const pedir = async (caminho, opcoes = {}) => json(await api.pedir(caminho, { token: tokens.sindico, ...opcoes }));
const pendentes = async () => {
  const { status, corpo } = await pedir(`${base}/sugestoes-agrupamento`);
  assert.equal(status, 200);
  return corpo.sugestoes;
};
const decidir = (id, decisao, retrato, opcoes) =>
  pedir(`${base}/sugestoes-agrupamento/${id}/${decisao}`, { method: 'POST', corpo: { base: retrato }, ...opcoes });
// Todas as páginas da fila, como "Mostrar mais ocorrências".
async function fila(token = tokens.sindico) {
  const itens = [];
  for (let pagina = 1; ; pagina += 1) {
    const { status, corpo } = await pedir(`/ocorrencias?condominio_id=${condominioId}&pagina=${pagina}`, { token });
    assert.equal(status, 200);
    itens.push(...corpo.ocorrencias);
    if (pagina * corpo.por_pagina >= corpo.total) return itens.map((o) => o.numero);
  }
}
async function registrar(descricao) {
  const { status, corpo } = await pedir('/ocorrencias', {
    method: 'POST',
    token: tokens.morador,
    corpo: { condominio_id: condominioId, local: 'Hall do bloco A', descricao, id_solicitacao: randomUUID() },
  });
  assert.equal(status, 201);
  return corpo.numero;
}
const SUGESTAO_ALTERADA = { status: 409, corpo: { error: 'sugestao_alterada' } };

await caso('0. logins do seed (moradora e síndico do Vista, síndico só do Aurora, prestador de conta ativa)', async () => {
  tokens.morador = await entrar(TESTE_EMAIL, TESTE_SENHA);
  tokens.sindico = await entrar(TESTE_EMAIL_SINDICO, TESTE_SENHA_SINDICO);
  tokens.aurora = await entrar(TESTE_EMAIL_AURORA, TESTE_SENHA_AURORA);
  tokens.prestador = await entrar(TESTE_EMAIL_PRESTADOR, TESTE_SENHA_PRESTADOR);
});

await caso('1. a sugestão do seed tem os três de alagamento; ficam fora o resolvido, o da pia e o do Aurora', async () => {
  const lista = await pendentes();
  assert.equal(lista.length, 1, 'Rode num banco com o seed recém-aplicado.');
  [sugestao] = lista;
  numeros = sugestao.relatos.map((r) => r.numero);
  assert.equal(numeros.length, 3);
  assert.ok(sugestao.relatos.every((r) => r.local.startsWith('Garagem, subsolo 1') && r.status === 'registrada'));
  detalhe(`sugestão ${sugestao.id} "${sugestao.titulo}": ${numeros.join(', ')}`);
});

await caso('2. analisar responde com as pendentes (sem a IA do PR 2, analisada: false)', async () => {
  const { status, corpo } = await pedir(`${base}/sugestoes-agrupamento/analisar`, { method: 'POST' });
  assert.equal(status, 200);
  assert.equal(corpo.analisada, false);
  assert.deepEqual(corpo.sugestoes.map((s) => s.id), [sugestao.id]);
});

await caso('3. moradora, prestador e síndico do Aurora recebem 403 no Vista; pelo Aurora, a sugestão é 404', async () => {
  for (const quem of ['morador', 'prestador', 'aurora']) {
    const token = tokens[quem];
    const leituras = [
      await pedir(`${base}/sugestoes-agrupamento`, { token }),
      await pedir(`${base}/incidentes`, { token }),
      await decidir(sugestao.id, 'confirmacao', sugestao.base, { token }),
    ];
    detalhe(`${quem}: ${leituras.map((r) => r.status).join(', ')}`);
    assert.deepEqual(leituras.map((r) => r.status), [403, 403, 403]);
  }
  const outro = await pedir(`/condominios/2/sugestoes-agrupamento/${sugestao.id}/confirmacao`, {
    method: 'POST', token: tokens.aurora, corpo: { base: sugestao.base },
  });
  assert.equal(outro.status, 404);
});

await caso('4. um relato resolvido muda a base: a antiga recebe 409 e a releitura traz o status novo', async () => {
  const conclusao = await pedir(`/ocorrencias/${numeros[2]}/conclusao`, { method: 'POST', corpo: { nota: 'Ralo desentupido.' } });
  assert.equal(conclusao.status, 200);
  assert.deepEqual(await decidir(sugestao.id, 'confirmacao', sugestao.base), SUGESTAO_ALTERADA);
  const [atual] = await pendentes();
  assert.notEqual(atual.base, sugestao.base);
  assert.equal(atual.relatos.find((r) => r.numero === numeros[2]).status, 'resolvida');
  sugestao = atual;
});

await caso('5. duas confirmações em paralelo criam um incidente só, com os três protocolos', async () => {
  const respostas = await Promise.all([1, 2].map(() => decidir(sugestao.id, 'confirmacao', sugestao.base)));
  detalhe(respostas.map((r) => `${r.status} alterado=${r.corpo?.alterado}`).join(' | '));
  assert.deepEqual(respostas.map((r) => r.status), [200, 200]);
  assert.deepEqual(respostas.map((r) => r.corpo.alterado).sort(), [false, true]);
  assert.equal(respostas[0].corpo.incidente.id, respostas[1].corpo.incidente.id);
  incidente = respostas[0].corpo.incidente;
  assert.deepEqual(incidente.relatos.map((r) => r.numero), numeros);
  assert.deepEqual(await decidir(sugestao.id, 'rejeicao', sugestao.base), SUGESTAO_ALTERADA);
});

await caso('6. relendo: o incidente com quem confirmou, os relatos fora da fila e o detalhe de cada um', async () => {
  const { corpo } = await pedir(`${base}/incidentes`);
  assert.deepEqual(corpo.incidentes.map((i) => i.id), [incidente.id]);
  assert.deepEqual(corpo.incidentes[0].relatos.map((r) => r.numero), numeros);
  assert.equal(corpo.incidentes[0].confirmado_por.nome_completo, 'Sérgio Síndico Vista');
  assert.deepEqual(await pendentes(), []);
  const naFila = await fila();
  assert.ok(numeros.every((n) => !naFila.includes(n)), 'Os agrupados saem da fila do síndico.');
  for (const numero of numeros) assert.equal((await pedir(`/ocorrencias/${numero}`)).corpo.numero, numero);
  assert.ok((await fila(tokens.morador)).includes(numeros[0]), 'Para a moradora, nada muda.');
});

await caso('7. rejeitar um conjunto inadequado mantém os relatos separados; repetir não muda; confirmar depois é 409', async () => {
  const relatos = [await registrar('Teste ORB-93: lâmpada apagada no hall.'), await registrar('Teste ORB-93: interfone mudo.')];
  const criada = await fetch(`${SUPABASE_URL}/rest/v1/rpc/registrar_sugestao_agrupamento`, {
    method: 'POST',
    headers: { apikey: SUPABASE_PUBLISHABLE_KEY, Authorization: `Bearer ${tokens.sindico}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_condominio_id: condominioId, p_numeros: relatos, p_titulo: 'Conjunto inadequado', p_motivo: 'Teste ORB-93.' }),
    signal: AbortSignal.timeout(10000),
  });
  assert.equal(criada.status, 200);
  const [ruim] = await pendentes();
  assert.deepEqual(ruim.relatos.map((r) => r.numero), relatos);
  const primeira = await decidir(ruim.id, 'rejeicao', ruim.base);
  const segunda = await decidir(ruim.id, 'rejeicao', ruim.base);
  assert.deepEqual(primeira, { status: 200, corpo: { id: ruim.id, estado: 'rejeitada', alterado: true } });
  assert.equal(segunda.corpo.alterado, false);
  assert.deepEqual(await decidir(ruim.id, 'confirmacao', ruim.base), SUGESTAO_ALTERADA);
  assert.deepEqual(await pendentes(), []);
  const naFila = await fila();
  assert.ok(relatos.every((n) => naFila.includes(n)));
  detalhe(`rejeitada: ${relatos.join(', ')}`);
});

api.encerrar();

if (falhas > 0) {
  console.error(`\n${falhas} caso(s) com falha.`);
  process.exitCode = 1;
} else {
  console.log('\nRoteiro ORB-93 OK.');
}
