import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ACAO_DA_LEITURA, leituraInicial, reducerDaLeitura } from '../src/leitura/estado.js'

const FALHA = { ok: false, status: 503, dados: null }
const responder = (estado) => reducerDaLeitura(estado, { tipo: ACAO_DA_LEITURA.RESPONDEU, resposta: FALHA })
const tentar = (estado) => reducerDaLeitura(estado, { tipo: ACAO_DA_LEITURA.TENTAR_DE_NOVO })
const falhou = () => responder(leituraInicial())

test('na nova tentativa a falha continua na tela, e o segundo pedido não sai', () => {
  const outra = tentar(falhou())
  assert.equal(outra.resposta, FALHA)
  assert.equal(outra.tentando, true)
  assert.equal(outra.tentativa, 1)
  assert.equal(tentar(outra), outra)
})

test('a resposta encerra a tentativa, e só uma nova falha muda o id do alerta', () => {
  assert.equal(falhou().falhaId, 0)
  const denovo = responder(tentar(falhou()))
  assert.equal(denovo.tentando, false)
  assert.equal(denovo.falhaId, 1)
})
