import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import {
  ACAO,
  FALHA_AO_CARREGAR,
  acaoDaCarga,
  estadoInicial,
  reducer,
} from '../src/ocorrencias/detalhe-morador.js'

const OCORRENCIA_ABERTA = {
  papel: 'morador',
  numero: 'AC-0125',
  condominio_id: 1,
  condominio: 'Vista',
  local: 'Portão da garagem',
  resumo: 'Portão da garagem travando',
  status: 'em_andamento',
  criado_em: '2026-12-09T12:00:00+00:00',
  ultima_atualizacao: '2026-12-09T17:10:00+00:00',
  conclusao: null,
}

const OCORRENCIA_RESOLVIDA = {
  ...OCORRENCIA_ABERTA,
  numero: 'AC-0124',
  resumo: 'Água na rampa',
  status: 'resolvida',
  ultima_atualizacao: '2026-12-09T19:20:00+00:00',
  conclusao: {
    nota: 'A equipe desobstruiu a canaleta da rampa e conferiu o escoamento de água.',
    criado_em: '2026-12-09T19:20:00+00:00',
  },
}

const responder = (estado, resposta) => reducer(estado, acaoDaCarga(estado.cargaId, resposta))
const sucesso = (dados = OCORRENCIA_ABERTA) => ({ ok: true, status: 200, dados })
const erro = (status) => ({ ok: false, status, dados: null })

describe('detalhe da ocorrência do morador', () => {
  test('começa carregando', () => {
    const inicial = { carga: 'carregando', cargaId: 0, ocorrencia: null, tentando: false, falhaId: 0 }
    assert.deepEqual(estadoInicial(), inicial)
  })

  test('200 com papel morador e ultima_atualizacao fica pronta', () => {
    const estado = responder(estadoInicial(), sucesso())
    assert.equal(estado.carga, 'pronta')
    assert.deepEqual(estado.ocorrencia, OCORRENCIA_ABERTA)
  })

  test('200 com conclusao válida mantém nota e criado_em', () => {
    const estado = responder(estadoInicial(), sucesso(OCORRENCIA_RESOLVIDA))
    assert.equal(estado.carga, 'pronta')
    assert.deepEqual(estado.ocorrencia.conclusao, OCORRENCIA_RESOLVIDA.conclusao)
  })

  test('200 com papel sindico redireciona para o detalhe do síndico', () => {
    const estado = responder(estadoInicial(), sucesso({ papel: 'sindico', numero: 'AC-0125' }))
    assert.equal(estado.carga, 'redirecionar_sindico')
    assert.equal(estado.ocorrencia, null)
  })

  for (const [nome, dados] of [
    ['sem corpo', null],
    ['com papel desconhecido', { ...OCORRENCIA_ABERTA, papel: 'prestador' }],
    ['sem papel', { ...OCORRENCIA_ABERTA, papel: undefined }],
    ['sem ultima_atualizacao', { ...OCORRENCIA_ABERTA, ultima_atualizacao: undefined }],
    ['com ultima_atualizacao não textual', { ...OCORRENCIA_ABERTA, ultima_atualizacao: 123 }],
    ['sem numero', { ...OCORRENCIA_ABERTA, numero: undefined }],
    ['sem resumo', { ...OCORRENCIA_ABERTA, resumo: undefined }],
    ['sem condominio_id inteiro', { ...OCORRENCIA_ABERTA, condominio_id: '1' }],
    ['com conclusao sem nota', { ...OCORRENCIA_RESOLVIDA, conclusao: { criado_em: '2026-12-09T19:20:00Z' } }],
    ['com conclusao sem criado_em', { ...OCORRENCIA_RESOLVIDA, conclusao: { nota: 'Feito' } }],
  ]) {
    test(`200 fora do contrato (${nome}) é falha`, () => {
      const estado = responder(estadoInicial(), sucesso(dados))
      assert.equal(estado.carga, 'falha')
      assert.equal(estado.ocorrencia, null)
    })
  }

  for (const [status, carga] of [
    [401, 'sem_sessao'],
    [403, 'nao_encontrada'],
    [404, 'nao_encontrada'],
    [503, 'falha'],
    [0, 'falha'],
  ]) {
    test(`status ${status} leva a ${carga}`, () => {
      const estado = responder(estadoInicial(), erro(status))
      assert.equal(estado.carga, carga)
      assert.equal(estado.ocorrencia, null)
    })
  }

  const tentar = (estado) => reducer(estado, { tipo: ACAO.TENTAR_DE_NOVO })
  const falhou = () => responder(estadoInicial(), erro(503))

  test('tentar de novo incrementa cargaId sem duplicar enquanto tenta e atualiza falhaId a cada nova falha', () => {
    const primeira = falhou()
    const tentando = tentar(primeira)
    assert.deepEqual(tentando, { carga: 'falha', cargaId: 1, ocorrencia: null, tentando: true, falhaId: 0 })
    assert.equal(tentar(tentando), tentando)

    const segunda = responder(tentando, erro(503))
    assert.equal(segunda.tentando, false)
    assert.equal(segunda.falhaId, 1)

    const recuperada = responder(tentar(segunda), sucesso())
    assert.equal(recuperada.carga, 'pronta')
    assert.equal(recuperada.tentando, false)
  })

  test('resposta de leitura antiga é descartada', () => {
    const novo = tentar(falhou())
    assert.equal(reducer(novo, acaoDaCarga(0, sucesso())), novo)
    assert.equal(reducer(novo, acaoDaCarga(0, erro(401))), novo)
    assert.equal(reducer(novo, acaoDaCarga(0, sucesso({ papel: 'sindico' }))), novo)
  })

  test('mensagem padrão de falha segue o app', () => {
    assert.equal(FALHA_AO_CARREGAR, 'Não foi possível carregar a ocorrência.')
  })
})
