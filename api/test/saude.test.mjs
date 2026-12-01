import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { ORIGEM, REVISAO, iniciarApi, iniciarCenario } from './apoio/api.mjs';
import { conferirCors, conferirJson } from './apoio/conferir.mjs';

describe('/health', () => {
  let cenario;
  before(async () => { cenario = await iniciarCenario(); });
  after(() => cenario.encerrar());

  test('GET devolve status, service e revision na raiz, sem CORS e sem consultar o Supabase', async () => {
    const resposta = await cenario.api.pedir('/health');
    await conferirJson(resposta, 200, { status: 'ok', service: 'aciona-api', revision: REVISAO }, { origem: null });
    assert.equal(cenario.supabase.pedidos.length, 0);
  });

  test('GET ignora parâmetros na URL', async () => {
    const resposta = await cenario.api.pedir('/health?agora=1', { token: null, origem: null });
    assert.equal(resposta.status, 200);
  });

  for (const method of ['POST', 'PUT', 'DELETE', 'OPTIONS']) {
    test(`${method} responde 405 com Allow: GET e sem CORS`, async () => {
      const resposta = await cenario.api.pedir('/health', { method });
      assert.equal(resposta.headers.get('allow'), 'GET');
      assert.equal(resposta.headers.get('access-control-allow-methods'), null);
      await conferirJson(resposta, 405, { error: 'method_not_allowed' }, { origem: null });
    });
  }

  test('HEAD responde 405 com Allow: GET', async () => {
    const resposta = await cenario.api.pedir('/health', { method: 'HEAD' });
    assert.equal(resposta.status, 405);
    assert.equal(resposta.headers.get('allow'), 'GET');
    conferirCors(resposta, null);
  });
});

describe('valores padrão sem variáveis de ambiente', () => {
  let api;
  before(async () => { api = await iniciarApi(); });
  after(() => api.encerrar());

  test('revision é "local"', async () => {
    const resposta = await api.pedir('/health');
    await conferirJson(resposta, 200, { status: 'ok', service: 'aciona-api', revision: 'local' }, { origem: null });
  });

  test('a origem permitida é http://localhost:5173', async () => {
    const local = await api.pedir('/areas', { method: 'OPTIONS', origem: 'http://localhost:5173' });
    conferirCors(local, 'http://localhost:5173');
    const outra = await api.pedir('/areas', { method: 'OPTIONS', origem: ORIGEM });
    conferirCors(outra, null);
  });
});
