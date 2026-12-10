import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import { ACAO } from '../src/responsaveis/estado.js'
import { acaoDaCarga, acaoDasPessoas, acaoDoEnvio } from '../src/responsaveis/resultado.js'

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
  const respostaAreas = { ok: true, status: 200, dados: { condominio_id: 1, areas } }
  const elegiveis = (total, pessoas = [{ usuario_id: 'u-1' }]) => ({
    ok: true,
    status: 200,
    dados: { total, pessoas },
  })

  test('as duas leituras certas viram CARREGAR_OK, e o total diz se há elegível', () => {
    assert.deepEqual(acaoDaCarga(5, respostaAreas, elegiveis(12)), {
      tipo: ACAO.CARREGAR_OK,
      cargaId: 5,
      areas,
      temElegivel: true,
    })
    assert.equal(acaoDaCarga(5, respostaAreas, elegiveis(0, [])).temElegivel, false)
  })

  test('com total null, há elegível se veio ao menos uma pessoa', () => {
    assert.equal(acaoDaCarga(5, respostaAreas, elegiveis(null)).temElegivel, true)
    assert.equal(acaoDaCarga(5, respostaAreas, elegiveis(null, [])).temElegivel, false)
  })

  test('condomínio sem áreas ativas é carga certa, não falha', () => {
    const vazia = { ok: true, status: 200, dados: { areas: [] } }
    assert.equal(acaoDaCarga(1, vazia, elegiveis(0, [])).tipo, ACAO.CARREGAR_OK)
  })

  test('falha nos responsáveis vira CARREGAR_FALHA com o status', () => {
    const acao = acaoDaCarga(5, { ok: false, status: 503, dados: null }, elegiveis(1))
    assert.deepEqual(acao, { tipo: ACAO.CARREGAR_FALHA, cargaId: 5, status: 503 })
  })

  test('falha nas elegíveis vira CARREGAR_FALHA com o status', () => {
    const acao = acaoDaCarga(5, respostaAreas, { ok: false, status: 403, dados: null })
    assert.deepEqual(acao, { tipo: ACAO.CARREGAR_FALHA, cargaId: 5, status: 403 })
  })

  test('401 em qualquer uma das leituras prevalece', () => {
    const acao = acaoDaCarga(5, { ok: false, status: 503, dados: null }, { ok: false, status: 401, dados: null })
    assert.equal(acao.status, 401)
  })

  test('200 sem a lista de áreas ou de pessoas conta como falha', () => {
    const semAreas = acaoDaCarga(5, { ok: true, status: 200, dados: {} }, elegiveis(1))
    assert.equal(semAreas.tipo, ACAO.CARREGAR_FALHA)
    const semPessoas = acaoDaCarga(5, respostaAreas, { ok: true, status: 200, dados: {} })
    assert.equal(semPessoas.tipo, ACAO.CARREGAR_FALHA)
  })
})

describe('acaoDasPessoas', () => {
  const pedido = { id: 6, areaId: 1, pagina: 2 }

  test('lista certa vira PESSOAS_OK com o total e o por_pagina da resposta', () => {
    const pessoas = [{ usuario_id: 'u-1' }]
    const dados = { pagina: 2, por_pagina: 100, total: 101, pessoas }
    const acao = acaoDasPessoas(pedido, { ok: true, status: 200, dados })
    assert.deepEqual(acao, { tipo: ACAO.PESSOAS_OK, listaId: 6, pessoas, total: 101, porPagina: 100 })
  })

  test('erro da API, falha de rede e 200 incompleto viram PESSOAS_FALHA', () => {
    const casos = [
      [false, 503, null],
      [false, 0, null],
      [true, 200, null],
      [true, 200, { por_pagina: 100 }],
      [true, 200, { pessoas: [] }],
    ]
    for (const [ok, status, dados] of casos) {
      const acao = acaoDasPessoas(pedido, { ok, status, dados })
      assert.deepEqual(acao, { tipo: ACAO.PESSOAS_FALHA, listaId: 6, status })
    }
  })
})
