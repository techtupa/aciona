import assert from 'node:assert/strict'
import { test } from 'node:test'
import { prioridadeNaFila } from '../src/ocorrencias/prioridade.js'

const INDISPONIVEL = {
  estado: 'indisponivel',
  rotulo: 'Prioridade sugerida pela IA',
  titulo: 'Prioridade indisponível',
  texto: null,
  urgente: false,
}

test('sugerida mostra o nome e o motivo, sem destaque fora do urgente', () => {
  assert.deepEqual(
    prioridadeNaFila({ estado: 'sugerida', nivel: 'alta', nome: 'Alta', motivo: 'A água continua espalhando pelo piso.' }),
    {
      estado: 'sugerida',
      rotulo: 'Prioridade sugerida pela IA',
      titulo: 'Alta',
      texto: 'A água continua espalhando pelo piso.',
      urgente: false,
    },
  )
})

test('urgente fica em destaque e continua escrito', () => {
  const tela = prioridadeNaFila({ estado: 'sugerida', nivel: 'urgente', nome: 'Urgente', motivo: 'Faísca no quadro.' })
  assert.equal(tela.urgente, true)
  assert.equal(tela.titulo, 'Urgente')
})

test('usa o nome da API e não traduz o nivel', () => {
  const tela = prioridadeNaFila({ estado: 'sugerida', nivel: 'media', nome: 'Média', motivo: 'Sem uso do salão.' })
  assert.equal(tela.titulo, 'Média')
})

test('revisão humana mostra o que esclarecer', () => {
  assert.deepEqual(
    prioridadeNaFila({ estado: 'revisao_humana', nivel: null, nome: null, motivo: 'Diga se há outro elevador funcionando.' }),
    {
      estado: 'revisao_humana',
      rotulo: 'Prioridade sugerida pela IA',
      titulo: 'Revisão humana',
      texto: 'Diga se há outro elevador funcionando.',
      urgente: false,
    },
  )
})

test('desatualizada tem frase fixa e ignora um motivo que venha junto', () => {
  assert.deepEqual(
    prioridadeNaFila({ estado: 'desatualizada', nivel: null, nome: null, motivo: 'antigo' }),
    {
      estado: 'desatualizada',
      rotulo: 'Prioridade sugerida pela IA',
      titulo: 'Sugestão desatualizada',
      texto: 'O relato foi atualizado após a análise.',
      urgente: false,
    },
  )
})

test('indisponível não tem texto', () => {
  assert.deepEqual(prioridadeNaFila({ estado: 'indisponivel', nivel: null, nome: null, motivo: null }), INDISPONIVEL)
})

test('objeto ausente aparece como indisponível', () => {
  assert.deepEqual(prioridadeNaFila(undefined), INDISPONIVEL)
  assert.deepEqual(prioridadeNaFila(null), INDISPONIVEL)
})

test('estado desconhecido aparece como indisponível', () => {
  assert.deepEqual(prioridadeNaFila({ estado: 'nova_coisa', nivel: 'urgente', nome: 'Urgente', motivo: 'x' }), INDISPONIVEL)
})

test('sugerida sem nome aparece como indisponível', () => {
  assert.deepEqual(prioridadeNaFila({ estado: 'sugerida', nivel: 'alta', nome: null, motivo: 'x' }), INDISPONIVEL)
})

test('o urgente só vale para sugerida', () => {
  for (const estado of ['revisao_humana', 'desatualizada', 'indisponivel']) {
    assert.equal(prioridadeNaFila({ estado, nivel: 'urgente', nome: 'Urgente', motivo: 'x' }).urgente, false, estado)
  }
})
