import assert from 'node:assert/strict'
import { afterEach, beforeEach, test } from 'node:test'
import {
  analisarAgrupamento,
  buscarIncidentes,
  buscarSugestoesDeAgrupamento,
  decidirAgrupamento,
} from '../src/services/api.js'

const TOKEN = 'token-de-teste'
let chamadas
let fetchOriginal

beforeEach(() => {
  chamadas = []
  fetchOriginal = globalThis.fetch
  globalThis.fetch = async (url, opcoes = {}) => {
    chamadas.push({ url, opcoes })
    return new Response('{}', { status: 200 })
  }
})

afterEach(() => {
  globalThis.fetch = fetchOriginal
})

test('lê as sugestões pendentes e os incidentes do condomínio', async () => {
  await buscarSugestoesDeAgrupamento(TOKEN, '1')
  await buscarIncidentes(TOKEN, '1')
  assert.match(chamadas[0].url, /\/condominios\/1\/sugestoes-agrupamento$/)
  assert.match(chamadas[1].url, /\/condominios\/1\/incidentes$/)
  assert.equal(chamadas[0].opcoes.headers.Authorization, `Bearer ${TOKEN}`)
})

test('analisar faz POST sem corpo', async () => {
  await analisarAgrupamento(TOKEN, '1')
  assert.match(chamadas[0].url, /\/condominios\/1\/sugestoes-agrupamento\/analisar$/)
  assert.equal(chamadas[0].opcoes.method, 'POST')
  assert.equal(chamadas[0].opcoes.body, undefined)
})

test('confirmar e rejeitar levam a base que a tela mostrou', async () => {
  await decidirAgrupamento(TOKEN, '1', 7, 'confirmacao', 'abc')
  await decidirAgrupamento(TOKEN, '1', 7, 'rejeicao', 'abc')
  assert.match(chamadas[0].url, /\/condominios\/1\/sugestoes-agrupamento\/7\/confirmacao$/)
  assert.match(chamadas[1].url, /\/condominios\/1\/sugestoes-agrupamento\/7\/rejeicao$/)
  assert.equal(chamadas[0].opcoes.method, 'POST')
  assert.deepEqual(JSON.parse(chamadas[0].opcoes.body), { base: 'abc' })
})
