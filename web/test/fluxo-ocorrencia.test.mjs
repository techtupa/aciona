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
    idSolicitacao: UUID_1,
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

  test('submit válido entra em avaliando sem gerar id_solicitacao e sem ação secundária de envio', () => {
    const e = emAvaliacao()
    assert.equal(e.etapa, ETAPA.AVALIANDO)
    assert.equal(e.idSolicitacao, null)
    assert.equal(ACAO.ENVIAR_COMO_ESTA, undefined)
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
    assert.equal('mostrarBotaoComoEsta' in d, false)
    assert.equal(d.textoBotaoPrincipal, 'Verificando relato…')
    assert.equal(d.botaoPrincipalDesabilitado, true)
  })

  test('com_perguntas adapta para { id, texto }, vai para perguntas sem id_solicitacao e mostra botão único "Enviar ocorrência"', () => {
    const e = comPerguntas()
    assert.equal(e.etapa, ETAPA.PERGUNTAS)
    assert.equal(e.pedidoEnvio, null)
    assert.equal(e.idSolicitacao, null)
    assert.deepEqual(e.perguntas, [
      { id: 'pergunta-1', texto: 'A água continua correndo?' },
      { id: 'pergunta-2', texto: 'De onde parece vir?' },
    ])
    const d = derivar(e)
    assert.equal(d.mostrandoPerguntas, true)
    assert.equal(d.textoBotaoPrincipal, 'Enviar ocorrência')
    assert.equal(d.botaoPrincipalDesabilitado, false)
  })

  test('digitar resposta mantém o botão único "Enviar ocorrência"', () => {
    const e = reducer(comPerguntas(), {
      tipo: ACAO.ATUALIZAR_RESPOSTA,
      idPergunta: 'pergunta-1',
      valor: 'Sim, perto do ralo.',
    })
    const d = derivar(e)
    assert.equal(d.temRespostaPreenchida, true)
    assert.equal(d.textoBotaoPrincipal, 'Enviar ocorrência')
  })

  test('sem_perguntas, indisponivel, status 0 e 5xx vão direto para enviando gerando id_solicitacao apenas no envio', () => {
    for (const resposta of [
      { ok: true, status: 200, dados: { status: 'sem_perguntas', perguntas: [] } },
      { ok: true, status: 200, dados: { status: 'com_perguntas', perguntas: ['   '] } },
      { ok: true, status: 200, dados: { status: 'indisponivel', perguntas: [] } },
      { ok: false, status: 0, dados: null },
      { ok: false, status: 503, dados: { error: 'falha_consulta', recuperavel: true } },
    ]) {
      const avaliando = emAvaliacao()
      assert.equal(avaliando.idSolicitacao, null)
      const e = reducer(avaliando, {
        tipo: ACAO.AVALIACAO_RESULTADO,
        avaliacaoId: avaliando.avaliacaoAtivaId,
        idSolicitacao: UUID_1,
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

  test('401, 403 e 400 na avaliação voltam para edicao, mantêm relato sem gerar id_solicitacao e não gravam', () => {
    const av1 = emAvaliacao()
    const r401 = reducer(av1, {
      tipo: ACAO.AVALIACAO_RESULTADO,
      avaliacaoId: av1.avaliacaoAtivaId,
      idSolicitacao: UUID_1,
      resposta: { ok: false, status: 401, dados: { error: 'sessao_invalida', mensagem: 'Sua sessão expirou.' } },
    })
    assert.equal(r401.etapa, ETAPA.EDICAO)
    assert.equal(r401.erroGeral.sessaoExpirada, true)
    assert.equal(r401.idSolicitacao, null)
    assert.equal(r401.avaliacaoConcluida, false)

    const av2 = emAvaliacao()
    const r403 = reducer(av2, {
      tipo: ACAO.AVALIACAO_RESULTADO,
      avaliacaoId: av2.avaliacaoAtivaId,
      idSolicitacao: UUID_1,
      resposta: { ok: false, status: 403, dados: { error: 'sem_acesso', mensagem: 'Sem acesso.' } },
    })
    assert.equal(r403.etapa, ETAPA.EDICAO)
    assert.equal(r403.erroGeral.mensagem, 'Sem acesso.')
    assert.equal(r403.erroGeral.sessaoExpirada, false)
    assert.equal(r403.idSolicitacao, null)

    const av3 = emAvaliacao()
    const r400 = reducer(av3, {
      tipo: ACAO.AVALIACAO_RESULTADO,
      avaliacaoId: av3.avaliacaoAtivaId,
      idSolicitacao: UUID_1,
      resposta: {
        ok: false,
        status: 400,
        dados: { error: 'dados_invalidos', campos: { local: 'Local inválido' } },
      },
    })
    assert.equal(r400.etapa, ETAPA.EDICAO)
    assert.deepEqual(r400.errosCampos, { local: 'Local inválido' })
    assert.equal(r400.idSolicitacao, null)
  })

  test('resposta tardia de avaliação antiga é ignorada', () => {
    const avaliando = emAvaliacao()
    const ignorada = reducer(avaliando, {
      tipo: ACAO.AVALIACAO_RESULTADO,
      avaliacaoId: avaliando.avaliacaoAtivaId + 99,
      idSolicitacao: UUID_1,
      resposta: { ok: true, status: 200, dados: { status: 'com_perguntas', perguntas: ['Velha?'] } },
    })
    assert.equal(ignorada, avaliando)
  })
})

describe('botão com aria-disabled continua clicável: o fluxo ignora o segundo clique', () => {
  test('em enviando, um segundo enviar devolve o mesmo estado, sem novo pedido', () => {
    const enviando = reducer(comPerguntas(), { tipo: ACAO.SUBMETER, idSolicitacao: UUID_1 })
    assert.equal(enviando.etapa, ETAPA.ENVIANDO)

    assert.equal(reducer(enviando, { tipo: ACAO.SUBMETER, idSolicitacao: UUID_2 }), enviando)
  })

  test('em avaliando, um segundo enviar devolve o mesmo estado', () => {
    const avaliando = emAvaliacao()
    assert.equal(reducer(avaliando, { tipo: ACAO.SUBMETER, idSolicitacao: UUID_2 }), avaliando)
  })
})

describe('edição do relato na etapa de perguntas e envio único', () => {
  test('editar local ou descricao após perguntas aparecerem preserva perguntas e respostas e envia texto atual sem nova avaliação', () => {
    const comRascunho = reducer(comPerguntas(), {
      tipo: ACAO.ATUALIZAR_RESPOSTA,
      idPergunta: 'pergunta-1',
      valor: '  Sim, desde manhã.  ',
    })
    const editado = aplicar(
      comRascunho,
      { tipo: ACAO.ATUALIZAR_LOCAL, valor: '  Subsolo da garagem  ' },
      { tipo: ACAO.ATUALIZAR_DESCRICAO, valor: '  Vazamento perto do elevador B  ' },
    )
    assert.equal(editado.etapa, ETAPA.PERGUNTAS)
    assert.equal(editado.perguntas.length, 2)
    assert.equal(editado.respostas['pergunta-1'], '  Sim, desde manhã.  ')
    assert.equal(editado.idSolicitacao, null)
    assert.equal(derivar(editado).mostrandoPerguntas, true)

    const enviando = reducer(editado, { tipo: ACAO.SUBMETER, idSolicitacao: UUID_2 })
    assert.equal(enviando.etapa, ETAPA.ENVIANDO)
    assert.equal(enviando.pedidoAvaliacao, null)
    assert.equal(enviando.idSolicitacao, UUID_2)
    assert.deepEqual(enviando.pedidoEnvio, {
      id: enviando.envioAtivoId,
      local: 'Subsolo da garagem',
      descricao: 'Vazamento perto do elevador B',
      idSolicitacao: UUID_2,
      complementos: [
        { pergunta: 'A água continua correndo?', resposta: 'Sim, desde manhã.' },
      ],
    })
  })

  test('apagar local ou descricao na etapa perguntas e tentar enviar mantém perguntas e respostas na tela com erro nos campos', () => {
    const comErro = aplicar(
      comPerguntas(),
      { tipo: ACAO.ATUALIZAR_RESPOSTA, idPergunta: 'pergunta-1', valor: 'Sim' },
      { tipo: ACAO.ATUALIZAR_LOCAL, valor: '   ' },
      { tipo: ACAO.SUBMETER, idSolicitacao: UUID_2 },
    )
    assert.equal(comErro.etapa, ETAPA.PERGUNTAS)
    assert.equal(comErro.perguntas.length, 2)
    assert.equal(comErro.respostas['pergunta-1'], 'Sim')
    assert.equal(comErro.pedidoEnvio, null)
    assert.equal(comErro.idSolicitacao, null)
    assert.equal(comErro.errosCampos.local, 'Informe o local da ocorrência.')
    assert.equal(derivar(comErro).mostrandoPerguntas, true)
  })

  test('editar local ou descricao durante avaliando cancela a avaliação e ignora resposta tardia', () => {
    const av = emAvaliacao()
    const editado = reducer(av, { tipo: ACAO.ATUALIZAR_LOCAL, valor: 'Portão social' })
    assert.equal(editado.etapa, ETAPA.EDICAO)
    assert.equal(editado.idSolicitacao, null)

    const aposTardia = reducer(editado, {
      tipo: ACAO.AVALIACAO_RESULTADO,
      avaliacaoId: av.avaliacaoAtivaId,
      idSolicitacao: UUID_1,
      resposta: { ok: true, status: 200, dados: { status: 'com_perguntas', perguntas: ['Tardia?'] } },
    })
    assert.equal(aposTardia, editado)
  })
})

describe('etapa 2: envio, validação de respostas, travamento pós-falha e retentativa', () => {
  test('resposta acima de 500 caracteres impede envio na etapa perguntas', () => {
    const comErro = aplicar(
      comPerguntas(),
      { tipo: ACAO.ATUALIZAR_RESPOSTA, idPergunta: 'pergunta-1', valor: 'x'.repeat(501) },
      { tipo: ACAO.SUBMETER, idSolicitacao: UUID_2 },
    )
    assert.equal(comErro.etapa, ETAPA.PERGUNTAS)
    assert.equal(comErro.pedidoEnvio, null)
    assert.equal(comErro.idSolicitacao, null)
    assert.deepEqual(comErro.errosCampos.respostas, {
      'pergunta-1': 'Use no máximo 500 caracteres.',
    })
  })

  test('envio sem nenhuma resposta manda complementos vazio e gera id_solicitacao no envio', () => {
    const enviando = reducer(comPerguntas(), { tipo: ACAO.SUBMETER, idSolicitacao: UUID_2 })
    assert.equal(enviando.etapa, ETAPA.ENVIANDO)
    assert.equal(enviando.idSolicitacao, UUID_2)
    assert.deepEqual(enviando.pedidoEnvio.complementos, [])
  })

  test('envio com 1 resposta preenchida e 1 pulada manda só a respondida com trim', () => {
    const enviando = aplicar(
      comPerguntas(),
      { tipo: ACAO.ATUALIZAR_RESPOSTA, idPergunta: 'pergunta-1', valor: '  Sim, escorrendo.  ' },
      { tipo: ACAO.ATUALIZAR_RESPOSTA, idPergunta: 'pergunta-2', valor: '   ' },
      { tipo: ACAO.SUBMETER, idSolicitacao: UUID_2 },
    )
    assert.equal(enviando.etapa, ETAPA.ENVIANDO)
    assert.equal(enviando.idSolicitacao, UUID_2)
    assert.deepEqual(enviando.pedidoEnvio.complementos, [
      { pergunta: 'A água continua correndo?', resposta: 'Sim, escorrendo.' },
    ])
  })

  test('falha recuperável (503/0) preserva relato, trava edição e mantém id_solicitacao; retentativa pula IA e reenvia igual com protocolo único', () => {
    const enviando1 = aplicar(
      comPerguntas(),
      { tipo: ACAO.ATUALIZAR_RESPOSTA, idPergunta: 'pergunta-1', valor: 'Sim, agora.' },
      { tipo: ACAO.SUBMETER, idSolicitacao: UUID_1 },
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
    assert.equal(derivar(falhou).camposTravados, true)

    // Opção A: relato e respostas ficam travados após falha recuperável.
    assert.equal(reducer(falhou, { tipo: ACAO.ATUALIZAR_LOCAL, valor: 'Outro lugar' }), falhou)
    assert.equal(reducer(falhou, { tipo: ACAO.ATUALIZAR_DESCRICAO, valor: 'Outro texto' }), falhou)
    assert.equal(reducer(falhou, { tipo: ACAO.ATUALIZAR_RESPOSTA, idPergunta: 'pergunta-1', valor: 'Outra resposta' }), falhou)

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

  test('falha recuperável após envio direto (sem_perguntas) também trava edição e pula reavaliação ao tentar novamente', () => {
    const av = emAvaliacao()
    const env1 = reducer(av, {
      tipo: ACAO.AVALIACAO_RESULTADO,
      avaliacaoId: av.avaliacaoAtivaId,
      idSolicitacao: UUID_1,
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
    assert.equal(derivar(falhou).camposTravados, true)
    assert.equal(reducer(falhou, { tipo: ACAO.ATUALIZAR_LOCAL, valor: 'Alterado' }), falhou)

    const retentativa = reducer(falhou, { tipo: ACAO.SUBMETER, idSolicitacao: UUID_2 })
    assert.equal(retentativa.etapa, ETAPA.ENVIANDO)
    assert.equal(retentativa.idSolicitacao, UUID_1)
    assert.deepEqual(retentativa.pedidoEnvio.complementos, [])
  })

  test('400 com campos.complementos mantém relato editável, 409 zera id_solicitacao e reentrância é bloqueada', () => {
    const env1 = aplicar(
      comPerguntas(),
      { tipo: ACAO.ATUALIZAR_RESPOSTA, idPergunta: 'pergunta-1', valor: 'Sim' },
      { tipo: ACAO.SUBMETER, idSolicitacao: UUID_1 },
    )
    assert.equal(reducer(env1, { tipo: ACAO.SUBMETER, idSolicitacao: UUID_2 }), env1)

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
    assert.equal(derivar(r400).camposTravados, false)

    const env2 = reducer(r400, { tipo: ACAO.SUBMETER, idSolicitacao: UUID_2 })
    const r409 = reducer(env2, {
      tipo: ACAO.ENVIO_RESULTADO,
      envioId: env2.envioAtivoId,
      resposta: { ok: false, status: 409, dados: { error: 'conflito', mensagem: 'Gere um novo envio.' } },
    })
    assert.equal(r409.idSolicitacao, null)
    assert.equal(r409.erroGeral.recuperavel, true)
    assert.equal(derivar(r409).camposTravados, true)

    const retentativaPos409 = reducer(r409, { tipo: ACAO.SUBMETER, idSolicitacao: UUID_2 })
    assert.equal(retentativaPos409.etapa, ETAPA.ENVIANDO)
    assert.equal(retentativaPos409.idSolicitacao, UUID_2)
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
