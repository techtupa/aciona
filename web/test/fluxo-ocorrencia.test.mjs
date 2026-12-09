import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import {
  ACAO,
  ETAPA,
  derivar,
  estadoInicial,
  reducer,
} from '../src/ocorrencias/fluxo.js'

const UUID_1 = '11111111-1111-4111-8111-111111111111'
const UUID_2 = '22222222-2222-4222-8222-222222222222'

function aplicar(estado, ...acoes) {
  return acoes.reduce(reducer, estado)
}

function comRelatoVago() {
  return aplicar(
    estadoInicial(),
    { tipo: ACAO.ATUALIZAR_LOCAL, valor: '  Rampa da garagem  ' },
    { tipo: ACAO.ATUALIZAR_DESCRICAO, valor: '  Tem água na rampa da garagem  ' },
  )
}

function emAvaliacao(idSolicitacao = UUID_1) {
  return reducer(comRelatoVago(), { tipo: ACAO.SUBMETER, idSolicitacao })
}

function comPerguntas(perguntas = ['A água continua correndo?', 'De onde parece vir?']) {
  const avaliando = emAvaliacao()
  return reducer(avaliando, {
    tipo: ACAO.AVALIACAO_RESULTADO,
    avaliacaoId: avaliando.avaliacaoAtivaId,
    resposta: { ok: true, status: 200, dados: { status: 'com_perguntas', perguntas } },
  })
}

describe('etapa 1: avaliação antes do envio', () => {
  test('submit inválido permanece em edicao e não gera id_solicitacao nem avaliacao', () => {
    const e = reducer(estadoInicial(), { tipo: ACAO.SUBMETER, idSolicitacao: UUID_1 })
    assert.equal(e.etapa, ETAPA.EDICAO)
    assert.equal(e.idSolicitacao, null)
    assert.equal(e.pedidoAvaliacao, null)
    assert.deepEqual(e.errosCampos, {
      local: 'Informe o local da ocorrência.',
      descricao: 'Informe a descrição da ocorrência.',
    })
  })

  test('submit válido entra em avaliando, gera id_solicitacao e guarda relato normalizado', () => {
    const e = emAvaliacao()
    assert.equal(e.etapa, ETAPA.AVALIANDO)
    assert.equal(e.idSolicitacao, UUID_1)
    assert.deepEqual(e.relatoAvaliado, {
      local: 'Rampa da garagem',
      descricao: 'Tem água na rampa da garagem',
    })
    assert.deepEqual(e.pedidoAvaliacao, {
      id: e.avaliacaoAtivaId,
      local: 'Rampa da garagem',
      descricao: 'Tem água na rampa da garagem',
    })
    const d = derivar(e)
    assert.equal(d.avaliando, true)
    assert.equal(d.mostrarBotaoComoEsta, true)
    assert.equal(d.textoBotaoPrincipal, 'Verificando relato…')
    assert.equal(d.botaoPrincipalDesabilitado, true)
  })

  test('com_perguntas adapta para { id, texto }, vai para perguntas e não grava ainda', () => {
    const e = comPerguntas()
    assert.equal(e.etapa, ETAPA.PERGUNTAS)
    assert.equal(e.pedidoEnvio, null)
    assert.equal(e.idSolicitacao, UUID_1)
    assert.deepEqual(e.perguntas, [
      { id: 'pergunta-1', texto: 'A água continua correndo?' },
      { id: 'pergunta-2', texto: 'De onde parece vir?' },
    ])
    const d = derivar(e)
    assert.equal(d.mostrandoPerguntas, true)
    assert.equal(d.textoBotaoPrincipal, 'Enviar como está')
    assert.equal(d.mostrarBotaoComoEsta, false)
  })

  test('digitar resposta muda botão principal para "Enviar com respostas" e habilita "Enviar como está"', () => {
    const e = reducer(comPerguntas(), {
      tipo: ACAO.ATUALIZAR_RESPOSTA,
      idPergunta: 'pergunta-1',
      valor: 'Sim, perto do ralo.',
    })
    const d = derivar(e)
    assert.equal(d.temRespostaPreenchida, true)
    assert.equal(d.textoBotaoPrincipal, 'Enviar com respostas')
    assert.equal(d.mostrarBotaoComoEsta, true)
  })

  test('sem_perguntas, indisponivel, status 0 e 5xx vão direto para enviando sem complementos e com mesmo id_solicitacao', () => {
    for (const resposta of [
      { ok: true, status: 200, dados: { status: 'sem_perguntas', perguntas: [] } },
      { ok: true, status: 200, dados: { status: 'com_perguntas', perguntas: ['   '] } },
      { ok: true, status: 200, dados: { status: 'indisponivel', perguntas: [] } },
      { ok: false, status: 0, dados: null },
      { ok: false, status: 503, dados: { error: 'falha_consulta', recuperavel: true } },
    ]) {
      const avaliando = emAvaliacao()
      const e = reducer(avaliando, {
        tipo: ACAO.AVALIACAO_RESULTADO,
        avaliacaoId: avaliando.avaliacaoAtivaId,
        resposta,
      })
      assert.equal(e.etapa, ETAPA.ENVIANDO)
      assert.equal(e.idSolicitacao, UUID_1)
      assert.deepEqual(e.perguntas, [])
      assert.deepEqual(e.pedidoEnvio, {
        id: e.envioAtivoId,
        local: 'Rampa da garagem',
        descricao: 'Tem água na rampa da garagem',
        idSolicitacao: UUID_1,
        complementos: [],
      })
    }
  })

  test('401, 403 e 400 na avaliação voltam para edicao, mantêm relato e id_solicitacao e não gravam', () => {
    const av1 = emAvaliacao()
    const r401 = reducer(av1, {
      tipo: ACAO.AVALIACAO_RESULTADO,
      avaliacaoId: av1.avaliacaoAtivaId,
      resposta: { ok: false, status: 401, dados: { error: 'sessao_invalida', mensagem: 'Sua sessão expirou.' } },
    })
    assert.equal(r401.etapa, ETAPA.EDICAO)
    assert.equal(r401.erroGeral.sessaoExpirada, true)
    assert.equal(r401.idSolicitacao, UUID_1)
    assert.equal(r401.avaliacaoConcluida, false)

    const av2 = emAvaliacao()
    const r403 = reducer(av2, {
      tipo: ACAO.AVALIACAO_RESULTADO,
      avaliacaoId: av2.avaliacaoAtivaId,
      resposta: { ok: false, status: 403, dados: { error: 'sem_acesso', mensagem: 'Sem acesso.' } },
    })
    assert.equal(r403.etapa, ETAPA.EDICAO)
    assert.equal(r403.erroGeral.mensagem, 'Sem acesso.')
    assert.equal(r403.erroGeral.sessaoExpirada, false)

    const av3 = emAvaliacao()
    const r400 = reducer(av3, {
      tipo: ACAO.AVALIACAO_RESULTADO,
      avaliacaoId: av3.avaliacaoAtivaId,
      resposta: {
        ok: false,
        status: 400,
        dados: { error: 'dados_invalidos', campos: { local: 'Local inválido' } },
      },
    })
    assert.equal(r400.etapa, ETAPA.EDICAO)
    assert.deepEqual(r400.errosCampos, { local: 'Local inválido' })
  })

  test('resposta tardia de avaliação antiga é ignorada', () => {
    const avaliando = emAvaliacao()
    const ignorada = reducer(avaliando, {
      tipo: ACAO.AVALIACAO_RESULTADO,
      avaliacaoId: avaliando.avaliacaoAtivaId + 99,
      resposta: { ok: true, status: 200, dados: { status: 'com_perguntas', perguntas: ['Velha?'] } },
    })
    assert.equal(ignorada, avaliando)
  })
})

describe('botão com aria-disabled continua clicável: o fluxo ignora o segundo clique', () => {
  test('em enviando, enviar e "Enviar como está" devolvem o mesmo estado, sem novo pedido', () => {
    const enviando = reducer(emAvaliacao(), { tipo: ACAO.ENVIAR_COMO_ESTA })
    assert.equal(enviando.etapa, ETAPA.ENVIANDO)

    assert.equal(reducer(enviando, { tipo: ACAO.SUBMETER, idSolicitacao: UUID_2 }), enviando)
    assert.equal(reducer(enviando, { tipo: ACAO.ENVIAR_COMO_ESTA, idSolicitacao: UUID_2 }), enviando)
  })

  test('em avaliando, um segundo enviar devolve o mesmo estado', () => {
    const avaliando = emAvaliacao()
    assert.equal(reducer(avaliando, { tipo: ACAO.SUBMETER, idSolicitacao: UUID_2 }), avaliando)
  })
})

describe('"Enviar como está" e descartar ao editar texto', () => {
  test('"Enviar como está" durante avaliando pula perguntas, descarta resposta tardia e usa mesmo id_solicitacao', () => {
    const avaliando = emAvaliacao()
    const enviando = reducer(avaliando, { tipo: ACAO.ENVIAR_COMO_ESTA })
    assert.equal(enviando.etapa, ETAPA.ENVIANDO)
    assert.equal(enviando.idSolicitacao, UUID_1)
    assert.deepEqual(enviando.pedidoEnvio.complementos, [])

    const aposTardia = reducer(enviando, {
      tipo: ACAO.AVALIACAO_RESULTADO,
      avaliacaoId: avaliando.avaliacaoAtivaId,
      resposta: { ok: true, status: 200, dados: { status: 'com_perguntas', perguntas: ['Tardia?'] } },
    })
    assert.equal(aposTardia, enviando)
  })

  test('"Enviar como está" na etapa perguntas envia sem complementos mesmo com resposta rascunhada e mantém id_solicitacao', () => {
    const comRascunho = reducer(comPerguntas(), {
      tipo: ACAO.ATUALIZAR_RESPOSTA,
      idPergunta: 'pergunta-1',
      valor: 'Rascunho não confirmado',
    })
    const enviando = reducer(comRascunho, { tipo: ACAO.ENVIAR_COMO_ESTA })
    assert.equal(enviando.etapa, ETAPA.ENVIANDO)
    assert.equal(enviando.idSolicitacao, UUID_1)
    assert.deepEqual(enviando.pedidoEnvio.complementos, [])
  })

  test('mudar local ou descricao na etapa perguntas descarta perguntas e respostas e mantém id_solicitacao', () => {
    const comRascunho = reducer(comPerguntas(), {
      tipo: ACAO.ATUALIZAR_RESPOSTA,
      idPergunta: 'pergunta-1',
      valor: 'Sim',
    })
    const editado = reducer(comRascunho, {
      tipo: ACAO.ATUALIZAR_DESCRICAO,
      valor: 'Texto modificado pelo morador',
    })
    assert.equal(editado.etapa, ETAPA.EDICAO)
    assert.deepEqual(editado.perguntas, [])
    assert.deepEqual(editado.respostas, {})
    assert.equal(editado.relatoAvaliado, null)
    assert.equal(editado.avaliacaoConcluida, false)
    assert.equal(editado.idSolicitacao, UUID_1)

    const novaAvaliacao = reducer(editado, { tipo: ACAO.SUBMETER, idSolicitacao: UUID_2 })
    assert.equal(novaAvaliacao.etapa, ETAPA.AVALIANDO)
    assert.equal(novaAvaliacao.idSolicitacao, UUID_1)
  })

  test('mudar apenas espaços das pontas não descarta perguntas; mudar o texto durante avaliando descarta resposta tardia', () => {
    const comP = comPerguntas()
    const apenasEspacos = reducer(comP, {
      tipo: ACAO.ATUALIZAR_LOCAL,
      valor: '  Rampa da garagem   ',
    })
    assert.equal(apenasEspacos.etapa, ETAPA.PERGUNTAS)
    assert.equal(apenasEspacos.perguntas.length, 2)

    const av = emAvaliacao()
    const editado = reducer(av, { tipo: ACAO.ATUALIZAR_LOCAL, valor: 'Portão social' })
    assert.equal(editado.etapa, ETAPA.EDICAO)
    assert.equal(editado.idSolicitacao, UUID_1)

    const aposTardia = reducer(editado, {
      tipo: ACAO.AVALIACAO_RESULTADO,
      avaliacaoId: av.avaliacaoAtivaId,
      resposta: { ok: true, status: 200, dados: { status: 'com_perguntas', perguntas: ['Tardia?'] } },
    })
    assert.equal(aposTardia, editado)
  })
})

describe('etapa 2: envio, validação de respostas, deduplicação e retentativa', () => {
  test('resposta acima de 500 caracteres impede envio na etapa perguntas', () => {
    const comErro = aplicar(
      comPerguntas(),
      { tipo: ACAO.ATUALIZAR_RESPOSTA, idPergunta: 'pergunta-1', valor: 'x'.repeat(501) },
      { tipo: ACAO.SUBMETER, idSolicitacao: UUID_2 },
    )
    assert.equal(comErro.etapa, ETAPA.PERGUNTAS)
    assert.equal(comErro.pedidoEnvio, null)
    assert.deepEqual(comErro.errosCampos.respostas, {
      'pergunta-1': 'Use no máximo 500 caracteres.',
    })
  })

  test('envio com 1 resposta preenchida e 1 pulada manda só a respondida com trim', () => {
    const enviando = aplicar(
      comPerguntas(),
      { tipo: ACAO.ATUALIZAR_RESPOSTA, idPergunta: 'pergunta-1', valor: '  Sim, escorrendo.  ' },
      { tipo: ACAO.ATUALIZAR_RESPOSTA, idPergunta: 'pergunta-2', valor: '   ' },
      { tipo: ACAO.SUBMETER, idSolicitacao: UUID_2 },
    )
    assert.equal(enviando.etapa, ETAPA.ENVIANDO)
    assert.equal(enviando.idSolicitacao, UUID_1)
    assert.deepEqual(enviando.pedidoEnvio.complementos, [
      { pergunta: 'A água continua correndo?', resposta: 'Sim, escorrendo.' },
    ])
  })

  test('falha recuperável (503/0) preserva perguntas, respostas e id_solicitacao; retentativa pula IA e reenvia igual', () => {
    const enviando1 = aplicar(
      comPerguntas(),
      { tipo: ACAO.ATUALIZAR_RESPOSTA, idPergunta: 'pergunta-1', valor: 'Sim, agora.' },
      { tipo: ACAO.SUBMETER, idSolicitacao: UUID_2 },
    )
    const falhou = reducer(enviando1, {
      tipo: ACAO.ENVIO_RESULTADO,
      envioId: enviando1.envioAtivoId,
      resposta: { ok: false, status: 503, dados: { error: 'falha_gravacao', mensagem: 'Tente de novo.', recuperavel: true } },
    })
    assert.equal(falhou.etapa, ETAPA.PERGUNTAS)
    assert.equal(falhou.idSolicitacao, UUID_1)
    assert.equal(falhou.erroGeral.recuperavel, true)
    assert.equal(falhou.perguntas.length, 2)
    assert.equal(falhou.respostas['pergunta-1'], 'Sim, agora.')
    assert.equal(derivar(falhou).textoBotaoPrincipal, 'Tentar novamente')

    const retentativa = reducer(falhou, { tipo: ACAO.SUBMETER, idSolicitacao: UUID_2 })
    assert.equal(retentativa.etapa, ETAPA.ENVIANDO)
    assert.equal(retentativa.pedidoAvaliacao, null)
    assert.equal(retentativa.idSolicitacao, UUID_1)
    assert.deepEqual(retentativa.pedidoEnvio.complementos, [
      { pergunta: 'A água continua correndo?', resposta: 'Sim, agora.' },
    ])

    const confirmado = reducer(retentativa, {
      tipo: ACAO.ENVIO_RESULTADO,
      envioId: retentativa.envioAtivoId,
      resposta: { ok: true, status: 200, dados: { numero: 'AC-0420', ja_existia: true } },
    })
    assert.equal(confirmado.etapa, ETAPA.CONFIRMADA)
    assert.equal(confirmado.numeroConfirmado, 'AC-0420')
    assert.equal(confirmado.idSolicitacao, null)
  })

  test('falha recuperável após envio direto (sem_perguntas) também pula reavaliação ao tentar novamente', () => {
    const av = emAvaliacao()
    const env1 = reducer(av, {
      tipo: ACAO.AVALIACAO_RESULTADO,
      avaliacaoId: av.avaliacaoAtivaId,
      resposta: { ok: true, status: 200, dados: { status: 'sem_perguntas', perguntas: [] } },
    })
    const falhou = reducer(env1, {
      tipo: ACAO.ENVIO_RESULTADO,
      envioId: env1.envioAtivoId,
      resposta: { ok: false, status: 0, dados: null },
    })
    assert.equal(falhou.etapa, ETAPA.EDICAO)
    assert.equal(falhou.idSolicitacao, UUID_1)
    assert.equal(falhou.erroGeral.recuperavel, true)
    assert.equal(derivar(falhou).textoBotaoPrincipal, 'Tentar novamente')

    const retentativa = reducer(falhou, { tipo: ACAO.SUBMETER, idSolicitacao: UUID_2 })
    assert.equal(retentativa.etapa, ETAPA.ENVIANDO)
    assert.equal(retentativa.idSolicitacao, UUID_1)
    assert.deepEqual(retentativa.pedidoEnvio.complementos, [])
  })

  test('falha recuperável após "Enviar como está" com rascunho reenvia sem complementos ao clicar Tentar novamente', () => {
    const env1 = aplicar(
      comPerguntas(),
      { tipo: ACAO.ATUALIZAR_RESPOSTA, idPergunta: 'pergunta-1', valor: 'Rascunho' },
      { tipo: ACAO.ENVIAR_COMO_ESTA },
    )
    const falhou = reducer(env1, {
      tipo: ACAO.ENVIO_RESULTADO,
      envioId: env1.envioAtivoId,
      resposta: { ok: false, status: 503, dados: null },
    })
    assert.equal(falhou.etapa, ETAPA.PERGUNTAS)
    const retentativa = reducer(falhou, { tipo: ACAO.SUBMETER, idSolicitacao: UUID_2 })
    assert.equal(retentativa.etapa, ETAPA.ENVIANDO)
    assert.deepEqual(retentativa.pedidoEnvio.complementos, [])
  })

  test('400 com campos.complementos, 409 zera id_solicitacao e reentrância é bloqueada', () => {
    const env1 = aplicar(
      comPerguntas(),
      { tipo: ACAO.ATUALIZAR_RESPOSTA, idPergunta: 'pergunta-1', valor: 'Sim' },
      { tipo: ACAO.SUBMETER, idSolicitacao: UUID_2 },
    )
    assert.equal(reducer(env1, { tipo: ACAO.SUBMETER, idSolicitacao: UUID_2 }), env1)
    assert.equal(reducer(env1, { tipo: ACAO.ENVIAR_COMO_ESTA }), env1)

    const r400 = reducer(env1, {
      tipo: ACAO.ENVIO_RESULTADO,
      envioId: env1.envioAtivoId,
      resposta: {
        ok: false,
        status: 400,
        dados: { error: 'dados_invalidos', campos: { complementos: 'Envie no máximo 2 complementos.' } },
      },
    })
    assert.equal(r400.etapa, ETAPA.PERGUNTAS)
    assert.equal(r400.errosCampos.complementosGeral, 'Envie no máximo 2 complementos.')
    assert.equal(r400.idSolicitacao, UUID_1)

    const env2 = reducer(r400, { tipo: ACAO.SUBMETER, idSolicitacao: UUID_2 })
    const r409 = reducer(env2, {
      tipo: ACAO.ENVIO_RESULTADO,
      envioId: env2.envioAtivoId,
      resposta: { ok: false, status: 409, dados: { error: 'conflito', mensagem: 'Gere um novo envio.' } },
    })
    assert.equal(r409.idSolicitacao, null)
    assert.equal(r409.erroGeral.recuperavel, true)
  })

  test('INICIAR_NOVO e TROCAR_CONDOMINIO reiniciam estado e zeram id_solicitacao', () => {
    const comP = comPerguntas()
    const novo = reducer(comP, { tipo: ACAO.INICIAR_NOVO })
    assert.equal(novo.etapa, ETAPA.EDICAO)
    assert.equal(novo.idSolicitacao, null)
    assert.equal(novo.local, '')
    assert.deepEqual(novo.perguntas, [])

    const trocado = reducer(emAvaliacao(), { tipo: ACAO.TROCAR_CONDOMINIO })
    assert.equal(trocado.etapa, ETAPA.EDICAO)
    assert.equal(trocado.idSolicitacao, null)
    assert.equal(trocado.avaliacaoAtivaId, null)
  })
})
