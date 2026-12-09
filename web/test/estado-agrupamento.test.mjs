import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import {
  ACAO,
  CONFIRMAR,
  REJEITAR,
  TEXTOS,
  estadoInicial,
  lembrarAberto,
  estaAberto,
  localDoIncidente,
  reducer,
  textoDaContagem,
} from '../src/agrupamento/estado.js'

const SUGESTAO = { id: 7, titulo: 'Alagamento', motivo: 'Água.', base: 'abc', relatos: [] }
const ok = (dados) => ({ ok: true, status: 200, dados })
const falha = (status) => ({ ok: false, status, dados: null })

const carregado = (sugestoes = [SUGESTAO], incidentes = []) =>
  reducer(estadoInicial(), {
    tipo: ACAO.CARREGOU,
    versao: 0,
    sugestoes: ok({ sugestoes }),
    incidentes: ok({ incidentes }),
  })
const decidir = (estado, decisao) => reducer(estado, { tipo: ACAO.DECIDIR, sugestao: SUGESTAO, decisao })
const decidiu = (estado, resposta) => reducer(estado, { tipo: ACAO.DECIDIU, resposta })

describe('carga', () => {
  test('guarda as sugestões e os incidentes', () => {
    const estado = carregado([SUGESTAO], [{ id: 1 }])
    assert.deepEqual(estado.sugestoes, [SUGESTAO])
    assert.deepEqual(estado.incidentes, [{ id: 1 }])
    assert.equal(estado.falhaNaCarga, false)
  })

  test('falha numa das leituras avisa e guarda a que veio', () => {
    const estado = reducer(estadoInicial(), {
      tipo: ACAO.CARREGOU,
      versao: 0,
      sugestoes: ok({ sugestoes: [SUGESTAO] }),
      incidentes: falha(503),
    })
    assert.equal(estado.falhaNaCarga, true)
    assert.deepEqual(estado.sugestoes, [SUGESTAO])
    assert.deepEqual(estado.incidentes, [])
  })

  test('tentar de novo pede outra leitura', () => {
    assert.equal(reducer(carregado(), { tipo: ACAO.TENTAR_DE_NOVO }).versao, 1)
  })

  test('nova tentativa que dá certo avisa, para o foco não se perder com o botão', () => {
    const lidas = (estado, incidentes) =>
      reducer(estado, { tipo: ACAO.CARREGOU, versao: estado.versao, sugestoes: ok({ sugestoes: [] }), incidentes })
    const tentar = (estado) => reducer(estado, { tipo: ACAO.TENTAR_DE_NOVO })
    assert.equal(carregado().aviso, null)
    const outraFalha = lidas(tentar(lidas(estadoInicial(), falha(503))), falha(503))
    assert.equal(outraFalha.aviso, null)
    const certo = lidas(tentar(outraFalha), ok({ incidentes: [] }))
    assert.deepEqual(certo.aviso, { texto: TEXTOS.carregados, erro: false })
  })

  test('resposta de uma leitura antiga é descartada', () => {
    const estado = reducer(carregado(), { tipo: ACAO.TENTAR_DE_NOVO })
    const velha = { tipo: ACAO.CARREGOU, versao: 0, sugestoes: ok({ sugestoes: [] }), incidentes: ok({ incidentes: [] }) }
    assert.equal(reducer(estado, velha), estado)
  })

  test('401 pede o login', () => {
    const estado = reducer(estadoInicial(), { tipo: ACAO.CARREGOU, versao: 0, sugestoes: falha(401), incidentes: falha(401) })
    assert.equal(estado.semSessao, true)
  })
})

describe('análise', () => {
  const analisou = (estado, versao, resposta) => reducer(estado, { tipo: ACAO.ANALISOU, versao, resposta })

  test('troca as sugestões pelas que voltaram', () => {
    assert.deepEqual(analisou(carregado([]), 0, ok({ sugestoes: [SUGESTAO] })).sugestoes, [SUGESTAO])
  })

  test('com falha, a tela fica como estava, sem aviso', () => {
    const estado = carregado()
    assert.equal(analisou(estado, 0, falha(503)), estado)
  })

  test('pedida antes de uma decisão, é descartada', () => {
    const estado = decidiu(decidir(carregado(), CONFIRMAR), ok({ alterado: true }))
    assert.equal(analisou(estado, 0, ok({ sugestoes: [SUGESTAO] })), estado)
  })
})

describe('decisão', () => {
  test('um envio por vez, com a base que a tela mostrou', () => {
    const estado = decidir(carregado(), CONFIRMAR)
    assert.deepEqual(estado.enviando, { id: 7, base: 'abc', decisao: CONFIRMAR })
    assert.equal(decidir(estado, REJEITAR), estado)
  })

  test('confirmada: avisa, tira a sugestão, relê e atualiza a fila', () => {
    const estado = decidiu(decidir(carregado(), CONFIRMAR), ok({ alterado: true }))
    assert.deepEqual(estado.aviso, { texto: TEXTOS.confirmado, erro: false })
    assert.deepEqual(estado.sugestoes, [])
    assert.equal(estado.versao, 1)
    assert.equal(estado.versaoDaFila, 1)
    assert.equal(estado.enviando, null)
  })

  test('rejeitada: avisa e não mexe na fila', () => {
    const estado = decidiu(decidir(carregado(), REJEITAR), ok({ estado: 'rejeitada' }))
    assert.equal(estado.aviso.texto, TEXTOS.rejeitada)
    assert.deepEqual(estado.sugestoes, [])
    assert.equal(estado.versaoDaFila, 0)
  })

  for (const status of [409, 404]) {
    test(`${status}: diz que mudou e relê tudo`, () => {
      const estado = decidiu(decidir(carregado(), CONFIRMAR), falha(status))
      assert.deepEqual(estado.aviso, { texto: TEXTOS.mudou, erro: true })
      assert.equal(estado.versao, 1)
      assert.equal(estado.versaoDaFila, 1)
    })
  }

  for (const status of [0, 503]) {
    test(`falha ${status}: mantém a sugestão para tentar de novo`, () => {
      const estado = decidiu(decidir(carregado(), CONFIRMAR), falha(status))
      assert.deepEqual(estado.sugestoes, [SUGESTAO])
      assert.equal(estado.falhaDaDecisao.id, 7)
      assert.equal(estado.enviando, null)
      assert.equal(estado.versao, 0)
    })
  }

  test('cada falha repetida é um aviso novo', () => {
    const uma = decidiu(decidir(carregado(), CONFIRMAR), falha(503))
    const outra = decidiu(decidir(uma, CONFIRMAR), falha(503))
    assert.notEqual(outra.falhaDaDecisao.vez, uma.falhaDaDecisao.vez)
  })

  test('401 pede o login', () => {
    assert.equal(decidiu(decidir(carregado(), CONFIRMAR), falha(401)).semSessao, true)
  })
})

describe('incidente', () => {
  test('o local só aparece quando é o mesmo em todos os relatos', () => {
    assert.equal(localDoIncidente([{ local: 'Garagem' }, { local: 'Garagem' }], 'Vista'), 'Garagem · Vista')
    assert.equal(localDoIncidente([{ local: 'Garagem' }, { local: 'Rampa' }], 'Vista'), 'Vista')
  })

  test('contagem no singular e no plural', () => {
    assert.equal(textoDaContagem(1), 'Incidente · 1 relato vinculado')
    assert.equal(textoDaContagem(3), 'Incidente · 3 relatos vinculados')
  })

  test('começa recolhido e lembra o que foi aberto', () => {
    assert.equal(estaAberto(91), false)
    lembrarAberto(91, true)
    assert.equal(estaAberto(91), true)
    lembrarAberto(91, false)
    assert.equal(estaAberto(91), false)
  })
})
