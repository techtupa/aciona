import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import { textoDeContato } from '../src/responsaveis/textos.js'

describe('texto de contato da pessoa selecionada', () => {
  test('com telefone: "Telefone de contato · <número>"', () => {
    assert.equal(textoDeContato('11 90000-2402'), 'Telefone de contato · 11 90000-2402')
  })

  test('tira os espaços das pontas do número', () => {
    assert.equal(textoDeContato('  11 90000-2402 '), 'Telefone de contato · 11 90000-2402')
  })

  for (const [nome, valor] of [['null', null], ['ausente', undefined], ['vazio', ''], ['só espaços', '   '], ['não é texto', 123]]) {
    test(`sem telefone (${nome}): "Telefone de contato não informado."`, () => {
      assert.equal(textoDeContato(valor), 'Telefone de contato não informado.')
    })
  }
})
