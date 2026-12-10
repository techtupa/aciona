import assert from 'node:assert/strict'
import { afterEach, beforeEach, describe, test } from 'node:test'
import {
  buscarMeusCondominios,
  buscarPessoasElegiveis,
  buscarResponsaveis,
  definirResponsavel,
  removerResponsavel,
} from '../src/services/api.js'

const TOKEN = 'token-de-teste'
let chamadas
let fetchOriginal

function responder(status, corpo) {
  globalThis.fetch = async (url, opcoes = {}) => {
    chamadas.push({ url, opcoes })
    return {
      ok: status >= 200 && status < 300,
      status,
      json: async () => corpo,
    }
  }
}

beforeEach(() => {
  chamadas = []
  fetchOriginal = globalThis.fetch
})

afterEach(() => {
  globalThis.fetch = fetchOriginal
})

describe('buscarResponsaveis', () => {
  test('faz GET em /condominios/{id}/responsaveis com o token', async () => {
    responder(200, { condominio_id: 1, areas: [] })
    const r = await buscarResponsaveis(TOKEN, 1)
    assert.match(chamadas[0].url, /\/condominios\/1\/responsaveis$/)
    assert.equal(chamadas[0].opcoes.method, undefined)
    assert.equal(chamadas[0].opcoes.headers.Authorization, `Bearer ${TOKEN}`)
    assert.deepEqual(r, { ok: true, status: 200, dados: { condominio_id: 1, areas: [] } })
  })
})

describe('buscarMeusCondominios', () => {
  test('sem filtros, não manda parâmetro nenhum', async () => {
    responder(200, { condominios: [] })
    await buscarMeusCondominios(TOKEN)
    assert.match(chamadas[0].url, /\/meus-condominios$/)
    assert.equal(chamadas[0].opcoes.headers.Authorization, `Bearer ${TOKEN}`)
  })

  test('manda o papel e o por_pagina pedidos', async () => {
    responder(200, { condominios: [] })
    await buscarMeusCondominios(TOKEN, { papel: 'sindico', porPagina: 1 })
    assert.match(chamadas[0].url, /\/meus-condominios\?papel=sindico&por_pagina=1$/)
  })

  test('mais de um papel chega à API separado por vírgula', async () => {
    responder(200, { condominios: [] })
    await buscarMeusCondominios(TOKEN, { papel: 'morador,sindico' })
    const { searchParams } = new URL(chamadas[0].url, 'http://api.teste')
    assert.deepEqual([...searchParams], [['papel', 'morador,sindico']])
  })
})

describe('buscarPessoasElegiveis', () => {
  test('sem filtros, não manda parâmetro nenhum', async () => {
    responder(200, { pessoas: [] })
    await buscarPessoasElegiveis(TOKEN, 3)
    assert.match(chamadas[0].url, /\/condominios\/3\/pessoas-elegiveis$/)
  })

  test('manda a página, o por_pagina e a área pedidos', async () => {
    responder(200, { pessoas: [] })
    await buscarPessoasElegiveis(TOKEN, 3, { pagina: 2, porPagina: 100, areaId: 7 })
    assert.match(chamadas[0].url, /\/condominios\/3\/pessoas-elegiveis\?pagina=2&por_pagina=100&area_id=7$/)
  })

  test('parâmetro ausente não vai na URL', async () => {
    responder(200, { pessoas: [] })
    await buscarPessoasElegiveis(TOKEN, 3, { porPagina: 1 })
    assert.match(chamadas[0].url, /\/condominios\/3\/pessoas-elegiveis\?por_pagina=1$/)
  })
})

describe('definirResponsavel', () => {
  test('faz PUT com usuario_id e designacao_atual_id', async () => {
    responder(200, { alterado: true })
    await definirResponsavel(TOKEN, 1, 2, { usuario_id: 'u-1', designacao_atual_id: 7 })
    const { url, opcoes } = chamadas[0]
    assert.match(url, /\/condominios\/1\/areas\/2\/responsavel$/)
    assert.equal(opcoes.method, 'PUT')
    assert.equal(opcoes.headers['Content-Type'], 'application/json')
    assert.deepEqual(JSON.parse(opcoes.body), { usuario_id: 'u-1', designacao_atual_id: 7 })
  })

  test('manda designacao_atual_id null quando a área estava sem responsável', async () => {
    responder(200, { alterado: true })
    await definirResponsavel(TOKEN, 1, 2, { usuario_id: 'u-1', designacao_atual_id: null })
    assert.deepEqual(JSON.parse(chamadas[0].opcoes.body), {
      usuario_id: 'u-1',
      designacao_atual_id: null,
    })
  })

  test('devolve o 409 como veio, sem lançar erro', async () => {
    responder(409, { error: 'responsavel_alterado' })
    const r = await definirResponsavel(TOKEN, 1, 2, { usuario_id: 'u-1', designacao_atual_id: 7 })
    assert.deepEqual(r, { ok: false, status: 409, dados: { error: 'responsavel_alterado' } })
  })
})

describe('removerResponsavel', () => {
  test('faz DELETE com designacao_id na URL e sem corpo', async () => {
    responder(200, { responsavel: null, alterado: true })
    await removerResponsavel(TOKEN, 1, 2, 7)
    const { url, opcoes } = chamadas[0]
    assert.match(url, /\/condominios\/1\/areas\/2\/responsavel\?designacao_id=7$/)
    assert.equal(opcoes.method, 'DELETE')
    assert.equal(opcoes.body, undefined)
  })
})

describe('falha de rede', () => {
  test('devolve status 0, sem lançar erro', async () => {
    globalThis.fetch = async () => {
      throw new TypeError('sem rede')
    }
    const r = await buscarResponsaveis(TOKEN, 1)
    assert.deepEqual(r, { ok: false, status: 0, dados: null })
  })
})
