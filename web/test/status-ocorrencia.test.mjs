import assert from 'node:assert/strict'
import { test } from 'node:test'
import { STATUS } from '../src/ocorrencias/status.js'

test('cada status da API tem o rótulo da tela e a variante do selo', () => {
  assert.deepEqual(STATUS, {
    registrada: { variante: 'registered', rotulo: 'Registrada' },
    em_andamento: { variante: 'progress', rotulo: 'Em atendimento' },
    resolvida: { variante: 'resolved', rotulo: 'Resolvida' },
  })
})
