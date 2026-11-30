import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { CHAVE, ORIGEM, iniciarApi, iniciarCenario } from './apoio/api.mjs';
import { FALHA_CONSULTA, FALHA_GRAVACAO, conferirJson } from './apoio/conferir.mjs';

const ENVIO = {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    condominio_id: 1, local: 'Hall', descricao: 'Teste', id_solicitacao: '3f2b8c1a-9d4e-4f6a-8b2c-1a2b3c4d5e6f',
  }),
};
const CONSULTAS = ['/meus-condominios', '/areas', '/ocorrencias?condominio_id=1'];

for (const [nome, ambiente] of [
  ['sem SUPABASE_URL e sem chave', {}],
  ['sem a chave', { SUPABASE_URL: 'http://127.0.0.1:9' }],
  ['sem SUPABASE_URL', { SUPABASE_PUBLISHABLE_KEY: CHAVE }],
]) {
  describe(`API ${nome}`, () => {
    let api;
    before(async () => { api = await iniciarApi({ ...ambiente, ALLOWED_ORIGIN: ORIGEM }); });
    after(() => api.encerrar());

    for (const caminho of CONSULTAS) {
      test(`GET ${caminho} responde 503`, async () => {
        await conferirJson(await api.pedir(caminho), 503, FALHA_CONSULTA);
      });
    }

    test('POST /ocorrencias responde 503', async () => {
      await conferirJson(await api.pedir('/ocorrencias', ENVIO), 503, FALHA_GRAVACAO);
    });

    test('POST /ocorrencias valida os campos antes de conferir a configuração', async () => {
      const resposta = await api.pedir('/ocorrencias', { ...ENVIO, body: '{}' });
      assert.equal(resposta.status, 400);
    });
  });
}

describe('Supabase sem resposta', () => {
  let cenario;
  before(async () => { cenario = await iniciarCenario(); });
  after(() => cenario.encerrar());

  test('depois de 8 s, consulta e gravação respondem 503', async () => {
    cenario.supabase.responder({ silencio: true }, { silencio: true });
    const inicio = performance.now();
    const [consulta, gravacao] = await Promise.all([
      cenario.api.pedir('/areas'),
      cenario.api.pedir('/ocorrencias', ENVIO),
    ]);
    const espera = performance.now() - inicio;
    assert.ok(espera >= 7900 && espera < 11000, `Esperou ${Math.round(espera)} ms.`);
    await conferirJson(consulta, 503, FALHA_CONSULTA);
    await conferirJson(gravacao, 503, FALHA_GRAVACAO);
  });
});
