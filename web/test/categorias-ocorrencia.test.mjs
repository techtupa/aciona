import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import {
  categoriaVigente,
  categoriasDasAreas,
  rotuloDaClassificacao,
} from '../src/ocorrencias/categorias.js'

const SUGESTAO = { slug: 'eletrica', nome: 'Elétrica e iluminação', motivo: 'Lâmpada.' }
const DECIDIDA = { slug: 'hidraulica', nome: 'Vazamentos e hidráulica' }

describe('categorias', () => {
  test('junta as categorias de todas as áreas, com o nome da área', () => {
    const areas = [
      { id: 1, nome: 'Elétrica', categorias: [{ slug: 'eletrica', nome: 'Elétrica e iluminação' }] },
      { id: 8, nome: 'Resíduos', categorias: [] },
      { id: 9, nome: 'Sem a lista' },
    ]
    assert.deepEqual(categoriasDasAreas(areas), [
      { slug: 'eletrica', nome: 'Elétrica e iluminação', areaNome: 'Elétrica' },
    ])
  })

  test('sem áreas, não há categorias', () => {
    assert.deepEqual(categoriasDasAreas(undefined), [])
  })

  for (const [estado, classificacao, esperada] of [
    ['sugerida', { sugestao: SUGESTAO, categoria: null }, SUGESTAO],
    ['confirmada', { sugestao: SUGESTAO, categoria: DECIDIDA }, DECIDIDA],
    ['corrigida', { sugestao: SUGESTAO, categoria: DECIDIDA }, DECIDIDA],
    ['a_classificar', { sugestao: null, categoria: null }, null],
  ]) {
    test(`vale a categoria certa quando ${estado}`, () => {
      assert.deepEqual(categoriaVigente({ estado, ...classificacao }), esperada)
    })
  }

  test('sem classificação, não há categoria', () => {
    assert.equal(categoriaVigente(null), null)
  })

  for (const [estado, rotulo] of [
    ['sugerida', 'Categoria sugerida pela IA'],
    ['a_classificar', 'A classificar'],
    ['confirmada', 'Categoria confirmada'],
    ['corrigida', 'Categoria corrigida pelo síndico'],
    [undefined, 'Classificação indisponível'],
  ]) {
    test(`rótulo de ${estado}`, () => {
      assert.equal(rotuloDaClassificacao(estado), rotulo)
    })
  }
})
