import assert from 'node:assert/strict'
import { test } from 'node:test'
import { reducer, fechada } from '../src/prioridade/revisao.js'

const abrir = (vigente = { nivel: 'media' }) =>
  reducer(fechada, { tipo: 'abrir', prioridade: { vigente, versao: null } })
const escrever = (e, valor) => reducer(e, { tipo: 'editar', campo: 'justificativa', valor })
const salvar = (e) => reducer(e, { tipo: 'salvar' })
const enviando = () => salvar(escrever(abrir(), ' Nota. '))
test('abre no vigente com justificativa vazia; cancelar fecha', () => {
  assert.equal(abrir().nivel, 'media')
  assert.equal(abrir().justificativa, '')
})

test('sem prioridade vigente, abre sem nenhum nível marcado', () => {
  assert.equal(abrir(null).nivel, '')
  assert.equal(reducer(abrir(), { tipo: 'cancelar' }), fechada)
})
test('valida campos antes de salvar', () => {
  assert.deepEqual(salvar(escrever(abrir(null), ' ')).campos, {
    nivel: 'Escolha uma prioridade válida.',
    justificativa: 'Informe a justificativa.',
  })
  assert.equal(
    salvar(escrever(abrir(), 'a'.repeat(1001))).campos.justificativa,
    'Use no máximo 1000 caracteres.',
  )
})
test('envia o mesmo nível, impede segundo envio e cancelamento, preserva dados na falha', () => {
  const e = enviando()
  assert.equal(e.fase, 'salvando')
  assert.equal(salvar(e), e)
  assert.equal(reducer(e, { tipo: 'cancelar' }), e)
  const falha = reducer(e, { tipo: 'erro', mensagem: 'Falha do servidor.' })
  assert.equal(falha.mensagem, 'Não foi possível salvar a prioridade. Tente novamente.')
  assert.equal(falha.nivel, e.nivel)
  assert.equal(falha.fase, 'erro')
  assert.equal(falha.justificativa, ' Nota. ')
})
test('recarga mantém campos, próximo envio usa versão nova', () => {
  const e = reducer(enviando(), {
    tipo: 'desatualizada',
    prioridade: { vigente: { nivel: 'alta' }, versao: 7 },
  })
  assert.equal(
    e.mensagem,
    'A prioridade mudou em outra aba. Confira a prioridade atual antes de salvar de novo.',
  )
  assert.equal(e.fase, 'desatualizada')
  assert.equal(e.nivel, 'media')
  assert.equal(e.justificativa, ' Nota. ')
  assert.equal(salvar(e).versao, 7)
})
test('conclusão ou agrupamento fecha a janela com aviso de relato não revisável', () => {
  assert.deepEqual(reducer(enviando(), { tipo: 'nao_revisavel' }), {
    fase: 'concluida',
    mensagem: 'Este relato não pode mais ter a prioridade revisada.',
  })
})

test('distingue confirmação, reenvio e decisão mantida', () => {
  for (const [alterado, nivel, justificativa, esperado] of [
    [true, 'media', 'Nova', 'Prioridade salva.'],
    [false, ' media ', 'Nota.', 'Prioridade salva.'],
    [false, 'media', 'Anterior', 'A prioridade continua Média. A justificativa anterior foi mantida.'],
    [false, 'alta', 'Nota.', 'A prioridade continua Média. A justificativa anterior foi mantida.'],
  ]) {
    const e = reducer(enviando(), {
      tipo: 'resultado',
      dados: { alterado, prioridade: { decisao: { nivel, nome: 'Média', justificativa } } },
    })
    assert.equal(e.fase, 'concluida')
    assert.equal(e.mensagem, esperado)
  }
})
