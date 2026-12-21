import assert from 'node:assert/strict'
import { afterEach, beforeEach, describe, test } from 'node:test'
import { buscarDetalheDaOcorrencia, criarOcorrencia, sugerirPerguntas } from '../src/services/api.js'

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
  test('faz POST em /ocorrencias/sugestao-perguntas com token, condominio_id numérico e signal', async () => {
    responder(200, {
      status: 'com_perguntas',
      perguntas: ['A água continua correndo agora?'],
    })
    const controlador = new AbortController()
    const r = await sugerirPerguntas(
      TOKEN,
      {
        condominio_id: '1',
        local: 'Rampa da garagem',
        descricao: 'Tem água na rampa da garagem',
      },
      { signal: controlador.signal },
    )

    assert.equal(chamadas.length, 1)
    const { url, opcoes } = chamadas[0]
    assert.match(url, /\/ocorrencias\/sugestao-perguntas$/)
    assert.equal(opcoes.method, 'POST')
    assert.equal(opcoes.headers['Accept-Language'], 'pt-BR')
    assert.equal(opcoes.headers.Authorization, `Bearer ${TOKEN}`)
    assert.equal(opcoes.headers['Content-Type'], 'application/json')
    // O sinal enviado junta o de quem chama com o do prazo.
    assert.equal(opcoes.signal.aborted, false)
    controlador.abort()
    assert.equal(opcoes.signal.aborted, true)
    assert.deepEqual(JSON.parse(opcoes.body), {
      condominio_id: 1,
      local: 'Rampa da garagem',
      descricao: 'Tem água na rampa da garagem',
    })
    assert.deepEqual(r, {
      ok: true,
      status: 200,
      dados: {
        status: 'com_perguntas',
        perguntas: ['A água continua correndo agora?'],
      },
    })
  })

  test('devolve status 0 em falha de rede ou abort, sem lançar erro', async () => {
    globalThis.fetch = async () => {
      throw new DOMException('Pedido cancelado', 'AbortError')
    }
    const r = await sugerirPerguntas(TOKEN, {
      condominio_id: 1,
      local: 'Hall',
      descricao: 'Lâmpada queimada',
    })
    assert.deepEqual(r, { ok: false, status: 0, dados: null })
  })
})

describe('criarOcorrencia', () => {
  const base = {
    condominio_id: '1',
    local: 'Rampa da garagem',
    descricao: 'Tem água na rampa da garagem',
    id_solicitacao: '11111111-1111-4111-8111-111111111111',
  }

  test('omite complementos quando ausente, null ou lista vazia', async () => {
    for (const complementos of [undefined, null, []]) {
      chamadas = []
      responder(201, { numero: 'AC-0001', ja_existia: false })
      const r = await criarOcorrencia(TOKEN, { ...base, complementos })

      assert.equal(chamadas.length, 1)
      const { url, opcoes } = chamadas[0]
      assert.match(url, /\/ocorrencias$/)
      assert.equal(opcoes.method, 'POST')
      assert.equal(opcoes.headers.Authorization, `Bearer ${TOKEN}`)
      assert.equal(opcoes.headers['Content-Type'], 'application/json')

      const enviado = JSON.parse(opcoes.body)
      assert.equal('complementos' in enviado, false)
      assert.deepEqual(enviado, {
        condominio_id: 1,
        local: base.local,
        descricao: base.descricao,
        id_solicitacao: base.id_solicitacao,
      })
      assert.deepEqual(r, { ok: true, status: 201, dados: { numero: 'AC-0001', ja_existia: false } })
    }
  })

  test('envia complementos quando houver 1 ou 2 respostas confirmadas', async () => {
    const complementos = [
      { pergunta: 'A água continua correndo?', resposta: 'Sim, perto do ralo.' },
      { pergunta: 'Quando começou?', resposta: 'Há cerca de 1 hora.' },
    ]
    responder(201, { numero: 'AC-0002', ja_existia: false })

    const r = await criarOcorrencia(TOKEN, { ...base, complementos })
    assert.deepEqual(JSON.parse(chamadas[0].opcoes.body), {
      condominio_id: 1,
      local: base.local,
      descricao: base.descricao,
      id_solicitacao: base.id_solicitacao,
      complementos,
    })
    assert.deepEqual(r, { ok: true, status: 201, dados: { numero: 'AC-0002', ja_existia: false } })
  })

  test('devolve reenvio 200 ja_existia e erros 400, 403, 409 e 503 sem lançar erro', async () => {
    responder(200, { numero: 'AC-0001', ja_existia: true })
    const reenvio = await criarOcorrencia(TOKEN, base)
    assert.deepEqual(reenvio, { ok: true, status: 200, dados: { numero: 'AC-0001', ja_existia: true } })

    for (const [status, corpo] of [
      [400, { error: 'dados_invalidos', campos: { complementos: 'Envie no máximo 2 complementos.' } }],
      [403, { error: 'sem_acesso', mensagem: 'Sua conta não tem acesso a este condomínio.' }],
      [409, { error: 'conflito', mensagem: 'Gere um novo envio e tente de novo.' }],
      [503, { error: 'falha_gravacao', mensagem: 'Não foi possível salvar agora. Tente de novo.', recuperavel: true }],
    ]) {
      responder(status, corpo)
      const r = await criarOcorrencia(TOKEN, base)
      assert.deepEqual(r, { ok: false, status, dados: corpo })
    }
  })
})

describe('buscarDetalheDaOcorrencia', () => {
  test('faz GET em /ocorrencias/{numero} com o token', async () => {
    responder(200, { numero: 'AC-0017' })
    const r = await buscarDetalheDaOcorrencia(TOKEN, 'AC-0017')
    assert.match(chamadas[0].url, /\/ocorrencias\/AC-0017$/)
    assert.equal(chamadas[0].opcoes.method, undefined)
    assert.equal(chamadas[0].opcoes.headers.Authorization, `Bearer ${TOKEN}`)
    assert.deepEqual(r, { ok: true, status: 200, dados: { numero: 'AC-0017' } })
  })

  test('o número que vem da URL vai codificado', async () => {
    responder(404, { error: 'nao_encontrada' })
    await buscarDetalheDaOcorrencia(TOKEN, 'a/b?c')
    assert.match(chamadas[0].url, /\/ocorrencias\/a%2Fb%3Fc$/)
  })
})
