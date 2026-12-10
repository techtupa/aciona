import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ACAO, reducer } from '../src/ocorrencias/detalhe.js'

import { podeRevisar } from '../src/ocorrencias/prioridade.js'
import * as revisao from '../src/prioridade/revisao.js'

const ocorrenciaAberta = { papel: 'sindico', status: 'registrada', em_incidente: false, prioridade: { versao: 3 } }
const detalhe = { carga: 'pronta', cargaId: 0, ocorrencia: ocorrenciaAberta }
const enviando = { fase: 'salvando', nivel: 'alta', justificativa: 'Vazamento.', versao: 3 }
const falha = { tipo: ACAO.CARREGAR_FALHA, cargaId: 0, status: 503 }

test('encerrar a revisão localmente mantém o detalhe pronto e impede outra revisão', () => {
  const estado = reducer(detalhe, { tipo: ACAO.PRIORIDADE_ENCERRADA })
  assert.equal(estado.carga, 'pronta')
  assert.equal(estado.ocorrencia.status, 'registrada')
  assert.equal(estado.ocorrencia.prioridade, ocorrenciaAberta.prioridade)
  assert.equal(podeRevisar(estado.ocorrencia), false)
  assert.equal(podeRevisar(ocorrenciaAberta), true)
})

for (const status of ['resolvida', 'registrada']) {
  test(`409 não revisável prevalece sobre releitura com status ${status}`, () => {
    const ocorrencia = { ...ocorrenciaAberta, status, prioridade: { versao: 4 } }
    const carga = { tipo: ACAO.CARREGAR_OK, cargaId: 0, ocorrencia }
    const { acoes, resultado } = revisao.resolverConflito('prioridade_nao_revisavel', carga)
    assert.deepEqual(acoes, [carga, { tipo: ACAO.PRIORIDADE_ENCERRADA }])
    const estado = acoes.reduce(reducer, detalhe)
    assert.equal(estado.ocorrencia.prioridade, ocorrencia.prioridade)
    assert.equal(podeRevisar(estado.ocorrencia), false)
    assert.deepEqual(resultado, { tipo: 'nao_revisavel' })
  })
}

test('409 não revisável e releitura falha: mantém detalhe, retira botão e fecha com M3', () => {
  const { acoes, resultado } = revisao.resolverConflito('prioridade_nao_revisavel', falha)
  const estado = acoes.reduce(reducer, detalhe)
  assert.equal(estado.carga, 'pronta')
  assert.equal(podeRevisar(estado.ocorrencia), false)
  assert.deepEqual(revisao.reducer(enviando, resultado), {
    fase: 'concluida', mensagem: 'Este relato não pode mais ter a prioridade revisada.',
  })
})

test('409 prioridade alterada e releitura falha: mantém detalhe e campos na janela com M4', () => {
  const { acoes, resultado } = revisao.resolverConflito('prioridade_alterada', falha)
  assert.deepEqual(acoes, [])
  const janela = revisao.reducer(enviando, resultado)
  assert.deepEqual(janela, {
    ...enviando, fase: 'erro', campos: undefined,
    mensagem: 'Não foi possível salvar a prioridade. Tente novamente.',
  })
})

test('revisão atualiza apenas a prioridade e o histórico na ocorrência carregada', () => {
  const ocorrencia = { numero: 'AC-0042', status: 'em_andamento', prioridade: {}, historico: [] }
  const prioridade = { versao: 12 }
  const historico = [{ tipo: 'prioridade' }]
  const estado = reducer(
    { carga: 'pronta', ocorrencia },
    { tipo: ACAO.PRIORIDADE_SALVA, prioridade, historico },
  )
  assert.deepEqual(estado.ocorrencia, { ...ocorrencia, prioridade, historico })
})
