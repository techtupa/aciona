import assert from 'node:assert/strict'
import { afterEach, beforeEach, describe, test } from 'node:test'
import {
  buscarEncaminhamento,
  concluirOcorrencia,
  buscarMeuPerfil,
  buscarPessoasElegiveis,
  encaminharOcorrencia,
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

describe('encaminhamento na API', () => {
  test('lê o encaminhamento da ocorrência com o token', async () => {
    await buscarEncaminhamento(TOKEN, 'AC-0017')
    const { url, opcoes } = chamadas[0]
    assert.match(url, /\/ocorrencias\/AC-0017\/encaminhamento$/)
    assert.equal(opcoes.headers.Authorization, `Bearer ${TOKEN}`)
  })

  test('o número não escapa do caminho', async () => {
    await buscarEncaminhamento(TOKEN, 'a/b?c')
    assert.match(chamadas[0].url, /\/ocorrencias\/a%2Fb%3Fc\/encaminhamento$/)
  })

  test('delegar faz PUT com a ação e a pessoa', async () => {
    await encaminharOcorrencia(TOKEN, 'AC-0017', { acao: 'delegar', usuario_id: 'u-1' })
    const { url, opcoes } = chamadas[0]
    assert.match(url, /\/ocorrencias\/AC-0017\/encaminhamento$/)
    assert.equal(opcoes.method, 'PUT')
    assert.equal(opcoes.headers['Content-Type'], 'application/json')
    assert.deepEqual(JSON.parse(opcoes.body), { acao: 'delegar', usuario_id: 'u-1' })
  })

  test('assumir vai sem usuario_id, nem como null', async () => {
    await encaminharOcorrencia(TOKEN, 'AC-0017', { acao: 'assumir' })
    assert.equal(chamadas[0].opcoes.body, '{"acao":"assumir"}')
  })

  test('lê o nome de quem está logado', async () => {
    await buscarMeuPerfil(TOKEN)
    assert.match(chamadas[0].url, /\/meu-perfil$/)
  })

  test('pede todo o condomínio com quem atende a área primeiro', async () => {
    await buscarPessoasElegiveis(TOKEN, 1, { pagina: 2, porPagina: 100, areaPrimeiro: 7 })
    assert.match(chamadas[0].url, /pessoas-elegiveis\?pagina=2&por_pagina=100&area_primeiro=7$/)
  })

  test('sem área, não manda area_primeiro', async () => {
    await buscarPessoasElegiveis(TOKEN, 1, { pagina: 1, porPagina: 100, areaPrimeiro: undefined })
    assert.match(chamadas[0].url, /pessoas-elegiveis\?pagina=1&por_pagina=100$/)
  })
})

test('concluir faz POST com a nota', async () => {
  await concluirOcorrencia(TOKEN, 'AC-0017', { nota: 'Feito.' })
  const { url, opcoes } = chamadas[0]
  assert.match(url, /\/ocorrencias\/AC-0017\/conclusao$/)
  assert.equal(opcoes.method, 'POST')
  assert.deepEqual(JSON.parse(opcoes.body), { nota: 'Feito.' })
})
