// ORB-87: integração com o provedor de IA (formato /chat/completions), sempre com fetch falso.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { criarIntegracaoIa } from '../src/integracoes/ia.mjs';

const CHAVE = 'sk-teste-chave-falsa-1234567890';
const MENSAGENS = [{ role: 'system', content: 'regras' }, { role: 'user', content: 'Local: <<<Hall>>>' }];
const FORMATO = { type: 'json_schema', json_schema: { name: 'x', strict: true, schema: { type: 'object' } } };

function respostaFalsa(status, corpo) {
  return async () => new Response(typeof corpo === 'string' ? corpo : JSON.stringify(corpo), { status });
}

function integracao(fetchFalso, extra = {}) {
  return criarIntegracaoIa({
    baseUrl: 'https://provedor.teste/v1/',
    chave: CHAVE,
    modelo: 'modelo-teste',
    timeoutMs: 1000,
    fetch: fetchFalso,
    ...extra,
  });
}

test('sem endereço, chave ou modelo a integração fica desligada e não chama o provedor', async () => {
  for (const faltando of ['baseUrl', 'chave', 'modelo']) {
    let chamou = false;
    const ia = integracao(async () => { chamou = true; }, { [faltando]: '' });
    assert.equal(ia.ativa, false, faltando);
    const r = await ia.completar({ mensagens: MENSAGENS, formato: FORMATO });
    assert.equal(r.status, 'desligada', faltando);
    assert.equal(chamou, false, faltando);
  }
});

test('o pedido leva model, messages e response_format, sem temperature; reasoning_effort só com valor', async () => {
  let pedido;
  const ia = integracao(async (url, init) => {
    pedido = { url, init, corpo: JSON.parse(init.body) };
    return new Response(JSON.stringify({
      choices: [{ message: { content: '{"categoria":"eletrica","motivo":"Lâmpada queimada."}' } }],
      usage: { prompt_tokens: 300, completion_tokens: 20 },
    }), { status: 200 });
  }, { reasoningEffort: 'none' });

  assert.equal(ia.ativa, true);
  assert.equal(ia.modelo, 'modelo-teste');
  const r = await ia.completar({ mensagens: MENSAGENS, formato: FORMATO });
  assert.equal(r.status, 'ok');
  assert.equal(r.conteudo, '{"categoria":"eletrica","motivo":"Lâmpada queimada."}');
  assert.deepEqual(r.usage, { prompt_tokens: 300, completion_tokens: 20 });
  assert.equal(typeof r.duracaoMs, 'number');
  assert.equal(pedido.url, 'https://provedor.teste/v1/chat/completions');
  assert.equal(pedido.init.method, 'POST');
  assert.equal(pedido.init.headers.Authorization, `Bearer ${CHAVE}`);
  assert.deepEqual(pedido.corpo, { model: 'modelo-teste', messages: MENSAGENS, response_format: FORMATO, reasoning_effort: 'none' });

  await integracao(async (url, init) => {
    pedido = JSON.parse(init.body);
    return new Response('{"choices":[{"message":{"content":"{}"}}]}', { status: 200 });
  }).completar({ mensagens: MENSAGENS, formato: FORMATO });
  assert.deepEqual(Object.keys(pedido), ['model', 'messages', 'response_format']);
});

test('timeout devolve status timeout', async () => {
  // O timer do AbortSignal.timeout não segura o processo; num fetch real o socket aberto segura.
  // Aqui um timer comum faz esse papel, para o teste não terminar antes do timeout.
  const fetchLento = (url, init) => new Promise((resolve, reject) => {
    const socketFalso = setTimeout(() => resolve(new Response('{}')), 5000);
    init.signal.addEventListener('abort', () => {
      clearTimeout(socketFalso);
      reject(init.signal.reason);
    });
  });
  const r = await integracao(fetchLento, { timeoutMs: 30 }).completar({ mensagens: MENSAGENS, formato: FORMATO });
  assert.equal(r.status, 'timeout');
  assert.equal(r.conteudo, null);
  assert.ok(r.duracaoMs >= 25);
});

test('timeoutMs por chamada sobrescreve o prazo padrão da integração', async () => {
  const fetchLento = (url, init) => new Promise((resolve, reject) => {
    const socketFalso = setTimeout(() => resolve(new Response('{}')), 6000);
    init.signal.addEventListener('abort', () => {
      clearTimeout(socketFalso);
      reject(init.signal.reason);
    });
  });
  const r = await integracao(fetchLento, { timeoutMs: 5000 }).completar({
    mensagens: MENSAGENS, formato: FORMATO, timeoutMs: 30,
  });
  assert.equal(r.status, 'timeout');
  assert.equal(r.conteudo, null);
  assert.ok(r.duracaoMs >= 25);
  assert.ok(r.duracaoMs < 1000);
});

test('erro HTTP devolve erro_http sem a chave na mensagem', async () => {
  const r = await integracao(respostaFalsa(401, {
    error: { message: `Incorrect API key provided: ${CHAVE}. Also sk-proj-****abcd.`, param: null, code: 'invalid_api_key' },
  })).completar({ mensagens: MENSAGENS, formato: FORMATO });
  assert.equal(r.status, 'erro_http');
  assert.equal(r.erro.http, 401);
  assert.equal(r.erro.codigo, 'invalid_api_key');
  assert.ok(!r.erro.mensagem.includes('sk-'));
  assert.ok(!JSON.stringify(r).includes(CHAVE));
});

test('parâmetro recusado vem identificado no erro', async () => {
  const r = await integracao(respostaFalsa(400, {
    error: { message: "Unsupported value: 'reasoning_effort'", param: 'reasoning_effort', code: 'unsupported_value' },
  })).completar({ mensagens: MENSAGENS, formato: FORMATO });
  assert.equal(r.status, 'erro_http');
  assert.equal(r.erro.param, 'reasoning_effort');
});

test('falha de rede vira erro_http sem lançar e sem a chave', async () => {
  const r = await integracao(async () => { throw new TypeError(`fetch failed ${CHAVE}`); })
    .completar({ mensagens: MENSAGENS, formato: FORMATO });
  assert.equal(r.status, 'erro_http');
  assert.ok(!r.erro.mensagem.includes(CHAVE));
});

test('HTTP 200 sem conteúdo devolve resposta_invalida', async () => {
  for (const corpo of [{ choices: [] }, 'não é json', { choices: [{ message: { content: '' } }] }]) {
    const r = await integracao(respostaFalsa(200, corpo)).completar({ mensagens: MENSAGENS, formato: FORMATO });
    assert.equal(r.status, 'resposta_invalida');
  }
});
