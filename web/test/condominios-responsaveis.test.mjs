import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ACAO, estadoInicial, reducer } from '../src/responsaveis/condominios.js'

const FALHA = { ok: false, status: 503, dados: null }
const falhou = () => reducer(estadoInicial(), { tipo: ACAO.RESPONDEU, resposta: FALHA })

test('na nova tentativa a falha continua na tela, e o segundo pedido não sai', () => {
  const outra = reducer(falhou(), { tipo: ACAO.TENTAR_DE_NOVO })
  assert.equal(outra.resposta, FALHA)
  assert.equal(outra.tentando, true)
  assert.equal(outra.tentativa, 1)
  assert.equal(reducer(outra, { tipo: ACAO.TENTAR_DE_NOVO }), outra)
})

test('a resposta encerra a tentativa, e só uma nova falha muda o id do alerta', () => {
  assert.equal(falhou().falhaId, 0)
  const outra = reducer(falhou(), { tipo: ACAO.TENTAR_DE_NOVO })
  const denovo = reducer(outra, { tipo: ACAO.RESPONDEU, resposta: FALHA })
  assert.equal(denovo.tentando, false)
  assert.equal(denovo.falhaId, 1)
})
