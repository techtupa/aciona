import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import {
  BOTOES,
  ESTADO_LOGIN,
  MENSAGENS,
  botaoDeEntrar,
  estadoDoAviso,
  estadoDoErroDeLogin,
} from '../src/login/mensagens.js'

describe('erro do login', () => {
  test('user_banned é bloqueio, mesmo com status 400', () => {
    assert.equal(estadoDoErroDeLogin({ status: 400, code: 'user_banned' }), ESTADO_LOGIN.BLOQUEADA)
  })

  test('invalid_credentials é credenciais incorretas', () => {
    assert.equal(estadoDoErroDeLogin({ status: 400, code: 'invalid_credentials' }), ESTADO_LOGIN.CREDENCIAIS)
  })

  test('qualquer outro 400 também é credenciais incorretas', () => {
    assert.equal(estadoDoErroDeLogin({ status: 400, code: 'email_not_confirmed' }), ESTADO_LOGIN.CREDENCIAIS)
    assert.equal(estadoDoErroDeLogin({ status: 400 }), ESTADO_LOGIN.CREDENCIAIS)
  })

  test('o que não é 400 é falha temporária', () => {
    assert.equal(estadoDoErroDeLogin({ status: 500, code: 'unexpected_failure' }), ESTADO_LOGIN.FALHA)
    assert.equal(estadoDoErroDeLogin({ status: 0 }), ESTADO_LOGIN.FALHA)
    assert.equal(estadoDoErroDeLogin({ status: 429, code: 'over_request_rate_limit' }), ESTADO_LOGIN.FALHA)
    assert.equal(estadoDoErroDeLogin({}), ESTADO_LOGIN.FALHA)
  })

  test('um código de bloqueio fora do 400 ainda é bloqueio', () => {
    assert.equal(estadoDoErroDeLogin({ status: 403, code: 'user_banned' }), ESTADO_LOGIN.BLOQUEADA)
  })
})

describe('aviso vindo de outra tela', () => {
  test('sem_acesso abre o estado de acesso indisponível', () => {
    assert.equal(estadoDoAviso('sem_acesso'), ESTADO_LOGIN.SEM_ACESSO)
  })

  test('aviso desconhecido ou ausente não mostra nada', () => {
    assert.equal(estadoDoAviso('outro'), null)
    assert.equal(estadoDoAviso(undefined), null)
    assert.equal(estadoDoAviso(null), null)
  })
})

describe('textos do protótipo', () => {
  test('prestador vinculado', () => {
    assert.deepEqual(MENSAGENS[ESTADO_LOGIN.PRESTADOR], {
      variante: 'success',
      titulo: 'Vínculo de prestador confirmado',
      texto: 'Você já está vinculado como prestador. A área de atendimentos ficará disponível quando for liberada.',
    })
  })

  test('conta bloqueada', () => {
    assert.deepEqual(MENSAGENS[ESTADO_LOGIN.BLOQUEADA], {
      variante: 'error',
      titulo: 'Sua conta está bloqueada',
      texto: 'Fale com o síndico para verificar seu acesso.',
    })
  })

  test('acesso indisponível', () => {
    assert.deepEqual(MENSAGENS[ESTADO_LOGIN.SEM_ACESSO], {
      variante: 'error',
      titulo: 'Seu acesso ao Aciona não está disponível',
      texto: 'Fale com o síndico.',
    })
  })

  test('credenciais incorretas', () => {
    assert.deepEqual(MENSAGENS[ESTADO_LOGIN.CREDENCIAIS], {
      variante: 'error',
      titulo: 'E-mail ou senha incorretos',
      texto: 'Confira os dados e tente novamente.',
    })
  })

  test('falha temporária', () => {
    assert.deepEqual(MENSAGENS[ESTADO_LOGIN.FALHA], {
      variante: 'error',
      titulo: 'Não foi possível carregar o acesso',
      texto: 'Tente entrar novamente em instantes.',
    })
  })

  test('botões do protótipo', () => {
    assert.deepEqual(BOTOES, {
      entrar: 'Entrar',
      entrando: 'Entrando…',
      tentarNovamente: 'Tentar novamente',
      outraConta: 'Usar outra conta',
    })
  })
})

describe('botão de entrar', () => {
  test('parado, convida a entrar e está disponível', () => {
    assert.deepEqual(botaoDeEntrar(null, false), { texto: BOTOES.entrar, indisponivel: false })
  })

  test('durante a entrada fica indisponível', () => {
    assert.deepEqual(botaoDeEntrar(null, true), { texto: BOTOES.entrando, indisponivel: true })
  })

  test('depois da falha convida a tentar novamente', () => {
    assert.deepEqual(botaoDeEntrar(ESTADO_LOGIN.FALHA, false), { texto: BOTOES.tentarNovamente, indisponivel: false })
  })
})
