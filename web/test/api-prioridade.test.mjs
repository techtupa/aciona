import assert from 'node:assert/strict'
import { test } from 'node:test'
import { revisarPrioridade } from '../src/services/api.js'

const corpo = { nivel: 'media', justificativa: 'Há passagem.', versao: null }
for (const [status, dados] of [
  [200, { alterado: true }],
  [400, { error: 'dados_invalidos' }],
  [409, { error: 'prioridade_alterada' }],
]) {
  test(`PATCH prioridade preserva resposta ${status}`, async (t) => {
    const chamada = t.mock.method(globalThis, 'fetch', async () => Response.json(dados, { status }))
    assert.deepEqual(await revisarPrioridade('teste', 'a/b', corpo), {
      ok: status === 200,
      status,
      dados,
    })
    const [url, opcoes] = chamada.mock.calls[0].arguments
    assert.match(url, /\/ocorrencias\/a%2Fb\/prioridade$/)
    assert.equal(opcoes.method, 'PATCH')
    assert.equal(opcoes.headers.Authorization, 'Bearer teste')
    assert.deepEqual(JSON.parse(opcoes.body), corpo)
  })
}

test('falha de rede retorna status zero', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => {
    throw new TypeError()
  })
  assert.equal((await revisarPrioridade('teste', 'AC-0017', corpo)).status, 0)
})
