// ORB-94: o componente genérico do texto em até 2 linhas. Renderizado no servidor, onde não há medida
// nem clique: `cortadoInicial` e `expandidoInicial` dão o estado do primeiro render. O clique, a medida e
// a mudança de largura estão conferidos no navegador (docs/evidencias).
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
const { default: TextoRecolhivel } = await vite.ssrLoadModule('/src/components/TextoRecolhivel.jsx')

const TEXTO = 'Fios expostos e faíscas no quadro do hall, com moradores passando ao lado o tempo todo.'
const html = (props = {}) => renderToStaticMarkup(createElement(TextoRecolhivel, { texto: TEXTO, className: 'motivo', ...props }))
const paragrafo = (saida) => saida.match(/<p [^>]*>/)[0]
const botao = (saida) => saida.match(/<button [^>]*>[^<]*<\/button>/)?.[0]

test('texto que cabe em 2 linhas não tem botão nem corte', () => {
  const saida = html()
  assert.equal(botao(saida), undefined)
  assert.doesNotMatch(paragrafo(saida), /texto-recolhivel--recolhido/)
  assert.match(paragrafo(saida), /class="motivo"/)
  assert.ok(saida.includes(TEXTO))
})

test('cortado, fica recolhido com "Ver mais", ligado ao parágrafo', () => {
  const saida = html({ cortadoInicial: true })
  const p = paragrafo(saida)
  const b = botao(saida)
  assert.match(p, /class="motivo texto-recolhivel--recolhido"/)
  assert.match(b, /type="button"/)
  assert.match(b, /aria-expanded="false"/)
  assert.match(b, />Ver mais</)
  const id = p.match(/id="([^"]+)"/)[1]
  assert.match(b, new RegExp(`aria-controls="${id}"`))
  assert.ok(saida.includes(TEXTO), 'o texto inteiro fica no DOM mesmo recolhido')
})

test('expandido, vira "Ver menos" e o parágrafo perde o corte', () => {
  const saida = html({ cortadoInicial: true, expandidoInicial: true })
  assert.doesNotMatch(paragrafo(saida), /texto-recolhivel--recolhido/)
  assert.match(botao(saida), /aria-expanded="true"/)
  assert.match(botao(saida), />Ver menos</)
  assert.ok(saida.includes(TEXTO))
})

test('sem title em nenhum estado', () => {
  for (const props of [{}, { cortadoInicial: true }, { cortadoInicial: true, expandidoInicial: true }]) {
    assert.doesNotMatch(html(props), /title=/)
  }
})
