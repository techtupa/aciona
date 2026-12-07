import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import { condominiosDeOcorrencia } from '../src/ocorrencias/papeis.js'

const vista = (papel) => ({ id: 1, nome: 'Vista', papel })
const aurora = (papel) => ({ id: 2, nome: 'Aurora', papel })

describe('condomínios do formulário', () => {
  test('tira os condomínios em que a pessoa é prestadora', () => {
    assert.deepEqual(condominiosDeOcorrencia([vista('prestador'), aurora('morador')]), [aurora('morador')])
  })

  test('mantém síndico e morador, na ordem recebida', () => {
    const lista = [vista('morador'), aurora('sindico')]
    assert.deepEqual(condominiosDeOcorrencia(lista), lista)
  })

  test('só prestador não deixa nenhum', () => {
    assert.deepEqual(condominiosDeOcorrencia([vista('prestador')]), [])
  })

  test('papel desconhecido não entra no formulário', () => {
    assert.deepEqual(condominiosDeOcorrencia([vista('zelador'), aurora('morador')]), [aurora('morador')])
    assert.deepEqual(condominiosDeOcorrencia([vista('zelador')]), [])
  })
})
