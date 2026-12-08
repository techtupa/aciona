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
const { default: CategoriaEditor } = await vite.ssrLoadModule('/src/components/CategoriaEditor.jsx')

const botao = (inicial) =>
  renderToStaticMarkup(
    createElement(CategoriaEditor, {
      id: 'categoria',
      categorias: [{ slug: 'eletrica', nome: 'Elétrica', areaNome: 'Elétrica' }],
      inicial,
      onSalvar: async () => ({ ok: false }),
    }),
  ).match(/<button[^>]*>/)[0]

// O atributo disabled tira o foco do botão enquanto grava; na falha, a pessoa ficaria sem ele.
test('sem categoria escolhida, o botão de confirmar fica indisponível sem perder o foco', () => {
  assert.match(botao(''), /aria-disabled="true"/)
  assert.doesNotMatch(botao(''), / disabled=/)
})

test('com categoria escolhida, o botão de confirmar fica disponível', () => {
  assert.doesNotMatch(botao('eletrica'), /disabled/)
})
