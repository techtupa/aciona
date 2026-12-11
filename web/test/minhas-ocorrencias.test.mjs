import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import {
  FALHA_AO_CARREGAR,
  SEM_ACESSO_CONDOMINIO,
  decidirCondominio,
  extrairPagina,
  lerCondominioIdDaUrl,
  mesclarPaginas,
} from '../src/ocorrencias/minhas.js'

const CONDOMINIOS = [
  { id: '1', name: 'Vista' },
  { id: '2', name: 'Aurora' },
]

const AGORA = new Date('2026-12-10T15:00:00Z')

const RESPOSTA_VALIDA = {
  ok: true,
  status: 200,
  dados: {
    condominio_id: 1,
    papel: 'morador',
    pagina: 1,
    por_pagina: 20,
    total: 2,
    ocorrencias: [
      {
        numero: 'AC-0124',
        local: 'Rampa da garagem',
        resumo: 'Água na rampa',
        status: 'resolvida',
        criado_em: '2026-12-09T12:00:00Z',
        ultima_atualizacao: '2026-12-09T19:20:00Z',
      },
      {
        numero: 'AC-0125',
        local: 'Garagem',
        resumo: 'Portão da garagem travando',
        status: 'em_andamento',
        criado_em: '2026-12-10T12:00:00Z',
        ultima_atualizacao: '2026-12-10T14:10:00Z',
      },
    ],
  },
}

describe('decisão de condomínio em Minhas ocorrências', () => {
  test('sem parâmetro na URL escolhe o primeiro condomínio do morador', () => {
    assert.deepEqual(decidirCondominio(CONDOMINIOS, null), {
      estado: 'ativo',
      condominio: CONDOMINIOS[0],
    })
  })

  test('com parâmetro válido da URL seleciona o condomínio correspondente', () => {
    assert.deepEqual(decidirCondominio(CONDOMINIOS, '2'), {
      estado: 'ativo',
      condominio: CONDOMINIOS[1],
    })
  })

  for (const parametro of ['999', '0', '01', 'abc', '']) {
    test(`com parâmetro "${parametro}" fora dos vínculos ou inválido devolve sem_acesso sem trocar de condomínio`, () => {
      assert.deepEqual(decidirCondominio(CONDOMINIOS, parametro), {
        estado: 'sem_acesso',
        condominio: null,
      })
    })
  }

  test('sem nenhum vínculo de morador indica redirecionamento para a fila', () => {
    assert.deepEqual(decidirCondominio([], null), {
      estado: 'sem_vinculo_morador',
      condominio: null,
    })
    assert.deepEqual(decidirCondominio([], '1'), {
      estado: 'sem_vinculo_morador',
      condominio: null,
    })
  })

  test('lerCondominioIdDaUrl aceita apenas inteiros positivos sem zero à esquerda', () => {
    assert.equal(lerCondominioIdDaUrl('12'), '12')
    assert.equal(lerCondominioIdDaUrl('012'), null)
    assert.equal(lerCondominioIdDaUrl('-1'), null)
    assert.equal(lerCondominioIdDaUrl(null), null)
  })
})

describe('montagem e paginação da lista de Minhas ocorrências', () => {
  test('monta itens da lista com numero, resumo, status e ultima_atualizacao formatada por dataEHora', () => {
    const resultado = extrairPagina(RESPOSTA_VALIDA, AGORA)
    assert.equal(resultado.ok, true)
    assert.equal(resultado.total, 2)
    assert.equal(resultado.porPagina, 20)
    assert.deepEqual(resultado.itens, [
      {
        id: 'AC-0124',
        numero: 'AC-0124',
        resumo: 'Água na rampa',
        status: 'resolvida',
        ultimaAtualizacao: '2026-12-09T19:20:00Z',
        ultimaAtualizacaoTexto: 'Ontem, 16:20',
      },
      {
        id: 'AC-0125',
        numero: 'AC-0125',
        resumo: 'Portão da garagem travando',
        status: 'em_andamento',
        ultimaAtualizacao: '2026-12-10T14:10:00Z',
        ultimaAtualizacaoTexto: 'Hoje, 11:10',
      },
    ])
  })

  for (const [nome, resposta] of [
    ['resposta de erro', { ok: false, status: 503, dados: null }],
    ['papel sindico', { ok: true, status: 200, dados: { ...RESPOSTA_VALIDA.dados, papel: 'sindico' } }],
    ['sem array de ocorrencias', { ok: true, status: 200, dados: { ...RESPOSTA_VALIDA.dados, ocorrencias: null } }],
    ['sem total inteiro', { ok: true, status: 200, dados: { ...RESPOSTA_VALIDA.dados, total: null } }],
    ['sem por_pagina inteiro', { ok: true, status: 200, dados: { ...RESPOSTA_VALIDA.dados, por_pagina: '20' } }],
    [
      'item sem ultima_atualizacao',
      {
        ok: true,
        status: 200,
        dados: { ...RESPOSTA_VALIDA.dados, ocorrencias: [{ numero: 'AC-0001', resumo: 'X', status: 'registrada' }] },
      },
    ],
  ]) {
    test(`rejeita resposta da lista fora do contrato (${nome})`, () => {
      const resultado = extrairPagina(resposta, AGORA)
      assert.equal(resultado.ok, false)
    })
  }

  test('mescla nova página sem repetir protocolos já carregados', () => {
    const anteriores = [{ id: 'AC-0125' }, { id: 'AC-0124' }]
    const novas = [{ id: 'AC-0124' }, { id: 'AC-0123' }]
    assert.deepEqual(mesclarPaginas(anteriores, novas), {
      itens: [{ id: 'AC-0125' }, { id: 'AC-0124' }, { id: 'AC-0123' }],
      adicionadas: [{ id: 'AC-0123' }],
    })
  })

  test('mensagem padrão de falha segue o padrão do app', () => {
    assert.equal(FALHA_AO_CARREGAR, 'Não foi possível carregar suas ocorrências.')
  })

  test('mensagem de condomínio sem acesso segue o texto aprovado', () => {
    assert.equal(
      SEM_ACESSO_CONDOMINIO,
      'Sua conta não tem acesso ao condomínio deste link.',
    )
  })
})
