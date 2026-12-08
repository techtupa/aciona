// ORB-94: a categoria compacta da fila (chip + "Revisar categoria"), na tabela e no cartão.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { categoriaNaFila } from '../src/ocorrencias/categorias.js'

const SUGESTAO = { slug: 'eletrica', nome: 'Elétrica e iluminação', motivo: 'Lâmpada.' }
const DECIDIDA = { slug: 'hidraulica', nome: 'Vazamentos e hidráulica' }

test('sugerida mostra o nome, diz que é da IA e pode ser revisada', () => {
  assert.deepEqual(categoriaNaFila({ estado: 'sugerida', sugestao: SUGESTAO, categoria: null }), {
    texto: 'Elétrica e iluminação · sugerida pela IA',
    aClassificar: false,
    revisavel: true,
    acao: 'Revisar categoria',
  })
})

test('a classificar fica em destaque e o botão diz classificar, porque não há o que revisar', () => {
  assert.deepEqual(categoriaNaFila({ estado: 'a_classificar', sugestao: null, categoria: null }), {
    texto: 'A classificar',
    aClassificar: true,
    revisavel: true,
    acao: 'Classificar categoria',
  })
})

test('confirmada e corrigida mostram a decisão do síndico, sem revisar na fila', () => {
  assert.deepEqual(categoriaNaFila({ estado: 'confirmada', sugestao: SUGESTAO, categoria: DECIDIDA }), {
    texto: 'Vazamentos e hidráulica · confirmada',
    aClassificar: false,
    revisavel: false,
    acao: null,
  })
  assert.deepEqual(categoriaNaFila({ estado: 'corrigida', sugestao: SUGESTAO, categoria: DECIDIDA }), {
    texto: 'Vazamentos e hidráulica · corrigida',
    aClassificar: false,
    revisavel: false,
    acao: null,
  })
})

test('sem classificação, estado desconhecido ou sugerida sem a sugestão, aparece indisponível e pode ser revisada', () => {
  const indisponivel = { texto: 'Classificação indisponível', aClassificar: false, revisavel: true, acao: 'Revisar categoria' }
  assert.deepEqual(categoriaNaFila(null), indisponivel)
  assert.deepEqual(categoriaNaFila({ estado: 'nova_coisa' }), indisponivel)
  assert.deepEqual(categoriaNaFila({ estado: 'sugerida', sugestao: null, categoria: null }), indisponivel)
})

test('a regra de revisar é a de hoje: só não revisa quando o síndico já decidiu', () => {
  assert.deepEqual(categoriaNaFila({ estado: 'confirmada', sugestao: null, categoria: null }), {
    texto: 'Classificação indisponível',
    aClassificar: false,
    revisavel: false,
    acao: null,
  })
})
