import assert from 'node:assert/strict'
import { test } from 'node:test'
import { cardDaPrioridade, podeRevisar, prioridadeVigenteNaFila } from '../src/ocorrencias/prioridade.js'
import { linhasDoHistorico } from '../src/encaminhamento/textos.js'

const vigente = { nivel: 'alta', nome: 'Alta' }
const sugestao = { estado: 'sugerida', nome: 'Média', motivo: 'Há passagem.' }
const evento = {
  tipo: 'prioridade',
  prioridade_anterior: null,
  prioridade_nova: vigente,
  autor: { nome_completo: 'Ana Silva' },
  criado_em: '2020-01-01T12:00:00Z',
  justificativa: 'Entrada fechada.',
}

test('card distingue decisão e sugestão e filtra do último evento para o primeiro', () => {
  const card = cardDaPrioridade({ vigente, origem: 'sindico', sugestao, decisao: vigente }, [
    evento,
    { tipo: 'registro' },
    { ...evento, prioridade_anterior: vigente },
  ])
  assert.equal(card.linha, 'Alta · Definida pelo síndico')
  assert.equal(card.texto, 'IA sugeriu Média. Há passagem.')
  assert.deepEqual(
    card.entradas.map((e) => e.linha),
    [
      'Alta → Alta · Ana Silva · 01/01/2020, 09:00',
      'Sem prioridade → Alta · Ana Silva · 01/01/2020, 09:00',
    ],
  )
  assert.equal(card.entradas[0].justificativa, evento.justificativa)
  assert.equal(cardDaPrioridade({ sugestao }, []).texto, sugestao.motivo)
})

test('o detalhe explica a revisão humana, a sugestão desatualizada e a indisponibilidade', () => {
  const texto = (sugestao) => cardDaPrioridade({ sugestao }, []).texto
  assert.equal(
    texto({ estado: 'revisao_humana', motivo: 'Confira a passagem.' }),
    'Revisão humana Confira a passagem.',
  )
  assert.equal(
    texto({ estado: 'desatualizada' }),
    'Sugestão desatualizada O relato foi atualizado após a análise.',
  )
  assert.equal(texto(null), 'Prioridade indisponível')
})

test('só avulso aberto com dados de prioridade permite revisão, mesmo sem sugestão', () => {
  for (const status of ['registrada', 'em_andamento', 'resolvida']) {
    for (const em_incidente of [true, false]) {
      assert.equal(
        podeRevisar({ status, em_incidente, prioridade: { vigente: null } }),
        status !== 'resolvida' && !em_incidente,
      )
    }
  }
})
test('vigente nula ou definida na fila', () => {
  assert.equal(prioridadeVigenteNaFila({ prioridade_vigente: null }).titulo, 'Sem prioridade')
  assert.equal(
    prioridadeVigenteNaFila({ prioridade_vigente: { ...vigente, origem: 'ia' } }).origem,
    'Sugerida pela IA',
  )
})
test('histórico geral não confunde prioridade nem tipo desconhecido com encaminhamento', () => {
  const [outra, linha] = linhasDoHistorico([evento, { ...evento, tipo: 'outro' }])
  assert.deepEqual(linha, {
    titulo: 'Prioridade: Sem prioridade → Alta',
    detalhe: '01/01/2020, 09:00 · por Ana Silva',
    justificativa: evento.justificativa,
  })
  assert.doesNotMatch(outra.titulo, /Encaminhada para/)
})
