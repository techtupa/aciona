import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import {
  LIMITE_DESCRICAO,
  LIMITE_LOCAL,
  LIMITE_PERGUNTA,
  LIMITE_RESPOSTA,
  MAX_PERGUNTAS,
  adaptarPerguntas,
  montarComplementos,
  temRespostaPreenchida,
  validarRelato,
  validarRespostas,
} from '../src/ocorrencias/perguntas.js'

describe('limites do contrato', () => {
  test('expõe os limites alinhados a api/CONTRATOS.md', () => {
    assert.equal(LIMITE_LOCAL, 120)
    assert.equal(LIMITE_DESCRICAO, 2000)
    assert.equal(LIMITE_PERGUNTA, 160)
    assert.equal(LIMITE_RESPOSTA, 500)
    assert.equal(MAX_PERGUNTAS, 2)
  })
})

describe('validarRelato', () => {
  test('valida local e descrição aplicando trim', () => {
    const ok = validarRelato('  Rampa da garagem  ', '  Tem água na rampa  ')
    assert.deepEqual(ok, {
      erros: {},
      localLimpo: 'Rampa da garagem',
      descricaoLimpa: 'Tem água na rampa',
    })
  })

  test('rejeita campos vazios ou só espaços e acima do limite', () => {
    const vazios = validarRelato('   ', '')
    assert.deepEqual(vazios.erros, {
      local: 'Informe o local da ocorrência.',
      descricao: 'Informe a descrição da ocorrência.',
    })

    const longos = validarRelato('a'.repeat(121), 'b'.repeat(2001))
    assert.deepEqual(longos.erros, {
      local: 'Use no máximo 120 caracteres.',
      descricao: 'Use no máximo 2000 caracteres.',
    })
  })
})

describe('adaptarPerguntas', () => {
  test('converte string[] do backend para { id, texto } com trim', () => {
    const adaptadas = adaptarPerguntas([
      '  A água continua correndo agora?  ',
      'Quando o vazamento começou?',
    ])
    assert.deepEqual(adaptadas, [
      { id: 'pergunta-1', texto: 'A água continua correndo agora?' },
      { id: 'pergunta-2', texto: 'Quando o vazamento começou?' },
    ])
  })

  test('descarta não-strings, vazias e maiores que 160 caracteres e limita a 2 itens', () => {
    const longaDemais = 'x'.repeat(161)
    const exata = 'y'.repeat(160)
    const adaptadas = adaptarPerguntas([
      null,
      '   ',
      123,
      longaDemais,
      'Primeira válida?',
      exata,
      'Terceira excedente?',
    ])
    assert.deepEqual(adaptadas, [
      { id: 'pergunta-1', texto: 'Primeira válida?' },
      { id: 'pergunta-2', texto: exata },
    ])
  })

  test('devolve lista vazia para entradas que não são array', () => {
    assert.deepEqual(adaptarPerguntas(null), [])
    assert.deepEqual(adaptarPerguntas(undefined), [])
    assert.deepEqual(adaptarPerguntas('pergunta?'), [])
  })
})

describe('validarRespostas', () => {
  const perguntas = [
    { id: 'pergunta-1', texto: 'A água continua correndo?' },
    { id: 'pergunta-2', texto: 'Em qual andar?' },
  ]

  test('aceita respostas vazias, só espaços e até 500 caracteres após trim', () => {
    assert.deepEqual(validarRespostas(perguntas, {}), {})
    assert.deepEqual(
      validarRespostas(perguntas, {
        'pergunta-1': '   ',
        'pergunta-2': `  ${'a'.repeat(500)}  `,
      }),
      {},
    )
  })

  test('rejeita resposta acima de 500 caracteres após trim indicando o id da pergunta', () => {
    const erros = validarRespostas(perguntas, {
      'pergunta-1': 'Sim, continua.',
      'pergunta-2': 'b'.repeat(501),
    })
    assert.deepEqual(erros, {
      'pergunta-2': 'Use no máximo 500 caracteres.',
    })
  })
})

describe('montarComplementos e temRespostaPreenchida', () => {
  const perguntas = [
    { id: 'pergunta-1', texto: 'A água continua correndo?' },
    { id: 'pergunta-2', texto: 'Quando começou?' },
  ]

  test('monta complementos na ordem, com trim, omitindo perguntas puladas ou só espaços', () => {
    assert.deepEqual(montarComplementos(perguntas, {}), [])
    assert.equal(temRespostaPreenchida(perguntas, { 'pergunta-1': '   ' }), false)

    const apenasSegunda = montarComplementos(perguntas, {
      'pergunta-1': '   ',
      'pergunta-2': '  Há cerca de 1 hora.  ',
    })
    assert.deepEqual(apenasSegunda, [
      { pergunta: 'Quando começou?', resposta: 'Há cerca de 1 hora.' },
    ])
    assert.equal(temRespostaPreenchida(perguntas, { 'pergunta-2': 'Hoje' }), true)

    const ambas = montarComplementos(perguntas, {
      'pergunta-1': ' Sim ',
      'pergunta-2': ' Agora há pouco ',
    })
    assert.deepEqual(ambas, [
      { pergunta: 'A água continua correndo?', resposta: 'Sim' },
      { pergunta: 'Quando começou?', resposta: 'Agora há pouco' },
    ])
  })
})
