// ORB-112: aviso compartilhado de condomínio indisponível e etapa de escolha entre opções autorizadas.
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
const { default: CondominioIndisponivel } = await vite.ssrLoadModule(
  '/src/components/CondominioIndisponivel.jsx',
)

const render = (props) =>
  renderToStaticMarkup(
    createElement(CondominioIndisponivel, {
      escolhendo: false,
      onIniciarEscolha: () => {},
      onSelecionar: () => {},
      ...props,
    }),
  )

test('com 1 condomínio autorizado, usa FeedbackMessage de erro com foco no título e botão principal para o condomínio', () => {
  const html = render({
    estado: {
      tipo: 'indisponivel',
      recuperacao: 'unico',
      destino: { id: 2, nome: 'Aurora' },
    },
  })

  assert.match(html, /class="feedback-message feedback-message--error"/)
  assert.match(html, /role="alert"/)
  assert.match(html, /<h3 tabindex="-1">Condomínio indisponível<\/h3>/)
  assert.match(html, /Sua conta não tem acesso ao condomínio deste link\./)
  assert.match(
    html,
    /<button[^>]*class="button button--primary"[^>]*>Ir para o Condomínio Aurora<\/button>/,
  )
})

test('com múltiplos condomínios autorizados, na etapa inicial mostra o botão Escolher condomínio', () => {
  const html = render({
    estado: {
      tipo: 'indisponivel',
      recuperacao: 'escolher',
      opcoes: [
        { id: '1', name: 'Vista' },
        { id: '2', name: 'Aurora' },
      ],
    },
  })

  assert.match(html, /role="alert"/)
  assert.match(html, /<h3 tabindex="-1">Condomínio indisponível<\/h3>/)
  assert.match(
    html,
    /<button[^>]*class="button button--primary"[^>]*>Escolher condomínio<\/button>/,
  )
  assert.doesNotMatch(html, /Condomínio Vista/)
})

test('na etapa de escolha (escolhendo=true), renderiza apenas os botões secundários das opções autorizadas', () => {
  const html = render({
    escolhendo: true,
    estado: {
      tipo: 'indisponivel',
      recuperacao: 'escolher',
      opcoes: [
        { id: '2', name: 'Aurora' },
        { id: '8', name: 'Ipê' },
      ],
    },
  })

  assert.doesNotMatch(html, /role="alert"/)
  assert.match(
    html,
    /<button[^>]*class="button button--secondary"[^>]*>Condomínio Aurora<\/button>/,
  )
  assert.match(
    html,
    /<button[^>]*class="button button--secondary"[^>]*>Condomínio Ipê<\/button>/,
  )
})

test('sem opções autorizadas, informa a indisponibilidade da área e mostra a ação de retorno sem listar condomínios', () => {
  const html = render({
    estado: {
      tipo: 'indisponivel',
      recuperacao: 'sem_opcoes',
    },
    acaoSemOpcoes: {
      rotulo: 'Ir para a entrada do Aciona',
      onClick: () => {},
    },
  })

  assert.match(html, /role="alert"/)
  assert.match(html, /Sua conta não tem acesso ao condomínio deste link\./)
  assert.match(html, /O acesso a esta área não está disponível para a sua conta\./)
  assert.match(
    html,
    /<button[^>]*class="button button--secondary"[^>]*>Ir para a entrada do Aciona<\/button>/,
  )
})
