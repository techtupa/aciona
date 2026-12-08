// ORB-94: texto em até 2 linhas com "Ver mais"/"Ver menos" (pedido do Hugo). `cortado` é "o texto inteiro
// passa de 2 linhas", medido na tela com ele aberto ou fechado.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { textoRecolhido } from '../src/ocorrencias/texto-recolhido.js'

test('texto que cabe em 2 linhas não tem botão nem corte', () => {
  assert.deepEqual(textoRecolhido({ cortado: false, expandido: false }), {
    mostrarBotao: false,
    textoBotao: null,
    recolhido: false,
  })
})

test('texto que passa de 2 linhas fica recolhido, com "Ver mais"', () => {
  assert.deepEqual(textoRecolhido({ cortado: true, expandido: false }), {
    mostrarBotao: true,
    textoBotao: 'Ver mais',
    recolhido: true,
  })
})

test('expandido, o texto aparece inteiro, com "Ver menos"', () => {
  assert.deepEqual(textoRecolhido({ cortado: true, expandido: true }), {
    mostrarBotao: true,
    textoBotao: 'Ver menos',
    recolhido: false,
  })
})

test('expandido, mas a tela alargou e o texto passou a caber: o botão some', () => {
  assert.deepEqual(textoRecolhido({ cortado: false, expandido: true }), {
    mostrarBotao: false,
    textoBotao: null,
    recolhido: false,
  })
})
