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
const { default: ResponsavelForm } = await vite.ssrLoadModule('/src/components/ResponsavelForm.jsx')

// Os dois botões de ação do formulário, na ordem da tela.
const botoes = (indisponiveis) =>
  renderToStaticMarkup(
    createElement(ResponsavelForm, {
      vista: {
        linhas: [],
        opcoes: [],
        salvarDesabilitado: indisponiveis,
        removerDesabilitado: indisponiveis,
      },
    }),
  ).match(/<button[^>]*>/g)

// O atributo disabled tiraria o foco do botão durante o envio. Quem impede o segundo envio é o reducer.
test('salvar e remover indisponíveis continuam focáveis', () => {
  const [salvar, remover] = botoes(true)
  for (const botao of [salvar, remover]) {
    assert.match(botao, /aria-disabled="true"/)
    assert.doesNotMatch(botao, / disabled=/)
  }
})

test('salvar e remover disponíveis não se anunciam indisponíveis', () => {
  for (const botao of botoes(false)) assert.doesNotMatch(botao, /disabled/)
})

test('a falha da lista oferece "Tentar novamente"', () => {
  const tela = renderToStaticMarkup(
    createElement(ResponsavelForm, { vista: { linhas: [], opcoes: [], tentarDaLista: true } }),
  )
  assert.match(tela, />Tentar novamente<\/button>/)
})
