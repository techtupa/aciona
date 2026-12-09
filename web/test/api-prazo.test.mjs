import assert from 'node:assert/strict'
import { afterEach, beforeEach, describe, mock, test } from 'node:test'
import { buscarAreas, chamarApi } from '../src/services/api.js'

const SEM_RESPOSTA = { ok: false, status: 0, dados: null }
const PRAZO_CURTO = 10
let fetchOriginal

beforeEach(() => {
  fetchOriginal = globalThis.fetch
})

afterEach(() => {
  globalThis.fetch = fetchOriginal
  mock.restoreAll()
})

// Só termina quando o sinal aborta, como um pedido travado. O timer segura o processo do teste, porque o do
// AbortSignal.timeout não segura.
const travado = (signal) =>
  new Promise((_, rejeitar) => {
    const limite = setTimeout(() => rejeitar(new Error('o pedido não foi abortado')), 1000)
    const abortar = () => {
      clearTimeout(limite)
      rejeitar(signal.reason)
    }
    if (signal.aborted) abortar()
    else signal.addEventListener('abort', abortar)
  })

// Devolve o sinal que o pedido recebeu, para conferir por que ele abortou.
const nuncaResponde = () => {
  const pedido = {}
  globalThis.fetch = (url, { signal }) => travado((pedido.signal = signal))
  return pedido
}

describe('prazo das chamadas', () => {
  test('sem informar, o prazo é de 15 s, também nas funções de cada rota', async () => {
    const prazo = mock.method(AbortSignal, 'timeout')
    let sinal
    globalThis.fetch = async (url, opcoes) => {
      sinal = opcoes.signal
      return { ok: true, status: 200, json: async () => ({}) }
    }
    await buscarAreas('token')
    assert.deepEqual(prazo.mock.calls.map((chamada) => chamada.arguments), [[15000]])
    assert.ok(sinal instanceof AbortSignal)
  })

  test('estourar o prazo é falha de rede, sem lançar erro', async () => {
    const pedido = nuncaResponde()
    assert.deepEqual(await chamarApi('/areas', 'token', {}, PRAZO_CURTO), SEM_RESPOSTA)
    assert.equal(pedido.signal.reason.name, 'TimeoutError')
  })

  test('estourar durante a leitura do corpo também é falha de rede', async () => {
    globalThis.fetch = async (url, { signal }) => ({ ok: true, status: 200, json: () => travado(signal) })
    assert.deepEqual(await chamarApi('/areas', 'token', {}, PRAZO_CURTO), SEM_RESPOSTA)
  })

  test('corpo que não é JSON mantém o status da resposta', async () => {
    globalThis.fetch = async () => ({ ok: false, status: 502, json: async () => JSON.parse('<html>') })
    assert.deepEqual(await chamarApi('/areas', 'token'), { ok: false, status: 502, dados: null })
  })

  test('com um cancelamento de quem chama, o prazo continua valendo', async () => {
    const pedido = nuncaResponde()
    const { signal } = new AbortController()
    assert.deepEqual(await chamarApi('/areas', 'token', { signal }, PRAZO_CURTO), SEM_RESPOSTA)
    assert.equal(pedido.signal.reason.name, 'TimeoutError')
  })
})
