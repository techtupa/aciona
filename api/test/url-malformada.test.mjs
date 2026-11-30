import assert from 'node:assert/strict';
import { once } from 'node:events';
import { get } from 'node:http';
import { after, before, test } from 'node:test';
import { ORIGEM, iniciarCenario } from './apoio/api.mjs';

let cenario;
before(async () => { cenario = await iniciarCenario(); });
after(() => cenario.encerrar());

// O fetch normaliza o endereço antes de enviar; o http.get manda o caminho como foi escrito.
async function pedirSemNormalizar(caminho) {
  const pedido = get({
    host: '127.0.0.1', port: cenario.api.porta, path: caminho,
    headers: { Origin: ORIGEM }, signal: AbortSignal.timeout(5000),
  });
  const [resposta] = await once(pedido, 'response');
  let corpo = '';
  for await (const parte of resposta.setEncoding('utf8')) corpo += parte;
  return { status: resposta.statusCode, cabecalhos: resposta.headers, corpo };
}

test('URL malformada responde 404 not_found e a API continua de pé', { todo: true }, async () => {
  const { status, cabecalhos, corpo } = await pedirSemNormalizar('//[');
  assert.equal(status, 404);
  assert.equal(corpo, JSON.stringify({ error: 'not_found' }));
  assert.equal(cabecalhos['content-type'], 'application/json; charset=utf-8');
  assert.equal(cabecalhos['cache-control'], 'no-store');
  assert.equal(cabecalhos['access-control-allow-origin'], undefined);
  assert.equal(cabecalhos.vary, undefined);

  const saude = await cenario.api.pedir('/health');
  assert.equal(saude.status, 200);
});
