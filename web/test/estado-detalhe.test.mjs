import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import { ACAO, acaoDaCarga, estadoInicial, reducer } from '../src/ocorrencias/detalhe.js'

const OCORRENCIA = {
  numero: 'AC-0017',
  condominio_id: 1,
  condominio: 'Vista',
  local: 'Rampa da garagem',
  resumo: 'Água na rampa da garagem',
  status: 'registrada',
  criado_em: '2026-12-05T00:55:40.349123+00:00',
  descricao: 'Tem água na rampa da garagem.',
  complementos: [],
}

const responder = (estado, resposta) => reducer(estado, acaoDaCarga(estado.cargaId, resposta))
const sucesso = (dados = OCORRENCIA) => ({ ok: true, status: 200, dados })
const erro = (status) => ({ ok: false, status, dados: null })

describe('detalhe da ocorrência', () => {
  test('começa carregando', () => {
    const inicial = { carga: 'carregando', cargaId: 0, ocorrencia: null, tentando: false, falhaId: 0 }
    assert.deepEqual(estadoInicial(), inicial)
  })

  test('com a resposta da API fica pronta', () => {
    const estado = responder(estadoInicial(), sucesso())
    assert.equal(estado.carga, 'pronta')
    assert.deepEqual(estado.ocorrencia, OCORRENCIA)
  })

  for (const [nome, dados] of [
    ['sem corpo', null],
    ['sem a descrição', { ...OCORRENCIA, descricao: undefined }],
    ['sem a lista de complementos', { ...OCORRENCIA, complementos: undefined }],
  ]) {
    test(`200 ${nome} é falha`, () => {
      assert.equal(responder(estadoInicial(), sucesso(dados)).carga, 'falha')
    })
  }

  for (const [status, carga] of [
    [401, 'sem_sessao'],
    [403, 'nao_encontrada'],
    [404, 'nao_encontrada'],
    [503, 'falha'],
    [0, 'falha'],
  ]) {
    test(`status ${status} leva a ${carga}`, () => {
      const estado = responder(estadoInicial(), erro(status))
      assert.equal(estado.carga, carga)
      assert.equal(estado.ocorrencia, null)
    })
  }

  const tentar = (estado) => reducer(estado, { tipo: ACAO.TENTAR_DE_NOVO })
  const falhou = () => responder(estadoInicial(), erro(503))

  test('tentar de novo faz outra leitura, com a falha e o botão ainda na tela', () => {
    const estado = tentar(falhou())
    const esperado = { carga: 'falha', cargaId: 1, ocorrencia: null, tentando: true, falhaId: 0 }
    assert.deepEqual(estado, esperado)
    assert.equal(tentar(estado), estado)
  })

  test('a nova tentativa termina na resposta, com sucesso ou falha', () => {
    for (const [resposta, carga] of [[erro(503), 'falha'], [sucesso(), 'pronta'], [erro(404), 'nao_encontrada']]) {
      const estado = responder(tentar(falhou()), resposta)
      assert.equal(estado.carga, carga)
      assert.equal(estado.tentando, false)
    }
  })

  test('cada nova falha tem outro identificador, que não muda durante a tentativa', () => {
    const primeira = falhou()
    const segunda = responder(tentar(primeira), erro(503))
    const terceira = responder(tentar(segunda), erro(503))
    assert.deepEqual([primeira, segunda, terceira].map((estado) => estado.falhaId), [0, 1, 2])
    assert.equal(tentar(segunda).falhaId, 1)
  })

  test('a resposta de uma leitura antiga é descartada', () => {
    const novo = tentar(falhou())
    assert.equal(reducer(novo, acaoDaCarga(0, sucesso())), novo)
    assert.equal(reducer(novo, acaoDaCarga(0, erro(401))), novo)
  })

  test('o status da resposta mais recente substitui o do cabeçalho', () => {
    const pronta = responder(estadoInicial(), sucesso())
    const estado = reducer(pronta, { tipo: ACAO.ATUALIZAR_STATUS, status: 'em_andamento' })
    assert.equal(estado.ocorrencia.status, 'em_andamento')
    assert.equal(estado.carga, 'pronta')
  })

  test('403 ou 404 no encaminhamento leva à mesma tela de não encontrada', () => {
    const pronta = responder(estadoInicial(), sucesso())
    const estado = reducer(pronta, { tipo: ACAO.NAO_ENCONTRADA })
    assert.equal(estado.carga, 'nao_encontrada')
  })

  test('sem a ocorrência na tela, o status não é aplicado', () => {
    const inicial = estadoInicial()
    assert.equal(reducer(inicial, { tipo: ACAO.ATUALIZAR_STATUS, status: 'resolvida' }), inicial)
  })
})
