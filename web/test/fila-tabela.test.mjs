// ORB-94: a fila em tabela no desktop. Tabela semântica, na ordem da API, com o nível em texto.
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
const { default: OccurrenceTable } = await vite.ssrLoadModule('/src/components/OccurrenceTable.jsx')

const ocorrencia = (numero, prioridade, extra = {}) => ({
  id: numero,
  number: numero,
  summary: `Relato ${numero}`,
  location: 'Garagem',
  status: 'registrada',
  createdAt: '2026-11-17T12:00:00Z',
  date: '17/11/2026',
  classification: { estado: 'a_classificar', sugestao: null, categoria: null },
  responsible: null,
  priority: prioridade,
  ...extra,
})

const html = (occurrences, total = occurrences.length) =>
  renderToStaticMarkup(
    createElement(
      MemoryRouter,
      null,
      createElement(OccurrenceTable, {
        condominiumName: 'Condomínio Vista',
        total,
        occurrences,
        categories: [],
        onClassify: async () => ({ ok: true }),
      }),
    ),
  )

const LINHAS = [
  ocorrencia('AC-0104', { estado: 'sugerida', nivel: 'urgente', nome: 'Urgente', motivo: 'Faísca no quadro.' }),
  ocorrencia('AC-0103', { estado: 'revisao_humana', nivel: null, nome: null, motivo: 'Falta saber se há outro acesso.' }),
  ocorrencia('AC-0102', { estado: 'desatualizada', nivel: null, nome: null, motivo: null }),
  ocorrencia('AC-0101', undefined),
]

const htmlParaTexto = (fragmento) =>
  fragmento
    .split(/<[^>]*>/)
    .join('')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')

test('a legenda tem o condomínio e o total', () => {
  assert.match(html(LINHAS, 5), /<caption[^>]*>.*Condomínio Vista.*5 ocorrências.*<\/caption>/s)
  assert.match(html(LINHAS.slice(0, 1), 1), /1 ocorrência</)
})

test('as colunas têm cabeçalho de coluna, na ordem do protótipo', () => {
  const ths = [...html(LINHAS).matchAll(/<th scope="col"[^>]*>(.*?)<\/th>/g)].map((m) => htmlParaTexto(m[1]))
  assert.deepEqual(ths, ['Ocorrência', 'Prioridade sugerida pela IA', 'Protocolo', 'Data', 'Status', 'Abrir'])
})

test('as linhas seguem a ordem recebida', () => {
  const numeros = [...html(LINHAS).matchAll(/Abrir ocorrência (AC-\d+)/g)].map((m) => m[1])
  assert.deepEqual(numeros, ['AC-0104', 'AC-0103', 'AC-0102', 'AC-0101'])
})

test('os 4 estados da prioridade aparecem em texto, e o urgente tem destaque', () => {
  const saida = html(LINHAS)
  assert.match(saida, /occurrence-row__priority--urgent[^>]*><strong>Urgente<\/strong>/)
  assert.match(saida, /Revisão humana/)
  assert.match(saida, /Falta saber se há outro acesso\./)
  assert.match(saida, /Sugestão desatualizada/)
  assert.match(saida, /O relato foi atualizado após a análise\./)
  assert.match(saida, /Prioridade indisponível/)
})

test('a linha tem protocolo, data, status em texto, categoria revisável, responsável e o link', () => {
  const saida = html([
    ocorrencia('AC-0100', undefined, { responsible: { usuario_id: 'x', nome_completo: 'Ana' } }),
  ])
  assert.match(saida, /<td[^>]*>AC-0100<\/td>/)
  assert.match(saida, /<time datetime="2026-11-17T12:00:00Z">17\/11\/2026<\/time>/i)
  assert.match(saida, /Registrada/)
  assert.match(saida, /A classificar/)
  assert.match(saida, /Classificar categoria/)
  assert.match(saida, /Responsável: Ana/)
  const link = saida.match(/<a [^>]*>/)[0]
  assert.match(link, /href="\/ocorrencias\/AC-0100"/)
  assert.match(link, /aria-label="Abrir ocorrência AC-0100"/)
})

// Pedido do Hugo: o motivo fica em até 2 linhas, com "Ver mais"/"Ver menos" quando passa disso. O texto
// inteiro fica sempre no DOM, sem title; o corte é visual e depende da medida na tela.
test('o motivo da prioridade usa o texto recolhível, inteiro no DOM e sem title', () => {
  const longo = 'a'.repeat(200)
  const saida = html([ocorrencia('AC-0099', { estado: 'sugerida', nivel: 'alta', nome: 'Alta', motivo: longo })])
  assert.match(saida, new RegExp(`<p id="[^"]+" class="occurrence-row__reason">${longo}</p>`))
  assert.doesNotMatch(saida, /occurrence-row__priority[\s\S]*title=/)
})
