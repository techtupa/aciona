import assert from 'node:assert/strict'
import { test } from 'node:test'
import { cardDaPrioridade, mudancaDePrioridade, podeRevisar, prioridadeVigenteNaFila } from '../src/ocorrencias/prioridade.js'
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
    texto({ estado: 'desatualizada', motivo: 'Motivo antigo.' }),
    'Sugestão desatualizada O relato foi atualizado após a análise.',
  )
  assert.equal(texto(null), 'Prioridade indisponível')
})

for (const [caso, valor] of [
  ['indisponível', { estado: 'indisponivel' }],
  ['ausente', undefined],
  ['em estado desconhecido', { ...sugestao, estado: 'outro' }],
  ['sem nome', { ...sugestao, nome: null }],
]) {
  test(`sugestão ${caso} aparece como indisponível no card`, () => {
    assert.equal(cardDaPrioridade({ sugestao: valor }, []).texto, 'Prioridade indisponível')
  })
}

for (const [caso, autor] of [['conta apagada', null], ['sem perfil', { nome_completo: null }]]) {
  const historico = [{ ...evento, autor }]
  test(`card omite o autor (${caso})`, () => {
    const [entrada] = cardDaPrioridade({ vigente }, historico).entradas
    assert.equal(entrada.linha, 'Sem prioridade → Alta · 01/01/2020, 09:00')
  })
  test(`histórico geral omite o autor (${caso})`, () => {
    assert.deepEqual(linhasDoHistorico(historico), [{
      titulo: 'Prioridade: Sem prioridade → Alta', detalhe: '01/01/2020, 09:00',
      justificativa: evento.justificativa,
    }])
  })
}

test('histórico nulo não gera entradas no card', () => {
  assert.deepEqual(cardDaPrioridade({ vigente }, null).entradas, [])
})

test('primeira mudança parte de Sem prioridade', () => {
  assert.equal(mudancaDePrioridade(evento), 'Sem prioridade → Alta')
})

test('morador não pode revisar mesmo quando vem prioridade no detalhe', () => {
  assert.equal(podeRevisar({ papel: 'morador', status: 'registrada', em_incidente: false, prioridade: { vigente } }), false)
})

test('só avulso aberto com dados de prioridade permite revisão, mesmo sem sugestão', () => {
  assert.equal(podeRevisar({ papel: 'sindico', status: 'registrada', em_incidente: false, prioridade: null }), false)
  for (const status of ['registrada', 'em_andamento', 'resolvida']) {
    for (const em_incidente of [true, false]) {
      assert.equal(
        podeRevisar({ papel: 'sindico', status, em_incidente, prioridade: { vigente: null } }),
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

test('o destaque na fila vem do nível vigente, não da sugestão', () => {
  const urgente = { nivel: 'urgente', nome: 'Urgente' }
  const fila = (nivel) => prioridadeVigenteNaFila({ prioridade_vigente: nivel, priority: urgente })
  assert.equal(fila(urgente).titulo, 'Urgente')
  assert.equal(fila(urgente).urgente, true)
  assert.equal(fila(vigente).urgente, false)
  assert.equal(fila(null).urgente, false)
})

test('a fila usa o nome vigente da API e só mostra o motivo para origem ia', () => {
  const fila = (origem) => prioridadeVigenteNaFila({
    prioridade_vigente: { nivel: 'media', nome: 'Média', origem }, priority: sugestao,
  })
  assert.equal(fila('ia').titulo, 'Média')
  assert.equal(fila('ia').texto, sugestao.motivo)
  assert.equal(fila('sindico').texto, null)
  assert.equal(prioridadeVigenteNaFila({ prioridade_vigente: null, priority: sugestao }).texto, null)
})

test('a fila separa o estado da análise do nível vigente', () => {
  const fila = (priority, prioridade_vigente = null) => prioridadeVigenteNaFila({ priority, prioridade_vigente })
  const revisao = { estado: 'revisao_humana', motivo: 'Confira a passagem.' }
  assert.equal(fila(revisao).titulo, 'Sem prioridade')
  assert.equal(fila(revisao).estadoDaAnalise, 'Revisão humana')
  assert.equal(fila(revisao).texto, revisao.motivo)
  assert.equal(fila(revisao, { ...vigente, origem: 'sindico' }).estadoDaAnalise, undefined)
  assert.equal(fila({ estado: 'indisponivel' }).estadoDaAnalise, 'Prioridade indisponível')
  assert.equal(fila({ estado: 'desatualizada', motivo: 'Motivo antigo.' }).texto, 'O relato foi atualizado após a análise.')
  assert.equal(fila(null).estadoDaAnalise, undefined)
})

test('histórico geral não confunde prioridade nem tipo desconhecido com encaminhamento', () => {
  const [outra, linha] = linhasDoHistorico([evento, { ...evento, tipo: 'outro' }])
  assert.deepEqual(linha, {
    titulo: 'Prioridade: Sem prioridade → Alta',
    detalhe: '01/01/2020, 09:00 · por Ana Silva',
    justificativa: evento.justificativa,
  })
  assert.equal(outra.titulo, 'Atualização da ocorrência')
})
