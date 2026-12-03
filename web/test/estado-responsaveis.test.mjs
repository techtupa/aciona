import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import { ACAO, derivar, estadoInicial, reducer } from '../src/responsaveis/estado.js'

const JOAO = {
  designacao_id: 7,
  usuario_id: 'u-joao',
  nome_completo: 'João Lima',
  papel: 'prestador',
}
const AREAS = [
  { area: { id: 1, nome: 'Elétrica', slug: 'eletrica' }, responsavel: JOAO },
  { area: { id: 2, nome: 'Hidráulica', slug: 'hidraulica' }, responsavel: null },
]
const PESSOAS = [
  { usuario_id: 'u-joao', nome_completo: 'João Lima', papel: 'prestador', areas: [{ id: 1, nome: 'Elétrica' }] },
  {
    usuario_id: 'u-marina',
    nome_completo: 'Marina Alves',
    papel: 'morador',
    areas: [
      { id: 1, nome: 'Elétrica' },
      { id: 2, nome: 'Hidráulica' },
    ],
  },
  { usuario_id: 'u-lia', nome_completo: 'Lia Rocha', papel: 'morador', areas: [{ id: 2, nome: 'Hidráulica' }] },
]

const TEXTO_FALHA_AO_SALVAR = 'Não foi possível salvar. Sua seleção foi mantida. Tente novamente.'
const TEXTO_409 =
  'O responsável desta área foi alterado por outra pessoa. A lista foi atualizada; confira antes de salvar.'

function aplicar(estado, ...acoes) {
  return acoes.reduce(reducer, estado)
}

// Condomínio 1 já carregado, com a área Elétrica (e o João) selecionada.
function carregado(areas = AREAS, pessoas = PESSOAS) {
  const inicial = estadoInicial(1)
  return reducer(inicial, { tipo: ACAO.CARREGAR_OK, cargaId: inicial.cargaId, areas, pessoas })
}

function enviando(estado, tipo) {
  const depois = reducer(estado, { tipo: ACAO.ENVIAR, envio: tipo })
  return { depois, pedido: depois.pedido }
}

describe('carregamento', () => {
  test('começa carregando, sem enviar nada', () => {
    const e = estadoInicial(1)
    assert.equal(e.condominioId, 1)
    assert.equal(e.carga, 'carregando')
    assert.equal(e.salvando, false)
    assert.equal(derivar(e).carregando, true)
  })

  test('ao chegar, guarda áreas e pessoas e seleciona a primeira área com o responsável dela', () => {
    const e = carregado()
    assert.equal(e.carga, 'pronta')
    assert.equal(e.areaId, 1)
    assert.equal(e.pessoaId, 'u-joao')
    assert.equal(e.areas.length, 2)
  })

  test('resposta de uma carga antiga é ignorada', () => {
    const inicial = estadoInicial(1)
    const reiniciado = reducer(inicial, { tipo: ACAO.TENTAR_DE_NOVO })
    const depois = reducer(reiniciado, {
      tipo: ACAO.CARREGAR_OK,
      cargaId: inicial.cargaId,
      areas: AREAS,
      pessoas: PESSOAS,
    })
    assert.equal(depois, reiniciado)
  })

  test('falha de consulta é um estado próprio, e tentar de novo volta a carregar com outra carga', () => {
    const inicial = estadoInicial(1)
    const falhou = reducer(inicial, { tipo: ACAO.CARREGAR_FALHA, cargaId: inicial.cargaId, status: 503 })
    assert.equal(falhou.carga, 'falha')
    assert.equal(derivar(falhou).falha, true)
    assert.equal(derivar(falhou).carregando, false)
    const outra = reducer(falhou, { tipo: ACAO.TENTAR_DE_NOVO })
    assert.equal(outra.carga, 'carregando')
    assert.equal(outra.cargaId, inicial.cargaId + 1)
  })

  test('falha com 401 pede a volta ao login', () => {
    const inicial = estadoInicial(1)
    const falhou = reducer(inicial, { tipo: ACAO.CARREGAR_FALHA, cargaId: inicial.cargaId, status: 401 })
    assert.equal(derivar(falhou).semSessao, true)
    assert.equal(derivar(carregado()).semSessao, false)
  })

  test('falha de uma carga antiga é ignorada', () => {
    const inicial = estadoInicial(1)
    const reiniciado = reducer(inicial, { tipo: ACAO.TENTAR_DE_NOVO })
    const depois = reducer(reiniciado, {
      tipo: ACAO.CARREGAR_FALHA,
      cargaId: inicial.cargaId,
      status: 503,
    })
    assert.equal(depois, reiniciado)
  })

  test('condomínio sem nenhuma área ativa fica sem área selecionada', () => {
    const e = carregado([], PESSOAS)
    assert.equal(e.areaId, null)
    assert.equal(derivar(e).linhas.length, 0)
    assert.equal(derivar(e).salvarDesabilitado, true)
  })
})

describe('lista de áreas e textos', () => {
  test('mostra o nome do responsável, ou "Nenhum responsável configurado"', () => {
    assert.deepEqual(derivar(carregado()).linhas, [
      { areaId: 1, nome: 'Elétrica', responsavel: 'João Lima' },
      { areaId: 2, nome: 'Hidráulica', responsavel: 'Nenhum responsável configurado' },
    ])
  })

  test('responsável sem nome mostra "Responsável sem nome cadastrado", nunca id nem e-mail', () => {
    for (const nome of [null, undefined, '', '   ']) {
      const semNome = [{ ...AREAS[0], responsavel: { ...JOAO, nome_completo: nome } }, AREAS[1]]
      const linha = derivar(carregado(semNome)).linhas[0]
      assert.equal(linha.responsavel, 'Responsável sem nome cadastrado')
      assert.ok(!linha.responsavel.includes('u-joao'))
    }
  })

  test('o responsável sem nome ainda pode ser removido', () => {
    const semNome = [{ ...AREAS[0], responsavel: { ...JOAO, nome_completo: null } }, AREAS[1]]
    const d = derivar(carregado(semNome))
    assert.equal(d.removerDesabilitado, false)
  })
})

describe('seleção e pessoas elegíveis', () => {
  test('oferece só quem tem a área escolhida, mostrando só o nome', () => {
    const e = carregado()
    assert.deepEqual(derivar(e).opcoes, [
      { id: 'u-joao', nome: 'João Lima' },
      { id: 'u-marina', nome: 'Marina Alves' },
    ])
    const hidraulica = reducer(e, { tipo: ACAO.SELECIONAR_AREA, areaId: '2' })
    assert.deepEqual(
      derivar(hidraulica).opcoes.map((o) => o.id),
      ['u-marina', 'u-lia'],
    )
  })

  test('trocar de área seleciona o responsável vigente dela, ou ninguém', () => {
    const e = carregado()
    const hidraulica = reducer(e, { tipo: ACAO.SELECIONAR_AREA, areaId: 2 })
    assert.equal(hidraulica.areaId, 2)
    assert.equal(hidraulica.pessoaId, '')
    assert.equal(reducer(hidraulica, { tipo: ACAO.SELECIONAR_AREA, areaId: 1 }).pessoaId, 'u-joao')
  })

  test('escolher a pessoa e trocar de área limpam o aviso anterior', () => {
    const comAviso = { ...carregado(), aviso: { tipo: 'sucesso', texto: 'Responsável salvo.' } }
    assert.equal(reducer(comAviso, { tipo: ACAO.SELECIONAR_PESSOA, pessoaId: 'u-marina' }).aviso, null)
    assert.equal(reducer(comAviso, { tipo: ACAO.SELECIONAR_AREA, areaId: 2 }).aviso, null)
  })

  test('sem pessoa escolhida: orienta a escolher e não deixa salvar', () => {
    const d = derivar(reducer(carregado(), { tipo: ACAO.SELECIONAR_AREA, areaId: 2 }))
    assert.equal(d.contato, 'Selecione uma pessoa elegível.')
    assert.equal(d.salvarDesabilitado, true)
    assert.equal(d.pessoaDesabilitada, false)
  })

  test('com pessoa escolhida: o telefone não vem do contrato, então diz que não foi informado', () => {
    const d = derivar(reducer(carregado(), { tipo: ACAO.SELECIONAR_PESSOA, pessoaId: 'u-marina' }))
    assert.equal(d.contato, 'Telefone de contato não informado.')
    assert.equal(d.salvarDesabilitado, false)
  })

  test('ninguém elegível: mostra o aviso e desabilita a seleção e o salvamento', () => {
    const e = carregado(AREAS, [])
    const d = derivar(e)
    assert.equal(d.contato, 'Nenhuma pessoa elegível neste condomínio.')
    assert.equal(d.pessoaDesabilitada, true)
    assert.equal(d.salvarDesabilitado, true)
    assert.deepEqual(d.opcoes, [])
  })

  test('área que ninguém atende também cai em "Nenhuma pessoa elegível"', () => {
    const soEletrica = PESSOAS.filter((p) => p.areas.every((a) => a.id === 1))
    const d = derivar(reducer(carregado(AREAS, soEletrica), { tipo: ACAO.SELECIONAR_AREA, areaId: 2 }))
    assert.equal(d.contato, 'Nenhuma pessoa elegível neste condomínio.')
    assert.equal(d.salvarDesabilitado, true)
  })

  test('pessoa que não é elegível da área não habilita o salvamento', () => {
    const e = reducer(carregado(), { tipo: ACAO.SELECIONAR_PESSOA, pessoaId: 'u-lia' })
    assert.equal(derivar(e).salvarDesabilitado, true)
  })

  test('remover só vale quando a área tem responsável', () => {
    const e = carregado()
    assert.equal(derivar(e).removerDesabilitado, false)
    assert.equal(
      derivar(reducer(e, { tipo: ACAO.SELECIONAR_AREA, areaId: 2 })).removerDesabilitado,
      true,
    )
  })
})

describe('envio', () => {
  test('salvar monta o pedido com o que a tela viu e mostra "Salvando…"', () => {
    const e = reducer(carregado(), { tipo: ACAO.SELECIONAR_PESSOA, pessoaId: 'u-marina' })
    const { depois, pedido } = enviando(e, 'salvar')
    assert.equal(depois.salvando, true)
    assert.deepEqual(depois.aviso, { tipo: 'info', texto: 'Salvando…' })
    assert.deepEqual(
      { ...pedido, id: undefined },
      {
        id: undefined,
        envio: 'salvar',
        condominioId: 1,
        areaId: 1,
        usuarioId: 'u-marina',
        designacaoAtualId: 7,
      },
    )
  })

  test('em área sem responsável, designacao_atual_id é null', () => {
    const e = aplicar(
      carregado(),
      { tipo: ACAO.SELECIONAR_AREA, areaId: 2 },
      { tipo: ACAO.SELECIONAR_PESSOA, pessoaId: 'u-lia' },
    )
    assert.equal(enviando(e, 'salvar').pedido.designacaoAtualId, null)
  })

  test('remover monta o pedido com a designação vista', () => {
    const { pedido, depois } = enviando(carregado(), 'remover')
    assert.equal(pedido.envio, 'remover')
    assert.equal(pedido.areaId, 1)
    assert.equal(pedido.designacaoId, 7)
    assert.equal(depois.salvando, true)
  })

  test('um segundo envio durante "Salvando…" é ignorado: o estado não muda', () => {
    const { depois } = enviando(carregado(), 'salvar')
    assert.equal(reducer(depois, { tipo: ACAO.ENVIAR, envio: 'salvar' }), depois)
    assert.equal(reducer(depois, { tipo: ACAO.ENVIAR, envio: 'remover' }), depois)
  })

  test('durante "Salvando…", área e pessoa não mudam e os controles ficam desabilitados', () => {
    const { depois } = enviando(carregado(), 'salvar')
    assert.equal(reducer(depois, { tipo: ACAO.SELECIONAR_AREA, areaId: 2 }), depois)
    assert.equal(reducer(depois, { tipo: ACAO.SELECIONAR_PESSOA, pessoaId: 'u-marina' }), depois)
    const d = derivar(depois)
    assert.equal(d.areaDesabilitada, true)
    assert.equal(d.pessoaDesabilitada, true)
    assert.equal(d.salvarDesabilitado, true)
    assert.equal(d.removerDesabilitado, true)
  })

  test('salvar sem pessoa válida e remover sem responsável não enviam nada', () => {
    const semPessoa = reducer(carregado(), { tipo: ACAO.SELECIONAR_PESSOA, pessoaId: '' })
    assert.equal(reducer(semPessoa, { tipo: ACAO.ENVIAR, envio: 'salvar' }), semPessoa)
    const semResponsavel = reducer(carregado(), { tipo: ACAO.SELECIONAR_AREA, areaId: 2 })
    assert.equal(reducer(semResponsavel, { tipo: ACAO.ENVIAR, envio: 'remover' }), semResponsavel)
  })

  test('enquanto a carga não terminou, não envia', () => {
    const e = estadoInicial(1)
    assert.equal(reducer(e, { tipo: ACAO.ENVIAR, envio: 'salvar' }), e)
  })
})

describe('resultado do envio', () => {
  const marina = {
    designacao_id: 9,
    usuario_id: 'u-marina',
    nome_completo: 'Marina Alves',
    papel: 'morador',
  }

  test('salvar com sucesso troca o responsável da área e só então mostra "Responsável salvo."', () => {
    const e = reducer(carregado(), { tipo: ACAO.SELECIONAR_PESSOA, pessoaId: 'u-marina' })
    const { depois, pedido } = enviando(e, 'salvar')
    const ok = reducer(depois, { tipo: ACAO.ENVIO_OK, pedidoId: pedido.id, responsavel: marina })
    assert.deepEqual(ok.aviso, { tipo: 'sucesso', texto: 'Responsável salvo.' })
    assert.equal(ok.salvando, false)
    assert.equal(ok.pedido, null)
    assert.equal(ok.areas[0].responsavel, marina)
    assert.equal(ok.pessoaId, 'u-marina')
    assert.equal(ok.areas[1].responsavel, null)
    assert.equal(derivar(ok).linhas[0].responsavel, 'Marina Alves')
  })

  test('remover com sucesso deixa a área sem responsável e mostra "Associação removida."', () => {
    const { depois, pedido } = enviando(carregado(), 'remover')
    const ok = reducer(depois, { tipo: ACAO.ENVIO_OK, pedidoId: pedido.id, responsavel: null })
    assert.deepEqual(ok.aviso, { tipo: 'sucesso', texto: 'Associação removida.' })
    assert.equal(ok.areas[0].responsavel, null)
    assert.equal(ok.pessoaId, '')
    assert.equal(derivar(ok).linhas[0].responsavel, 'Nenhum responsável configurado')
  })

  test('depois de salvar, o próximo envio já usa a designação nova', () => {
    const e = reducer(carregado(), { tipo: ACAO.SELECIONAR_PESSOA, pessoaId: 'u-marina' })
    const { depois, pedido } = enviando(e, 'salvar')
    const ok = reducer(depois, { tipo: ACAO.ENVIO_OK, pedidoId: pedido.id, responsavel: marina })
    assert.equal(enviando(ok, 'remover').pedido.designacaoId, 9)
  })

  test('falha ao salvar preserva a seleção, não muda a lista e deixa tentar de novo', () => {
    for (const status of [0, 400, 403, 404, 503]) {
      const e = reducer(carregado(), { tipo: ACAO.SELECIONAR_PESSOA, pessoaId: 'u-marina' })
      const { depois, pedido } = enviando(e, 'salvar')
      const falhou = reducer(depois, { tipo: ACAO.ENVIO_FALHA, pedidoId: pedido.id, status, dados: null })
      assert.deepEqual(falhou.aviso, { tipo: 'erro', texto: TEXTO_FALHA_AO_SALVAR })
      assert.equal(falhou.pessoaId, 'u-marina')
      assert.equal(falhou.areaId, 1)
      assert.equal(falhou.areas, e.areas)
      assert.equal(falhou.salvando, false)
      assert.equal(falhou.cargaId, e.cargaId)
      assert.equal(derivar(falhou).salvarDesabilitado, false)
      assert.notEqual(reducer(falhou, { tipo: ACAO.ENVIAR, envio: 'salvar' }), falhou)
    }
  })

  test('falha ao remover usa a mesma mensagem e mantém a lista', () => {
    const { depois, pedido } = enviando(carregado(), 'remover')
    const falhou = reducer(depois, { tipo: ACAO.ENVIO_FALHA, pedidoId: pedido.id, status: 503, dados: null })
    assert.equal(falhou.aviso.texto, TEXTO_FALHA_AO_SALVAR)
    assert.equal(falhou.areas[0].responsavel, JOAO)
  })

  test('409 responsavel_alterado dispara a recarga e mostra o aviso combinado', () => {
    const e = reducer(carregado(), { tipo: ACAO.SELECIONAR_PESSOA, pessoaId: 'u-marina' })
    const { depois, pedido } = enviando(e, 'salvar')
    const conflito = reducer(depois, {
      tipo: ACAO.ENVIO_FALHA,
      pedidoId: pedido.id,
      status: 409,
      dados: { error: 'responsavel_alterado' },
    })
    assert.equal(conflito.cargaId, e.cargaId + 1)
    assert.deepEqual(conflito.aviso, { tipo: 'erro', texto: TEXTO_409 })
    assert.equal(conflito.salvando, false)
    assert.equal(conflito.pedido, null)
    assert.equal(conflito.carga, 'pronta')
  })

  test('a recarga após o 409 traz o responsável novo, escolhe-o e mantém o aviso', () => {
    const ana = { usuario_id: 'u-ana', nome_completo: 'Ana Reis', areas: [{ id: 1, nome: 'Elétrica' }] }
    const pessoas = [...PESSOAS, ana]
    const e = reducer(carregado(AREAS, pessoas), { tipo: ACAO.SELECIONAR_PESSOA, pessoaId: 'u-ana' })
    const { depois, pedido } = enviando(e, 'salvar')
    const conflito = reducer(depois, {
      tipo: ACAO.ENVIO_FALHA,
      pedidoId: pedido.id,
      status: 409,
      dados: { error: 'responsavel_alterado' },
    })
    const mudou = [{ ...AREAS[0], responsavel: marina }, AREAS[1]]
    const recarregado = reducer(conflito, {
      tipo: ACAO.CARREGAR_OK,
      cargaId: conflito.cargaId,
      areas: mudou,
      pessoas,
    })
    assert.equal(recarregado.areas[0].responsavel, marina)
    assert.equal(recarregado.pessoaId, 'u-marina')
    assert.equal(recarregado.areaId, 1)
    assert.equal(recarregado.aviso.texto, TEXTO_409)
    assert.equal(enviando(recarregado, 'salvar').pedido.designacaoAtualId, 9)
  })

  test('enquanto recarrega depois do 409, não deixa salvar nem remover com a lista antiga', () => {
    const e = reducer(carregado(), { tipo: ACAO.SELECIONAR_PESSOA, pessoaId: 'u-marina' })
    const { depois, pedido } = enviando(e, 'salvar')
    const conflito = reducer(depois, {
      tipo: ACAO.ENVIO_FALHA,
      pedidoId: pedido.id,
      status: 409,
      dados: { error: 'responsavel_alterado' },
    })
    assert.equal(derivar(conflito).salvarDesabilitado, true)
    assert.equal(derivar(conflito).removerDesabilitado, true)
    assert.equal(reducer(conflito, { tipo: ACAO.ENVIAR, envio: 'salvar' }), conflito)
    const recarregado = reducer(conflito, {
      tipo: ACAO.CARREGAR_OK,
      cargaId: conflito.cargaId,
      areas: AREAS,
      pessoas: PESSOAS,
    })
    assert.equal(derivar(recarregado).removerDesabilitado, false)
  })

  test('se a recarga depois do 409 falhar, mostra a falha de consulta e mantém o aviso', () => {
    const { depois, pedido } = enviando(carregado(), 'remover')
    const conflito = reducer(depois, {
      tipo: ACAO.ENVIO_FALHA,
      pedidoId: pedido.id,
      status: 409,
      dados: { error: 'responsavel_alterado' },
    })
    const falhou = reducer(conflito, { tipo: ACAO.CARREGAR_FALHA, cargaId: conflito.cargaId, status: 503 })
    assert.equal(derivar(falhou).falha, true)
    assert.equal(falhou.aviso.texto, TEXTO_409)
  })

  test('409 também vale para remover', () => {
    const { depois, pedido } = enviando(carregado(), 'remover')
    const conflito = reducer(depois, {
      tipo: ACAO.ENVIO_FALHA,
      pedidoId: pedido.id,
      status: 409,
      dados: { error: 'responsavel_alterado' },
    })
    assert.equal(conflito.aviso.texto, TEXTO_409)
    assert.equal(conflito.cargaId, depois.cargaId + 1)
  })

  test('409 com outro código no corpo é falha comum, sem recarga', () => {
    const { depois, pedido } = enviando(carregado(), 'remover')
    const falhou = reducer(depois, {
      tipo: ACAO.ENVIO_FALHA,
      pedidoId: pedido.id,
      status: 409,
      dados: { error: 'outro' },
    })
    assert.equal(falhou.aviso.texto, TEXTO_FALHA_AO_SALVAR)
    assert.equal(falhou.cargaId, depois.cargaId)
  })

  test('401 ao salvar pede a volta ao login', () => {
    const { depois, pedido } = enviando(carregado(), 'remover')
    const falhou = reducer(depois, { tipo: ACAO.ENVIO_FALHA, pedidoId: pedido.id, status: 401, dados: null })
    assert.equal(derivar(falhou).semSessao, true)
  })

  test('resultado de um pedido que não é o atual é ignorado', () => {
    const { depois } = enviando(carregado(), 'remover')
    assert.equal(reducer(depois, { tipo: ACAO.ENVIO_OK, pedidoId: 999, responsavel: null }), depois)
    assert.equal(
      reducer(depois, { tipo: ACAO.ENVIO_FALHA, pedidoId: 999, status: 503, dados: null }),
      depois,
    )
    const livre = carregado()
    assert.equal(reducer(livre, { tipo: ACAO.ENVIO_OK, pedidoId: 1, responsavel: null }), livre)
  })
})

describe('troca de condomínio', () => {
  test('recomeça do zero para o novo condomínio, sem nada do anterior', () => {
    const e = reducer(carregado(), { tipo: ACAO.SELECIONAR_PESSOA, pessoaId: 'u-marina' })
    const novo = reducer(e, { tipo: ACAO.TROCAR_CONDOMINIO, condominioId: 2 })
    assert.equal(novo.condominioId, 2)
    assert.equal(novo.carga, 'carregando')
    assert.deepEqual(novo.areas, [])
    assert.deepEqual(novo.pessoas, [])
    assert.equal(novo.areaId, null)
    assert.equal(novo.pessoaId, '')
    assert.equal(novo.aviso, null)
    assert.equal(novo.salvando, false)
    assert.equal(novo.cargaId, e.cargaId + 1)
  })

  test('trocar para o mesmo condomínio não muda nada', () => {
    const e = carregado()
    assert.equal(reducer(e, { tipo: ACAO.TROCAR_CONDOMINIO, condominioId: 1 }), e)
  })

  test('a carga que ainda estava pendente do condomínio anterior é descartada', () => {
    const inicial = estadoInicial(1)
    const novo = reducer(inicial, { tipo: ACAO.TROCAR_CONDOMINIO, condominioId: 2 })
    const tardia = reducer(novo, {
      tipo: ACAO.CARREGAR_OK,
      cargaId: inicial.cargaId,
      areas: AREAS,
      pessoas: PESSOAS,
    })
    assert.equal(tardia, novo)
    const tardiaFalha = reducer(novo, { tipo: ACAO.CARREGAR_FALHA, cargaId: inicial.cargaId, status: 503 })
    assert.equal(tardiaFalha, novo)
  })

  test('o salvamento pendente do condomínio anterior não altera o novo', () => {
    const { depois, pedido } = enviando(carregado(), 'remover')
    const novo = reducer(depois, { tipo: ACAO.TROCAR_CONDOMINIO, condominioId: 2 })
    assert.equal(
      reducer(novo, { tipo: ACAO.ENVIO_OK, pedidoId: pedido.id, responsavel: null }),
      novo,
    )
    assert.equal(
      reducer(novo, { tipo: ACAO.ENVIO_FALHA, pedidoId: pedido.id, status: 409, dados: { error: 'responsavel_alterado' } }),
      novo,
    )
  })

  test('o pedido do condomínio novo não reaproveita o número do anterior', () => {
    const { depois, pedido } = enviando(carregado(), 'remover')
    const novo = reducer(depois, { tipo: ACAO.TROCAR_CONDOMINIO, condominioId: 2 })
    const pronto = reducer(novo, {
      tipo: ACAO.CARREGAR_OK,
      cargaId: novo.cargaId,
      areas: AREAS,
      pessoas: PESSOAS,
    })
    const { pedido: pedidoNovo } = enviando(pronto, 'remover')
    assert.notEqual(pedidoNovo.id, pedido.id)
    assert.equal(pedidoNovo.condominioId, 2)
  })

  test('a mesma pessoa não vira opção no condomínio novo, que traz a lista dele', () => {
    const e = carregado()
    const novo = reducer(e, { tipo: ACAO.TROCAR_CONDOMINIO, condominioId: 2 })
    const outras = [{ usuario_id: 'u-ana', nome_completo: 'Ana Reis', areas: [{ id: 1, nome: 'Elétrica' }] }]
    const pronto = reducer(novo, {
      tipo: ACAO.CARREGAR_OK,
      cargaId: novo.cargaId,
      areas: AREAS.map((a) => ({ ...a, responsavel: null })),
      pessoas: outras,
    })
    assert.deepEqual(derivar(pronto).opcoes, [{ id: 'u-ana', nome: 'Ana Reis' }])
  })
})
