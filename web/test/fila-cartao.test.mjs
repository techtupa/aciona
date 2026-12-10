// ORB-94: o cartão da fila no mobile, como no protótipo: chip da categoria e "IA · {nome}".
import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { createServer } from 'vite'

const vite = await createServer({
  root: fileURLToPath(new URL('..', import.meta.url)),
  server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  optimizeDeps: { noDiscovery: true },
  appType: 'custom',
  logLevel: 'silent',
})
after(() => vite.close())
const { default: OccurrenceItem } = await vite.ssrLoadModule('/src/components/OccurrenceItem.jsx')

const html = (extra = {}) =>
  renderToStaticMarkup(
    createElement(
      MemoryRouter,
      null,
      createElement(OccurrenceItem, {
        occurrence: {
          id: 'AC-0105',
          number: 'AC-0105',
          summary: 'Água na rampa da garagem',
          location: 'Garagem',
          status: 'registrada',
          createdAt: '2026-11-17T12:00:00Z',
          date: '17/11/2026',
          classification: { estado: 'sugerida', sugestao: { slug: 'hidraulica', nome: 'Hidráulica' }, categoria: null },
          responsible: { usuario_id: 'x', nome_completo: 'Ana' },
          priority: { estado: 'sugerida', nivel: 'alta', nome: 'Alta', motivo: 'A água continua se espalhando pela rampa.' },
          ...extra,
        },
        categories: [],
        onClassify: async () => ({ ok: true }),
      }),
    ),
  )

test('mostra protocolo, título, local, motivo, status e a data da fila', () => {
  const saida = html()
  assert.match(saida, /AC-0105/)
  assert.match(saida, /<h2[^>]*>Água na rampa da garagem<\/h2>/)
  assert.match(saida, /Garagem/)
  assert.match(saida, /A água continua se espalhando pela rampa\./)
  assert.match(saida, /Registrada/)
  assert.match(saida, /<time datetime="2026-11-17T12:00:00Z">17\/11\/2026<\/time>/i)
})

test('a categoria vem em chip, revisável, com o responsável junto', () => {
  const saida = html()
  assert.match(saida, /Hidráulica · sugerida pela IA/)
  assert.match(saida, /Revisar categoria/)
  assert.match(saida, /Responsável: Ana/)
  assert.doesNotMatch(saida, /<select/)
})

test('a prioridade aparece na forma curta, e o urgente tem destaque', () => {
  assert.match(html(), /occurrence-item__priority[^>]*>IA · Alta</)
  const urgente = html({ priority: { estado: 'sugerida', nivel: 'urgente', nome: 'Urgente', motivo: 'x' } })
  assert.match(urgente, /occurrence-item__priority--urgent[^>]*>IA · Urgente</)
})

test('sem nível, a forma curta é o estado', () => {
  assert.match(html({ priority: { estado: 'revisao_humana', nivel: null, nome: null, motivo: 'Diga se há outro acesso.' } }), />Revisão humana</)
  assert.match(html({ priority: undefined }), />Prioridade indisponível</)
})

test('o link abre o detalhe', () => {
  const link = html().match(/<a [^>]*>/)[0]
  assert.match(link, /href="\/ocorrencias\/AC-0105"/)
  assert.match(link, /aria-label="Abrir ocorrência AC-0105"/)
})

// Pedido do Hugo: no cartão, o motivo também usa o texto recolhível (até 2 linhas, "Ver mais"/"Ver menos").
test('o motivo da prioridade usa o texto recolhível, inteiro no DOM e sem title', () => {
  const saida = html()
  assert.match(saida, /<p id="[^"]+" class="occurrence-item__reason">A água continua se espalhando pela rampa\.<\/p>/)
  assert.doesNotMatch(saida, /title=/)
})
