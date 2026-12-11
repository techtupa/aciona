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
  prioridade_vigente: prioridade,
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
  ocorrencia('AC-0104', { origem: 'sindico', nivel: 'urgente', nome: 'Urgente' }),
  ocorrencia('AC-0103', { origem: 'ia', nivel: 'media', nome: 'Média' }),
  ocorrencia('AC-0102', null),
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
  assert.deepEqual(ths, ['Ocorrência', 'Prioridade', 'Protocolo', 'Data', 'Status', 'Abrir'])
})

test('as linhas seguem a ordem recebida', () => {
  const numeros = [...html(LINHAS).matchAll(/Abrir ocorrência (AC-\d+)/g)].map((m) => m[1])
  assert.deepEqual(numeros, ['AC-0104', 'AC-0103', 'AC-0102', 'AC-0101'])
})

test('o nível vigente e sua origem aparecem em texto, e o urgente tem destaque', () => {
  const saida = html(LINHAS)
  assert.match(saida, /occurrence-row__priority--urgent[^>]*><strong>Urgente<\/strong>/)
  assert.match(saida, /Definida pelo síndico/)
  assert.match(saida, /Sugerida pela IA/)
  assert.match(saida, /Sem prioridade/)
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

test('a linha mostra o motivo só enquanto a IA define a prioridade', () => {
  const extra = { priority: { estado: 'sugerida', nome: 'Alta', motivo: 'Rampa bloqueada.' } }
  const linha = origem => html([ocorrencia('AC-0099', { origem, nivel: 'alta', nome: 'Alta' }, extra)])
  assert.match(linha('ia'), /Rampa bloqueada/)
  assert.doesNotMatch(linha('sindico'), /Rampa bloqueada/)
})

test('a linha AC-0373 mostra o estado e o motivo abaixo de Sem prioridade', () => {
  const priority = { estado: 'revisao_humana', motivo: 'Diga se há outro acesso.' }
  const saida = html([ocorrencia('AC-0373', null, { priority })])
  assert.match(saida, /<strong>Sem prioridade<\/strong>.*>Revisão humana<\/span><p[^>]*>Diga se há outro acesso\.<\/p>/)
  assert.match(saida, /Abrir ocorrência AC-0373/)

  const manual = html([ocorrencia('AC-0373', { origem: 'sindico', nivel: 'alta', nome: 'Alta' }, { priority })])
  assert.match(manual, /<strong>Alta<\/strong>.*Definida pelo síndico/)
  assert.doesNotMatch(manual, /Revisão humana|Diga se há outro acesso/)
})
