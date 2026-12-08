import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import { areaDaCategoria, sugerirResponsavel } from '../src/encaminhamento/sugestao.js'

const AREAS = [
  { id: 1, nome: 'Elétrica', categorias: [{ slug: 'eletrica', nome: 'Elétrica e iluminação' }] },
  { id: 2, nome: 'Hidráulica', categorias: [{ slug: 'hidraulica', nome: 'Vazamentos' }] },
]
const designacao = (areaId, responsavel) => ({ area: { id: areaId }, responsavel })
const DESIGNACOES = [
  designacao(1, { usuario_id: 'u-paulo', nome_completo: 'Paulo Prestador' }),
  designacao(2, null),
]
const sugerida = (slug) => ({ estado: 'sugerida', sugestao: { slug }, categoria: null })
const sugerir = (classificacao, designacoes = DESIGNACOES) =>
  sugerirResponsavel({ classificacao, areas: AREAS, designacoes })

describe('sugestão de responsável', () => {
  test('usa a categoria sugerida quando o síndico não decidiu', () => {
    assert.deepEqual(sugerir(sugerida('eletrica')), { usuarioId: 'u-paulo', areaNome: 'Elétrica' })
  })

  test('a categoria decidida vale mais que a sugerida', () => {
    const corrigida = {
      estado: 'corrigida',
      sugestao: { slug: 'eletrica' },
      categoria: { slug: 'hidraulica' },
    }
    assert.equal(areaDaCategoria(corrigida, AREAS).id, 2)
    assert.equal(sugerir(corrigida), null)
  })

  test('sem categoria não há área nem sugestão', () => {
    const aClassificar = { estado: 'a_classificar', sugestao: null, categoria: null }
    assert.equal(areaDaCategoria(aClassificar, AREAS), null)
    assert.equal(sugerir(aClassificar), null)
  })

  test('categoria fora do catálogo não tem área', () => {
    assert.equal(areaDaCategoria(sugerida('outra'), AREAS), null)
  })

  test('área sem responsável não sugere ninguém', () => {
    assert.equal(sugerir(sugerida('hidraulica')), null)
  })

  for (const nome of [null, '   ']) {
    test(`responsável com nome ${JSON.stringify(nome)} não é sugerido`, () => {
      const semNome = [designacao(1, { usuario_id: 'u-x', nome_completo: nome })]
      assert.equal(sugerir(sugerida('eletrica'), semNome), null)
    })
  }
})
