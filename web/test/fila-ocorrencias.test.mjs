import assert from 'node:assert/strict'
import { test } from 'node:test'
import { FALHA_AO_CARREGAR_A_FILA, focoDepoisDeMostrarMais } from '../src/ocorrencias/fila.js'

const ANTERIORES = [{ id: 'AC-0003' }, { id: 'AC-0002' }]
const NOVAS = [{ id: 'AC-0001' }]

test('enquanto houver mais, o botão continua e o foco fica nele', () => {
  assert.equal(focoDepoisDeMostrarMais({ anteriores: ANTERIORES, novas: NOVAS, haMais: true }), null)
})

test('na última página o foco vai para a primeira ocorrência que entrou', () => {
  assert.equal(focoDepoisDeMostrarMais({ anteriores: ANTERIORES, novas: NOVAS, haMais: false }), 'AC-0001')
})

test('sem ocorrência nova, o foco vai para a última que já estava', () => {
  assert.equal(focoDepoisDeMostrarMais({ anteriores: ANTERIORES, novas: [], haMais: false }), 'AC-0002')
})

test('a falha de carga é só a frase, porque o botão já convida a tentar', () => {
  assert.equal(FALHA_AO_CARREGAR_A_FILA, 'Não foi possível carregar a fila.')
})
