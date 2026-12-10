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
const { default: PrioridadeAtual } = await vite.ssrLoadModule('/src/components/PrioridadeAtual.jsx')

// Só o card: o <dialog> precisa de um navegador; showModal() não roda no HTML estático.
function html(extra = {}) {
  const ocorrencia = {
    papel: 'sindico',
    status: 'registrada',
    em_incidente: false,
    prioridade: { vigente: { nome: 'Alta' }, origem: 'sindico' },
    historico: [{
      tipo: 'prioridade', prioridade_anterior: { nome: 'Média' }, prioridade_nova: { nome: 'Alta' },
      autor: { nome_completo: 'Ana' }, criado_em: '2026-12-10T12:00:00Z', justificativa: 'Água no corredor.',
    }],
    ...extra,
  }
  return renderToStaticMarkup(createElement(PrioridadeAtual, { ocorrencia }))
}

const botao = /<button\b[^>]*>Revisar prioridade<\/button>/

test('o card mostra o nível com origem e a justificativa no histórico', () => {
  const saida = html()
  assert.match(saida, /<h2[^>]*>Prioridade atual<\/h2>/)
  assert.match(saida, /<strong>Alta · Definida pelo síndico<\/strong>/)
  assert.match(saida, /<h3>Histórico de prioridade<\/h3><ol><li><strong>Média → Alta · Ana[^<]*<\/strong><p>Água no corredor\.<\/p>/)
})

test('morador não recebe card nem botão mesmo com prioridade no detalhe', () => {
  assert.equal(html({ papel: 'morador' }), '')
})

test('relato avulso aberto tem botão de revisão', () => assert.match(html(), botao))
test('relato resolvido não tem botão de revisão', () => assert.doesNotMatch(html({ status: 'resolvida' }), botao))
test('relato em incidente não tem botão de revisão', () => assert.doesNotMatch(html({ em_incidente: true }), botao))
test('prioridadeEncerrada tira o botão mesmo em avulso aberto', () => assert.doesNotMatch(html({ prioridadeEncerrada: true }), botao))
