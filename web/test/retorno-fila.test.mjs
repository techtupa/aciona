import { test } from 'node:test'
import assert from 'node:assert/strict'
import { retornoParaFila } from '../src/ocorrencias/detalhe.js'

test('voltar preserva filtros da fila, mas o condomínio vem do detalhe', () => {
  assert.equal(
    retornoParaFila(7, '?condominio=8&status=registrada&status=resolvida'),
    '/ocorrencias/fila?condominio=7&status=registrada&status=resolvida',
  )
  assert.equal(retornoParaFila(7), '/ocorrencias/fila?condominio=7')
  assert.equal(retornoParaFila(null), '/ocorrencias/fila')
})
