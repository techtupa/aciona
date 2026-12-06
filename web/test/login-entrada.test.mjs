import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import { condominiosDeOcorrencia, destinoDaEntrada } from '../src/login/entrada.js'

const vista = (papel) => ({ id: 1, nome: 'Vista', papel })
const aurora = (papel) => ({ id: 2, nome: 'Aurora', papel })

describe('destino depois do login', () => {
  test('síndico vai à fila do condomínio em que é síndico', () => {
    assert.deepEqual(destinoDaEntrada([vista('morador'), aurora('sindico')]), {
      tipo: 'fila',
      condominioId: 2,
    })
  })

  test('síndico vence o morador, em qualquer ordem da lista', () => {
    assert.equal(destinoDaEntrada([vista('sindico'), aurora('morador')]).tipo, 'fila')
    assert.equal(destinoDaEntrada([vista('sindico'), aurora('morador')]).condominioId, 1)
  })

  test('síndico e prestador: fila do condomínio do síndico', () => {
    assert.deepEqual(destinoDaEntrada([vista('prestador'), aurora('sindico')]), {
      tipo: 'fila',
      condominioId: 2,
    })
  })

  test('morador vai ao formulário do condomínio em que é morador', () => {
    assert.deepEqual(destinoDaEntrada([vista('morador')]), { tipo: 'formulario', condominioId: 1 })
  })

  test('prestadora no Vista e moradora no Aurora entra pelo formulário do Aurora', () => {
    assert.deepEqual(destinoDaEntrada([vista('prestador'), aurora('morador')]), {
      tipo: 'formulario',
      condominioId: 2,
    })
  })

  test('só prestador fica no login com o aviso', () => {
    assert.deepEqual(destinoDaEntrada([vista('prestador')]), { tipo: 'aviso-prestador' })
    assert.deepEqual(destinoDaEntrada([vista('prestador'), aurora('prestador')]), { tipo: 'aviso-prestador' })
  })

  test('lista vazia é acesso indisponível', () => {
    assert.deepEqual(destinoDaEntrada([]), { tipo: 'sem-acesso' })
  })

  test('papel desconhecido não abre nada', () => {
    assert.deepEqual(destinoDaEntrada([vista('zelador')]), { tipo: 'sem-acesso' })
  })

  test('papel desconhecido não vira destino: vale o vínculo reconhecido', () => {
    assert.deepEqual(destinoDaEntrada([vista('zelador'), aurora('morador')]), {
      tipo: 'formulario',
      condominioId: 2,
    })
    assert.deepEqual(destinoDaEntrada([vista('zelador'), aurora('prestador')]), { tipo: 'aviso-prestador' })
  })
})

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
