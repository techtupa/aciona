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
const { default: Carregando } = await vite.ssrLoadModule('/src/components/Carregando.jsx')

const tela = renderToStaticMarkup(
  createElement(Carregando, { texto: 'Carregando a fila…', className: 'bloco' }),
)

// Sem <label>: um estilo de rótulo da tela (como o do encaminhamento) mudaria o texto do carregando.
test('o bloco mostra o texto como rótulo de um progresso sem valor', () => {
  const [, id] = tela.match(/<span id="([^"]+)">/) ?? []
  assert.equal(
    tela,
    `<div class="bloco"><div class="carregando"><span id="${id}">Carregando a fila…</span><progress aria-labelledby="${id}"></progress></div></div>`,
  )
})

// O guia pede o progresso no lugar de uma região viva para estados intermediários.
test('o carregando não é uma região viva', () => {
  assert.doesNotMatch(tela, /role=|aria-live/)
})
