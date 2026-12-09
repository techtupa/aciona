import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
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

const ler = (caminho) => readFileSync(new URL(`../src/${caminho}`, import.meta.url), 'utf8')
const ESTILO = ler('components/CategoriaEditor.css')
const VARIAVEIS = ler('styles/variables.css')
// O valor da variável usada como cor de texto na regra do seletor.
const corDe = (seletor) => {
  const regra = ESTILO.slice(ESTILO.indexOf(`${seletor} {`))
  const [, nome] = regra.slice(0, regra.indexOf('}')).match(/\scolor: var\((--[\w-]+)\);/) ?? []
  return VARIAVEIS.match(new RegExp(`${nome}: (#\\w+);`))?.[1].toUpperCase()
}

test('o editor de categoria só usa cores das variáveis', () => {
  assert.doesNotMatch(ESTILO, /#[0-9a-f]{3,8}\b|\b(rgb|hsl)a?\(|:\s*(white|black)\b/i)
})

test('com as variáveis, o texto do botão e o do erro mantêm a cor', () => {
  assert.equal(corDe('.categoria-editor button'), '#FFFFFF')
  assert.equal(corDe('.categoria-editor [role="alert"]'), '#B42318')
})

const semCategorias = (props) =>
  renderToStaticMarkup(
    createElement(CategoriaEditor, { id: 'categoria', categorias: [], inicial: '', ...props }),
  )

test('sem categorias o editor avisa, a não ser que a tela já avise', () => {
  const aviso = /Não foi possível carregar as categorias\./
  assert.match(semCategorias(), aviso)
  assert.doesNotMatch(semCategorias({ avisarSemCategorias: false }), aviso)
})
