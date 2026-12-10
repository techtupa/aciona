import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ACAO, reducer } from '../src/ocorrencias/detalhe.js'

test('revisão atualiza apenas a prioridade e o histórico na ocorrência carregada', () => {
  const ocorrencia = { numero: 'AC-0042', status: 'em_andamento', prioridade: {}, historico: [] }
  const prioridade = { versao: 12 }
  const historico = [{ tipo: 'prioridade' }]
  const estado = reducer(
    { carga: 'pronta', ocorrencia },
    { tipo: ACAO.PRIORIDADE_SALVA, prioridade, historico },
  )
  assert.deepEqual(estado.ocorrencia, { ...ocorrencia, prioridade, historico })
})
