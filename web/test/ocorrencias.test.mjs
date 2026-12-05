import assert from 'node:assert/strict'
import { afterEach, beforeEach, describe, test } from 'node:test'
import {
  criarOcorrencia,
  sugerirPerguntas,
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

describe('sugerirPerguntas', () => {
  test('envia condomínio, local e descrição para a rota de sugestão', async () => {
    responder(200, {
      status: 'com_perguntas',
      perguntas: ['Onde aconteceu?', 'Quando começou?'],
    })

    const r = await sugerirPerguntas(TOKEN, {
      condominio_id: 1,
      local: 'Garagem',
      descricao: 'Há água acumulada no chão.',
    })

    const { url, opcoes } = chamadas[0]

    assert.match(url, /\/ocorrencias\/sugestao-perguntas$/)
    assert.equal(opcoes.method, 'POST')
    assert.equal(opcoes.headers.Authorization, `Bearer ${TOKEN}`)
    assert.deepEqual(JSON.parse(opcoes.body), {
      condominio_id: 1,
      local: 'Garagem',
      descricao: 'Há água acumulada no chão.',
    })
    assert.deepEqual(r.dados.perguntas, [
      'Onde aconteceu?',
      'Quando começou?',
    ])
  })

  test('preserva respostas sem perguntas e indisponíveis', async () => {
    for (const status of ['sem_perguntas', 'indisponivel']) {
      responder(200, { status, perguntas: [] })

      const r = await sugerirPerguntas(TOKEN, {
        condominio_id: 1,
        local: 'Garagem',
        descricao: 'Relato de teste.',
      })

      assert.equal(r.ok, true)
      assert.equal(r.dados.status, status)
      assert.deepEqual(r.dados.perguntas, [])
    }
  })

  test('devolve status 0 quando ocorre falha de rede', async () => {
    globalThis.fetch = async () => {
      throw new TypeError('sem rede')
    }

    const r = await sugerirPerguntas(TOKEN, {
      condominio_id: 1,
      local: 'Garagem',
      descricao: 'Relato de teste.',
    })

    assert.deepEqual(r, { ok: false, status: 0, dados: null })
  })
})

describe('criarOcorrencia', () => {
  test('envia os complementos respondidos no POST final', async () => {
    responder(201, { numero: 'AC-1234' })

    await criarOcorrencia(TOKEN, {
      condominio_id: 1,
      local: 'Garagem',
      descricao: 'Há água acumulada.',
      id_solicitacao: 'solicitacao-1',
      complementos: [
        {
          pergunta: 'Onde exatamente?',
          resposta: 'Próximo à rampa.',
        },
      ],
    })

    const { url, opcoes } = chamadas[0]

    assert.match(url, /\/ocorrencias$/)
    assert.equal(opcoes.method, 'POST')
    assert.equal(opcoes.headers.Authorization, `Bearer ${TOKEN}`)
    assert.deepEqual(JSON.parse(opcoes.body), {
      condominio_id: 1,
      local: 'Garagem',
      descricao: 'Há água acumulada.',
      id_solicitacao: 'solicitacao-1',
      complementos: [
        {
          pergunta: 'Onde exatamente?',
          resposta: 'Próximo à rampa.',
        },
      ],
    })
  })

  test('continua aceitando criação sem complementos', async () => {
    responder(201, { numero: 'AC-1235' })

    await criarOcorrencia(TOKEN, {
      condominio_id: 1,
      local: 'Garagem',
      descricao: 'Há água acumulada.',
      id_solicitacao: 'solicitacao-2',
    })

    assert.deepEqual(JSON.parse(chamadas[0].opcoes.body), {
      condominio_id: 1,
      local: 'Garagem',
      descricao: 'Há água acumulada.',
      id_solicitacao: 'solicitacao-2',
    })
  })
})
