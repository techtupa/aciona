// ORB-94: o chip da categoria com "Revisar categoria", na tabela e no cartão da fila.
import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'

const vite = await createServer({
  root: fileURLToPath(new URL('..', import.meta.url)),
  server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  optimizeDeps: { noDiscovery: true },
  appType: 'custom',
  logLevel: 'silent',
})
after(() => vite.close())
const { default: CategoriaNaFila } = await vite.ssrLoadModule('/src/components/CategoriaNaFila.jsx')

const html = (classificacao, extra = {}) =>
  renderToStaticMarkup(
    createElement(CategoriaNaFila, {
      id: 'categoria-AC-0001',
      classificacao,
      categorias: [{ slug: 'eletrica', nome: 'Elétrica', areaNome: 'Elétrica' }],
      onSalvar: async () => ({ ok: true }),
      ...extra,
    }),
  )

test('fechado, mostra o chip e o botão de revisar, sem o seletor', () => {
  const saida = html({ estado: 'sugerida', sugestao: { slug: 'eletrica', nome: 'Elétrica' }, categoria: null })
  assert.match(saida, /Elétrica · sugerida pela IA/)
  assert.match(saida, /<button[^>]*aria-expanded="false"[^>]*>Revisar categoria<\/button>/)
  assert.doesNotMatch(saida, /<select/)
})

test('a classificar tem destaque próprio e continua escrito', () => {
  const saida = html({ estado: 'a_classificar', sugestao: null, categoria: null })
  assert.match(saida, /categoria-na-fila__chip--a-classificar[^>]*>A classificar</)
})

test('a classificar, o botão diz "Classificar categoria"', () => {
  const saida = html({ estado: 'a_classificar', sugestao: null, categoria: null })
  assert.match(saida, /<button[^>]*aria-expanded="false"[^>]*>Classificar categoria<\/button>/)
  assert.doesNotMatch(saida, /Revisar categoria/)
})

test('categoria decidida pelo síndico não tem botão de revisar', () => {
  const saida = html({ estado: 'confirmada', sugestao: null, categoria: { slug: 'eletrica', nome: 'Elétrica' } })
  assert.match(saida, /Elétrica · confirmada/)
  assert.doesNotMatch(saida, /<button/)
})

test('o responsável aparece junto da categoria', () => {
  const saida = html({ estado: 'a_classificar' }, { complemento: 'Responsável: Ana' })
  assert.match(saida, /Responsável: Ana/)
})

// Revisão do #80: o motivo da categoria sugerida aparece em texto secundário, abaixo do chip.
test('a sugerida mostra o motivo da IA abaixo do chip', () => {
  const saida = html({ estado: 'sugerida', sugestao: { slug: 'eletrica', nome: 'Elétrica', motivo: 'Lâmpada queimada no hall.' }, categoria: null })
  assert.match(saida, /<p class="categoria-na-fila__motivo">Lâmpada queimada no hall\.<\/p>/)
  assert.ok(saida.indexOf('categoria-na-fila__chip') < saida.indexOf('categoria-na-fila__motivo'))
  assert.ok(saida.indexOf('categoria-na-fila__motivo') < saida.indexOf('Revisar categoria'), 'o motivo vem logo abaixo do chip, antes do botão')
})

test('sem motivo, não há o parágrafo', () => {
  assert.doesNotMatch(html({ estado: 'a_classificar', sugestao: null, categoria: null }), /categoria-na-fila__motivo/)
  assert.doesNotMatch(html({ estado: 'confirmada', sugestao: { slug: 'eletrica', nome: 'Elétrica', motivo: 'Antigo.' }, categoria: { slug: 'eletrica', nome: 'Elétrica' } }), /Antigo\./)
})
