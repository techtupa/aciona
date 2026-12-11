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
          prioridade_vigente: { origem: 'sindico', nivel: 'alta', nome: 'Alta' },
          ...extra,
        },
        categories: [],
        onClassify: async () => ({ ok: true }),
      }),
    ),
  )

test('mostra protocolo, título, local, status e a data da fila', () => {
  const saida = html()
  assert.match(saida, /AC-0105/)
  assert.match(saida, /<h2[^>]*>Água na rampa da garagem<\/h2>/)
  assert.match(saida, /Garagem/)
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
  assert.match(html(), /Alta<\/strong> Definida pelo síndico/)
  const urgente = html({ prioridade_vigente: { origem: 'ia', nivel: 'urgente', nome: 'Urgente' } })
  assert.match(urgente, /occurrence-item__priority--urgent[^>]*><strong>Urgente<\/strong> Sugerida pela IA/)
})

test('sem vigente, informa Sem prioridade', () => {
  assert.match(html({ prioridade_vigente: null }), />Sem prioridade</)
})

test('o cartão mostra o estado e o motivo abaixo de Sem prioridade', () => {
  const priority = { estado: 'revisao_humana', motivo: 'Diga se há outro acesso.' }
  const saida = html({ number: 'AC-0373', prioridade_vigente: null, priority })
  assert.match(saida, /<strong>Sem prioridade<\/strong>.*>Revisão humana<\/span><p[^>]*>Diga se há outro acesso\.<\/p>/)
  assert.match(saida, /Abrir ocorrência AC-0373/)
  assert.doesNotMatch(html({ priority }), /Revisão humana|Diga se há outro acesso/)
})

test('o cartão distingue sugestão indisponível e desatualizada de uma análise ausente', () => {
  const semNivel = priority => html({ prioridade_vigente: null, priority })
  assert.match(semNivel({ estado: 'indisponivel' }), /Prioridade indisponível/)
  assert.match(semNivel({ estado: 'desatualizada' }), /Sugestão desatualizada.*O relato foi atualizado após a análise\./)
  assert.doesNotMatch(semNivel(null), /Revisão humana|Prioridade indisponível|Sugestão desatualizada/)
})

test('o link abre o detalhe', () => {
  const link = html().match(/<a [^>]*>/)[0]
  assert.match(link, /href="\/ocorrencias\/AC-0105"/)
  assert.match(link, /aria-label="Abrir ocorrência AC-0105"/)
})

test('o cartão mostra o motivo só enquanto a IA define a prioridade', () => {
  assert.match(html({ prioridade_vigente: { origem: 'ia', nivel: 'alta', nome: 'Alta' } }), /A água continua se espalhando pela rampa/)
  assert.doesNotMatch(html(), /A água continua se espalhando pela rampa/)
})
