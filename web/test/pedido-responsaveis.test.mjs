import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import { ACAO } from '../src/responsaveis/estado.js'
import { acaoDaCarga, acaoDoEnvio } from '../src/responsaveis/resultado.js'

const MARINA = { designacao_id: 9, usuario_id: 'u-marina', nome_completo: 'Marina Alves', papel: 'morador' }
const SALVAR = { id: 3, envio: 'salvar', condominioId: 1, areaId: 1, usuarioId: 'u-marina', designacaoAtualId: 7 }
const REMOVER = { id: 4, envio: 'remover', condominioId: 1, areaId: 1, designacaoId: 7 }

describe('acaoDoEnvio', () => {
  test('salvar confirmado pela API vira ENVIO_OK com o responsável devolvido', () => {
    const acao = acaoDoEnvio(SALVAR, { ok: true, status: 200, dados: { responsavel: MARINA, alterado: true } })
    assert.deepEqual(acao, { tipo: ACAO.ENVIO_OK, pedidoId: 3, responsavel: MARINA })
  })

  test('repetir o mesmo responsável (alterado: false) também é sucesso', () => {
    const acao = acaoDoEnvio(SALVAR, { ok: true, status: 200, dados: { responsavel: MARINA, alterado: false } })
    assert.equal(acao.tipo, ACAO.ENVIO_OK)
  })

  test('remover confirmado vira ENVIO_OK com responsável null', () => {
    const acao = acaoDoEnvio(REMOVER, { ok: true, status: 200, dados: { responsavel: null, alterado: true } })
    assert.deepEqual(acao, { tipo: ACAO.ENVIO_OK, pedidoId: 4, responsavel: null })
  })

  test('200 sem o responsável esperado não conta como sucesso', () => {
    assert.equal(acaoDoEnvio(SALVAR, { ok: true, status: 200, dados: {} }).tipo, ACAO.ENVIO_FALHA)
    assert.equal(acaoDoEnvio(SALVAR, { ok: true, status: 200, dados: null }).tipo, ACAO.ENVIO_FALHA)
    assert.equal(
      acaoDoEnvio(REMOVER, { ok: true, status: 200, dados: { responsavel: MARINA } }).tipo,
      ACAO.ENVIO_FALHA,
    )
  })

  test('erro da API vira ENVIO_FALHA com status e corpo', () => {
    const dados = { error: 'responsavel_alterado' }
    assert.deepEqual(acaoDoEnvio(SALVAR, { ok: false, status: 409, dados }), {
      tipo: ACAO.ENVIO_FALHA,
      pedidoId: 3,
      status: 409,
      dados,
    })
  })

  test('falha de rede vira ENVIO_FALHA com status 0', () => {
    const acao = acaoDoEnvio(REMOVER, { ok: false, status: 0, dados: null })
    assert.equal(acao.status, 0)
    assert.equal(acao.pedidoId, 4)
  })
})

describe('acaoDaCarga', () => {
  const areas = [{ area: { id: 1, nome: 'Elétrica' }, responsavel: null }]
  const pessoas = [{ usuario_id: 'u-1', nome_completo: 'Ana', areas: [{ id: 1 }] }]
  const respostaAreas = { ok: true, status: 200, dados: { condominio_id: 1, areas } }

  test('as duas leituras certas viram CARREGAR_OK', () => {
    assert.deepEqual(acaoDaCarga(5, respostaAreas, { ok: true, pessoas }), {
      tipo: ACAO.CARREGAR_OK,
      cargaId: 5,
      areas,
      pessoas,
    })
  })

  test('condomínio sem áreas ativas ou sem elegíveis é carga certa, não falha', () => {
    const vazia = { ok: true, status: 200, dados: { areas: [] } }
    assert.equal(acaoDaCarga(1, vazia, { ok: true, pessoas: [] }).tipo, ACAO.CARREGAR_OK)
  })

  test('falha nos responsáveis vira CARREGAR_FALHA com o status', () => {
    const acao = acaoDaCarga(5, { ok: false, status: 503, dados: null }, { ok: true, pessoas })
    assert.deepEqual(acao, { tipo: ACAO.CARREGAR_FALHA, cargaId: 5, status: 503 })
  })

  test('falha nas elegíveis vira CARREGAR_FALHA com o status', () => {
    const acao = acaoDaCarga(5, respostaAreas, { ok: false, status: 403 })
    assert.deepEqual(acao, { tipo: ACAO.CARREGAR_FALHA, cargaId: 5, status: 403 })
  })

  test('401 em qualquer uma das leituras prevalece', () => {
    const acao = acaoDaCarga(5, { ok: false, status: 503, dados: null }, { ok: false, status: 401 })
    assert.equal(acao.status, 401)
  })

  test('200 sem a lista de áreas conta como falha', () => {
    const acao = acaoDaCarga(5, { ok: true, status: 200, dados: {} }, { ok: true, pessoas })
    assert.equal(acao.tipo, ACAO.CARREGAR_FALHA)
  })
})
