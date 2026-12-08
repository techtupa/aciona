import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import {
  ACAO,
  condominiosIniciais,
  derivar,
  estadoInicial,
  reducer,
  reducerDosCondominios,
} from '../src/responsaveis/estado.js'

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
  { usuario_id: 'u-joao', nome_completo: 'João Lima', papel: 'prestador', areas: [{ id: 1, nome: 'Elétrica' }], telefone: null },
  {
    usuario_id: 'u-marina',
    nome_completo: 'Marina Alves',
    papel: 'morador',
    areas: [
      { id: 1, nome: 'Elétrica' },
      { id: 2, nome: 'Hidráulica' },
    ],
    telefone: '11 90000-0002',
  },
  { usuario_id: 'u-lia', nome_completo: 'Lia Rocha', papel: 'morador', areas: [{ id: 2, nome: 'Hidráulica' }] },
]

const TEXTO_FALHA_AO_SALVAR = 'Não foi possível salvar. Sua seleção foi mantida. Tente novamente.'
const TEXTO_409 =
  'O responsável desta área foi alterado por outra pessoa. A lista foi atualizada; confira antes de salvar.'

// A API devolvendo, da lista dada, quem atende a área do pedido em andamento.
function chegar(estado, pessoas = PESSOAS) {
  const pedido = estado.pedidoDaLista
  if (!pedido) return estado
  const daArea = pessoas.filter((p) => p.areas.some((area) => area.id === pedido.areaId))
  return reducer(estado, {
    tipo: ACAO.PESSOAS_OK,
    listaId: pedido.id,
    pessoas: daArea,
    total: daArea.length,
    porPagina: 100,
  })
}

// Condomínio 1 com as áreas e o total de elegíveis lidos; a lista da área ainda não chegou.
function semLista(areas = AREAS, temElegivel = true) {
  const inicial = estadoInicial(1)
  return reducer(inicial, { tipo: ACAO.CARREGAR_OK, cargaId: inicial.cargaId, areas, temElegivel })
}

// Condomínio 1 já carregado, com a área Elétrica (e o João) selecionada.
function carregado(areas = AREAS, pessoas = PESSOAS) {
  return chegar(semLista(areas, pessoas.length > 0), pessoas)
}

function naArea(estado, areaId, pessoas) {
  return chegar(reducer(estado, { tipo: ACAO.SELECIONAR_AREA, areaId }), pessoas)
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
      temElegivel: true,
    })
    assert.equal(depois, reiniciado)
  })

  test('na nova tentativa a falha continua na tela, com o botão indisponível', () => {
    const inicial = estadoInicial(1)
    const falhou = reducer(inicial, { tipo: ACAO.CARREGAR_FALHA, cargaId: inicial.cargaId, status: 503 })
    assert.equal(derivar(falhou).falha, true)
    assert.equal(derivar(falhou).carregando, false)
    assert.equal(derivar(falhou).tentando, false)
    const outra = reducer(falhou, { tipo: ACAO.TENTAR_DE_NOVO })
    assert.equal(derivar(outra).falha, true)
    assert.equal(derivar(outra).tentando, true)
    assert.equal(outra.cargaId, inicial.cargaId + 1)
    assert.equal(reducer(outra, { tipo: ACAO.TENTAR_DE_NOVO }), outra)
  })

  test('a nova falha tem outro id, para ser anunciada e receber o foco', () => {
    const inicial = estadoInicial(1)
    const falhou = reducer(inicial, { tipo: ACAO.CARREGAR_FALHA, cargaId: 0, status: 503 })
    assert.equal(derivar(falhou).falhaId, 0)
    const outra = reducer(falhou, { tipo: ACAO.TENTAR_DE_NOVO })
    const denovo = reducer(outra, { tipo: ACAO.CARREGAR_FALHA, cargaId: 1, status: 503 })
    assert.equal(derivar(denovo).falhaId, 1)
    assert.equal(derivar(denovo).tentando, false)
  })

  test('a releitura do 409 que falha também recebe o foco, porque o formulário sai', () => {
    const enviado = reducer(carregado(), { tipo: ACAO.ENVIAR, envio: 'salvar' })
    const conflito = reducer(enviado, {
      tipo: ACAO.ENVIO_FALHA,
      pedidoId: enviado.pedido.id,
      status: 409,
      dados: { error: 'responsavel_alterado' },
    })
    const falhou = reducer(conflito, { tipo: ACAO.CARREGAR_FALHA, cargaId: conflito.cargaId, status: 503 })
    assert.ok(derivar(falhou).falhaId > 0)
  })

  test('quando a nova tentativa carrega, o foco vai para a caixa de área', () => {
    const inicial = estadoInicial(1)
    const falhou = reducer(inicial, { tipo: ACAO.CARREGAR_FALHA, cargaId: 0, status: 503 })
    const outra = reducer(falhou, { tipo: ACAO.TENTAR_DE_NOVO })
    const lido = reducer(outra, { tipo: ACAO.CARREGAR_OK, cargaId: 1, areas: AREAS, temElegivel: true })
    assert.equal(derivar(lido).focarLista.destino, 'area')
    assert.equal(derivar(lido).tentando, false)
    assert.equal(derivar(semLista()).focarLista, null)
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
  test('oferece a lista que a API devolveu para a área, mostrando só o nome', () => {
    const e = carregado()
    assert.deepEqual(derivar(e).opcoes, [
      { id: 'u-joao', nome: 'João Lima' },
      { id: 'u-marina', nome: 'Marina Alves' },
    ])
    const hidraulica = naArea(e, '2')
    assert.deepEqual(
      derivar(hidraulica).opcoes.map((o) => o.id),
      ['u-marina', 'u-lia'],
    )
  })

  test('trocar de área seleciona o responsável vigente dela, ou ninguém', () => {
    const e = carregado()
    const hidraulica = naArea(e, 2)
    assert.equal(hidraulica.areaId, 2)
    assert.equal(hidraulica.pessoaId, '')
    assert.equal(naArea(hidraulica, 1).pessoaId, 'u-joao')
  })

  test('escolher a pessoa e trocar de área limpam o aviso anterior', () => {
    const comAviso = { ...carregado(), aviso: { tipo: 'sucesso', texto: 'Responsável salvo.' } }
    assert.equal(reducer(comAviso, { tipo: ACAO.SELECIONAR_PESSOA, pessoaId: 'u-marina' }).aviso, null)
    assert.equal(reducer(comAviso, { tipo: ACAO.SELECIONAR_AREA, areaId: 2 }).aviso, null)
  })

  test('sem pessoa escolhida: orienta a escolher e não deixa salvar', () => {
    const d = derivar(naArea(carregado(), 2))
    assert.equal(d.contato, 'Selecione uma pessoa elegível.')
    assert.equal(d.salvarDesabilitado, true)
    assert.equal(d.pessoaDesabilitada, false)
  })

  test('com pessoa escolhida que tem telefone: mostra o número dela', () => {
    const d = derivar(reducer(carregado(), { tipo: ACAO.SELECIONAR_PESSOA, pessoaId: 'u-marina' }))
    assert.equal(d.contato, 'Telefone de contato · 11 90000-0002')
    assert.equal(d.salvarDesabilitado, false)
  })

  test('com pessoa escolhida sem telefone: diz que não foi informado', () => {
    const d = derivar(reducer(carregado(), { tipo: ACAO.SELECIONAR_PESSOA, pessoaId: 'u-joao' }))
    assert.equal(d.contato, 'Telefone de contato não informado.')
  })

  test('o telefone só aparece para a pessoa selecionada: a lista de configuração atual não o traz', () => {
    const d = derivar(reducer(carregado(), { tipo: ACAO.SELECIONAR_PESSOA, pessoaId: 'u-marina' }))
    assert.ok(d.linhas.length > 0)
    for (const linha of d.linhas) assert.deepEqual(Object.keys(linha), ['areaId', 'nome', 'responsavel'])
    assert.ok(!JSON.stringify(d.linhas).includes('90000'))
    assert.ok(!JSON.stringify(d.opcoes).includes('90000'))
  })

  test('ninguém elegível: mostra o aviso e desabilita a seleção e o salvamento', () => {
    const e = carregado(AREAS, [])
    const d = derivar(e)
    assert.equal(d.contato, 'Nenhuma pessoa elegível neste condomínio.')
    assert.equal(d.pessoaDesabilitada, true)
    assert.equal(d.salvarDesabilitado, true)
    assert.deepEqual(d.opcoes, [])
  })

  test('condomínio com elegíveis, mas nenhuma com a área escolhida: texto da área, e seleção e salvar desabilitados', () => {
    const soEletrica = PESSOAS.filter((p) => p.areas.every((a) => a.id === 1))
    const d = derivar(naArea(carregado(AREAS, soEletrica), 2, soEletrica))
    assert.equal(d.contato, 'Nenhuma pessoa elegível para esta área.')
    assert.equal(d.pessoaDesabilitada, true)
    assert.equal(d.salvarDesabilitado, true)
    assert.deepEqual(d.opcoes, [])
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
    const e = reducer(naArea(carregado(), 2), { tipo: ACAO.SELECIONAR_PESSOA, pessoaId: 'u-lia' })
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
    const lido = reducer(conflito, {
      tipo: ACAO.CARREGAR_OK,
      cargaId: conflito.cargaId,
      areas: mudou,
      temElegivel: true,
    })
    const recarregado = chegar(lido, pessoas)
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
    const lido = reducer(conflito, {
      tipo: ACAO.CARREGAR_OK,
      cargaId: conflito.cargaId,
      areas: AREAS,
      temElegivel: true,
    })
    const recarregado = chegar(lido)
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

describe('lista de pessoas da área', () => {
  const falhar = (estado, status = 503) =>
    reducer(estado, { tipo: ACAO.PESSOAS_FALHA, listaId: estado.pedidoDaLista.id, status })

  const conflitar = (estado) => {
    const { depois, pedido } = enviando(estado, 'remover')
    return reducer(depois, {
      tipo: ACAO.ENVIO_FALHA,
      pedidoId: pedido.id,
      status: 409,
      dados: { error: 'responsavel_alterado' },
    })
  }

  const reler = (estado) =>
    reducer(estado, { tipo: ACAO.CARREGAR_OK, cargaId: estado.cargaId, areas: AREAS, temElegivel: true })

  test('com a carga pronta, pede a lista da área inicial', () => {
    const e = semLista()
    assert.equal(e.carga, 'pronta')
    assert.equal(e.pedidoDaLista.areaId, 1)
    assert.equal(e.pedidoDaLista.pagina, 1)
  })

  test('condomínio sem área ativa não pede lista', () => {
    assert.equal(semLista([]).pedidoDaLista, null)
  })

  test('trocar de área esvazia a lista e pede a da área nova', () => {
    const antes = carregado()
    const e = reducer(antes, { tipo: ACAO.SELECIONAR_AREA, areaId: 2 })
    assert.equal(e.pedidoDaLista.areaId, 2)
    assert.deepEqual(derivar(e).opcoes, [])
  })

  test('resposta de uma área anterior é descartada, com sucesso ou falha', () => {
    const naPrimeira = semLista()
    const naSegunda = reducer(naPrimeira, { tipo: ACAO.SELECIONAR_AREA, areaId: 2 })
    const listaId = naPrimeira.pedidoDaLista.id
    assert.notEqual(naSegunda.pedidoDaLista.id, listaId)
    assert.equal(reducer(naSegunda, { tipo: ACAO.PESSOAS_OK, listaId, pessoas: PESSOAS }), naSegunda)
    assert.equal(reducer(naSegunda, { tipo: ACAO.PESSOAS_FALHA, listaId, status: 503 }), naSegunda)
  })

  test('carregando: só a caixa diz "Carregando…"; a linha de contato, que é região viva, fica vazia', () => {
    const d = derivar(semLista())
    assert.equal(d.contato, '')
    assert.equal(d.opcaoVazia, 'Carregando…')
    assert.equal(d.pessoaDesabilitada, true)
    assert.equal(d.salvarDesabilitado, true)
    assert.equal(d.areaDesabilitada, false)
    assert.equal(d.falhaDaLista, false)
  })

  test('remover não espera a lista', () => {
    assert.equal(derivar(semLista()).removerDesabilitado, false)
  })

  test('o rótulo da opção vazia acompanha a lista', () => {
    assert.equal(derivar(carregado()).opcaoVazia, 'Selecione uma pessoa')
    assert.equal(derivar(carregado(AREAS, [])).opcaoVazia, 'Nenhuma pessoa elegível')
  })

  test('falha: avisa sem dizer que não há elegível, e a área continua habilitada', () => {
    const d = derivar(falhar(semLista()))
    assert.equal(d.falhaDaLista, true)
    assert.equal(d.falha, false)
    assert.equal(d.contato, '')
    assert.equal(d.opcaoVazia, 'Selecione uma pessoa')
    assert.equal(d.areaDesabilitada, false)
    assert.equal(d.pessoaDesabilitada, true)
    assert.equal(d.salvarDesabilitado, true)
  })

  test('tentar de novo pede a mesma área com outro id', () => {
    const falhou = falhar(semLista())
    const outra = reducer(falhou, { tipo: ACAO.PEDIR_PESSOAS })
    assert.equal(outra.pedidoDaLista.areaId, 1)
    assert.equal(outra.pedidoDaLista.id, falhou.ultimaLista + 1)
    assert.equal(derivar(outra).falhaDaLista, false)
    assert.equal(chegar(outra).pessoaId, 'u-joao')
  })

  test('sem falha, não há o que pedir de novo', () => {
    const e = carregado()
    assert.equal(reducer(e, { tipo: ACAO.PEDIR_PESSOAS }), e)
  })

  test('trocar de área limpa a falha', () => {
    const e = reducer(falhar(semLista()), { tipo: ACAO.SELECIONAR_AREA, areaId: 2 })
    assert.equal(derivar(e).falhaDaLista, false)
    assert.equal(e.pedidoDaLista.areaId, 2)
  })

  test('401 na lista da área pede a volta ao login', () => {
    assert.equal(derivar(falhar(semLista(), 401)).semSessao, true)
  })

  test('o 409 relê a carga e a lista da área, e só libera com a lista na mão', () => {
    const lido = reler(conflitar(carregado()))
    assert.equal(lido.pedidoDaLista.areaId, 1)
    assert.equal(derivar(lido).areaDesabilitada, true)
    assert.equal(derivar(lido).removerDesabilitado, true)
    const pronto = chegar(lido)
    assert.equal(derivar(pronto).areaDesabilitada, false)
    assert.equal(derivar(pronto).removerDesabilitado, false)
    assert.equal(pronto.aviso.texto, TEXTO_409)
  })

  test('depois do 409 as opções ficam na tela, desabilitadas, até a lista nova chegar', () => {
    const antes = carregado()
    const conflito = conflitar(antes)
    for (const e of [conflito, reler(conflito)]) {
      const d = derivar(e)
      assert.deepEqual(d.opcoes, derivar(antes).opcoes)
      assert.equal(d.pessoaId, 'u-joao')
      assert.equal(d.contato, derivar(antes).contato)
      assert.equal(d.opcaoVazia, 'Selecione uma pessoa')
      assert.equal(d.pessoaDesabilitada, true)
      assert.equal(d.salvarDesabilitado, true)
    }
  })

  test('a lista relida substitui a anterior, sem juntar, e a escolha volta para o responsável vigente', () => {
    const escolheu = reducer(carregado(), { tipo: ACAO.SELECIONAR_PESSOA, pessoaId: 'u-marina' })
    const soMarina = PESSOAS.filter((p) => p.usuario_id === 'u-marina')
    const pronto = chegar(reler(conflitar(escolheu)), soMarina)
    assert.deepEqual(derivar(pronto).opcoes.map((o) => o.id), ['u-marina'])
    assert.equal(pronto.pessoaId, '')
  })

  test('área que já tinha vindo vazia continua com o mesmo aviso enquanto relê', () => {
    const vazia = naArea(carregado(), 1, [])
    const d = derivar(reler(conflitar(vazia)))
    assert.equal(d.contato, 'Nenhuma pessoa elegível para esta área.')
    assert.equal(d.opcaoVazia, 'Nenhuma pessoa elegível')
  })

  test('se a área sumir na releitura, a lista dela não passa para a outra', () => {
    const conflito = conflitar(carregado())
    const lido = reducer(conflito, {
      tipo: ACAO.CARREGAR_OK,
      cargaId: conflito.cargaId,
      areas: [AREAS[1]],
      temElegivel: true,
    })
    assert.equal(lido.areaId, 2)
    assert.deepEqual(derivar(lido).opcoes, [])
    assert.equal(derivar(lido).contato, '')
  })

  test('com mais páginas, o botão continua parado na releitura, sem dizer que está buscando', () => {
    const pedido = semLista()
    const primeira = reducer(pedido, {
      tipo: ACAO.PESSOAS_OK,
      listaId: pedido.pedidoDaLista.id,
      pessoas: [PESSOAS[0]],
      total: 2,
      porPagina: 1,
    })
    const lido = reler(conflitar(primeira))
    assert.equal(lido.pedidoDaLista.pagina, 1)
    const d = derivar(lido)
    assert.equal(d.temMais, true)
    assert.equal(d.maisDesabilitado, true)
    assert.equal(d.buscandoMais, false)
  })

  test('se a lista falhar depois do 409, libera a tela, mantém o aviso e deixa tentar de novo', () => {
    const e = falhar(reler(conflitar(carregado())))
    assert.equal(e.aviso.texto, TEXTO_409)
    // A lista antiga sai: com a tela liberada, ela não pode servir para salvar.
    assert.deepEqual(derivar(e).opcoes, [])
    assert.equal(derivar(e).salvarDesabilitado, true)
    assert.equal(derivar(e).tentarDaLista, true)
    assert.equal(derivar(e).temMais, false)
    assert.equal(derivar(e).falhaDaLista, true)
    assert.equal(derivar(e).areaDesabilitada, false)
    assert.notEqual(reducer(e, { tipo: ACAO.PEDIR_PESSOAS }), e)
  })

  test('o 409 descarta a lista que ainda estava a caminho, sem dizer que a área está vazia', () => {
    const antes = semLista()
    const conflito = conflitar(antes)
    const listaId = antes.pedidoDaLista.id
    assert.equal(reducer(conflito, { tipo: ACAO.PESSOAS_OK, listaId, pessoas: PESSOAS }), conflito)
    assert.equal(derivar(conflito).contato, '')
  })
})

describe('mostrar mais pessoas', () => {
  const pessoa = (id) => ({ usuario_id: id, nome_completo: id, areas: [{ id: 1, nome: 'Elétrica' }] })
  const ANA = pessoa('u-ana')
  const BIA = pessoa('u-bia')
  const CAIO = pessoa('u-caio')
  const DAVI = pessoa('u-davi')
  const JOAO_NA_LISTA = pessoa('u-joao') // responsável atual da Elétrica

  // Responde o pedido em andamento com uma página, de 2 em 2 para não precisar de 100 pessoas.
  const pagina = (estado, pessoas, total, porPagina = 2) =>
    reducer(estado, {
      tipo: ACAO.PESSOAS_OK,
      listaId: estado.pedidoDaLista.id,
      pessoas,
      total,
      porPagina,
    })
  const pedirMais = (estado) => reducer(estado, { tipo: ACAO.PEDIR_PESSOAS })
  const falhar = (estado) =>
    reducer(estado, { tipo: ACAO.PESSOAS_FALHA, listaId: estado.pedidoDaLista.id, status: 503 })
  const ids = (estado) => derivar(estado).opcoes.map((opcao) => opcao.id)

  test('aparece quando há mais pessoas do que as carregadas e ainda há página', () => {
    assert.equal(derivar(pagina(semLista(), [ANA, BIA], 3)).temMais, true)
    assert.equal(derivar(pagina(semLista(), [ANA, BIA], 2)).temMais, false)
  })

  test('não fica preso: sem página adiante, some mesmo com menos pessoas que o total', () => {
    const e = pagina(pedirMais(pagina(semLista(), [ANA, BIA], 4)), [BIA, CAIO], 4)
    assert.deepEqual(ids(e), ['u-ana', 'u-bia', 'u-caio'])
    assert.equal(derivar(e).temMais, false)
  })

  test('com todas as pessoas carregadas, some mesmo que a conta de páginas sobre', () => {
    assert.equal(derivar(pagina(semLista(), [ANA, BIA, CAIO], 3)).temMais, false)
  })

  test('vale o por_pagina que a API devolveu', () => {
    assert.equal(derivar(pagina(semLista(), [ANA], 3, 1)).temMais, true)
    assert.equal(derivar(pagina(semLista(), [ANA], 3, 100)).temMais, false)
  })

  test('com total null, aparece enquanto a página vier cheia', () => {
    const cheia = pagina(semLista(), [ANA, BIA], null)
    assert.equal(derivar(cheia).temMais, true)
    assert.equal(derivar(pagina(pedirMais(cheia), [CAIO], null)).temMais, false)
    assert.equal(derivar(pagina(semLista(), [ANA], null)).temMais, false)
  })

  test('pede a página seguinte sem tirar a lista nem a escolha da tela', () => {
    const primeira = reducer(pagina(semLista(), [ANA, BIA], 3), {
      tipo: ACAO.SELECIONAR_PESSOA,
      pessoaId: 'u-ana',
    })
    const buscando = pedirMais(primeira)
    assert.equal(buscando.pedidoDaLista.pagina, 2)
    assert.equal(buscando.pedidoDaLista.areaId, 1)
    assert.deepEqual(ids(buscando), ['u-ana', 'u-bia'])
    const d = derivar(buscando)
    assert.equal(d.temMais, true)
    assert.equal(d.buscandoMais, true)
    assert.equal(d.maisDesabilitado, true)
    assert.equal(d.pessoaDesabilitada, false)
    assert.equal(d.salvarDesabilitado, false)
    assert.equal(pedirMais(buscando), buscando)
  })

  test('junta a página nova descartando quem já tinha vindo', () => {
    const e = pagina(pedirMais(pagina(semLista(), [ANA, BIA], 4)), [BIA, CAIO], 4)
    assert.deepEqual(ids(e), ['u-ana', 'u-bia', 'u-caio'])
    assert.equal(derivar(e).buscandoMais, false)
  })

  test('o responsável atual que só chega numa página adiante é selecionado', () => {
    const primeira = pagina(semLista(), [ANA, BIA], 3)
    assert.equal(primeira.pessoaId, '')
    assert.equal(derivar(primeira).removerDesabilitado, false)
    assert.equal(pagina(pedirMais(primeira), [JOAO_NA_LISTA], 3).pessoaId, 'u-joao')
  })

  test('a página adiante não troca a pessoa que já foi escolhida', () => {
    const escolheu = reducer(pagina(semLista(), [ANA, BIA], 3), {
      tipo: ACAO.SELECIONAR_PESSOA,
      pessoaId: 'u-bia',
    })
    assert.equal(pagina(pedirMais(escolheu), [JOAO_NA_LISTA], 3).pessoaId, 'u-bia')
  })

  test('falha mantém a lista, avisa e deixa tentar a mesma página de novo', () => {
    const falhou = falhar(pedirMais(pagina(semLista(), [ANA, BIA], 3)))
    const d = derivar(falhou)
    assert.deepEqual(ids(falhou), ['u-ana', 'u-bia'])
    assert.equal(d.falhaDaLista, true)
    assert.equal(d.tentarDaLista, false)
    assert.equal(d.temMais, true)
    assert.equal(d.maisDesabilitado, false)
    assert.equal(d.contato, 'Selecione uma pessoa elegível.')
    const outra = pedirMais(falhou)
    assert.equal(outra.pedidoDaLista.pagina, 2)
    assert.equal(derivar(outra).falhaDaLista, false)
    assert.deepEqual(ids(pagina(outra, [CAIO], 3)), ['u-ana', 'u-bia', 'u-caio'])
  })

  test('falha na primeira página oferece "Tentar de novo", não "mostrar mais"', () => {
    const d = derivar(falhar(semLista()))
    assert.equal(d.tentarDaLista, true)
    assert.equal(d.temMais, false)
  })

  test('trocar de área recomeça da primeira página e descarta a que estava a caminho', () => {
    const buscando = pedirMais(pagina(semLista(), [ANA, BIA], 5))
    const outraArea = reducer(buscando, { tipo: ACAO.SELECIONAR_AREA, areaId: 2 })
    assert.equal(outraArea.pedidoDaLista.pagina, 1)
    assert.equal(derivar(outraArea).temMais, false)
    const atrasada = {
      tipo: ACAO.PESSOAS_OK,
      listaId: buscando.pedidoDaLista.id,
      pessoas: [CAIO, DAVI],
      total: 5,
      porPagina: 2,
    }
    assert.equal(reducer(outraArea, atrasada), outraArea)
  })

  test('enquanto salva, não pede mais', () => {
    const escolheu = reducer(pagina(semLista(), [ANA, BIA], 3), {
      tipo: ACAO.SELECIONAR_PESSOA,
      pessoaId: 'u-ana',
    })
    const { depois } = enviando(escolheu, 'salvar')
    assert.equal(derivar(depois).maisDesabilitado, true)
    assert.equal(pedirMais(depois), depois)
  })
})

describe('botões da lista de pessoas e o foco', () => {
  const pessoa = (id) => ({ usuario_id: id, nome_completo: id, areas: [{ id: 1, nome: 'Elétrica' }] })
  const ANA = pessoa('u-ana')
  const BIA = pessoa('u-bia')

  const pagina = (estado, pessoas, total) =>
    reducer(estado, { tipo: ACAO.PESSOAS_OK, listaId: estado.pedidoDaLista.id, pessoas, total, porPagina: 1 })
  const falhar = (estado) =>
    reducer(estado, { tipo: ACAO.PESSOAS_FALHA, listaId: estado.pedidoDaLista.id, status: 503 })
  const pedir = (estado) => reducer(estado, { tipo: ACAO.PEDIR_PESSOAS })
  const listaFalhou = () => falhar(semLista())

  test('"Tentar de novo" continua na tela, indisponível, até a lista chegar', () => {
    const tentando = pedir(listaFalhou())
    assert.equal(derivar(tentando).tentarDaLista, true)
    assert.equal(derivar(tentando).buscandoDeNovo, true)
    assert.equal(derivar(tentando).falhaDaLista, false)
    assert.equal(pedir(tentando), tentando)
  })

  test('na nova falha o botão volta a ficar disponível, com o aviso', () => {
    const vista = derivar(falhar(pedir(listaFalhou())))
    assert.equal(vista.tentarDaLista, true)
    assert.equal(vista.buscandoDeNovo, false)
    assert.equal(vista.falhaDaLista, true)
  })

  test('a primeira leitura da área não mostra "Tentar de novo"', () => {
    assert.equal(derivar(semLista()).tentarDaLista, false)
  })

  test('recuperada a lista, o botão sai e o foco vai para a caixa de pessoas', () => {
    const vista = derivar(pagina(pedir(listaFalhou()), [ANA], 2))
    assert.equal(vista.tentarDaLista, false)
    assert.equal(vista.focarLista.destino, 'pessoa')
  })

  test('recuperada sem ninguém, a caixa fica desabilitada e o foco vai para a área', () => {
    const vista = derivar(pagina(pedir(listaFalhou()), [], 0))
    assert.equal(vista.pessoaDesabilitada, true)
    assert.equal(vista.focarLista.destino, 'area')
  })

  test('na última página, "Mostrar mais pessoas" sai e o foco vai para a lista', () => {
    const vista = derivar(pagina(pedir(pagina(semLista(), [ANA], 2)), [BIA], 2))
    assert.equal(vista.temMais, false)
    assert.equal(vista.focarLista.destino, 'pessoa')
  })

  test('com mais páginas, ou se a página falhar, o foco fica no botão', () => {
    const comMais = () => pagina(semLista(), [ANA], 3)
    const maisUma = derivar(pagina(pedir(comMais()), [BIA], 3))
    assert.equal(maisUma.temMais, true)
    assert.equal(maisUma.focarLista, null)
    const falha = derivar(falhar(pedir(comMais())))
    assert.equal(falha.temMais, true)
    assert.equal(falha.focarLista, null)
  })

  test('uma lista que ninguém pediu pelo botão não move o foco', () => {
    assert.equal(derivar(pagina(semLista(), [ANA], 1)).focarLista, null)
  })
})

describe('leitura dos condomínios', () => {
  const FALHA = { ok: false, status: 503, dados: null }
  const responder = (estado) => reducerDosCondominios(estado, { tipo: ACAO.CONDOMINIOS_RESPONDERAM, resposta: FALHA })
  const falhou = () => responder(condominiosIniciais())
  const tentar = (estado) => reducerDosCondominios(estado, { tipo: ACAO.TENTAR_DE_NOVO })

  test('na nova tentativa a falha continua na tela, e o segundo pedido não sai', () => {
    const outra = tentar(falhou())
    assert.equal(outra.resposta, FALHA)
    assert.equal(outra.tentando, true)
    assert.equal(outra.tentativa, 1)
    assert.equal(tentar(outra), outra)
  })

  test('a resposta encerra a tentativa, e só uma nova falha muda o id do alerta', () => {
    assert.equal(falhou().falhaId, 0)
    const denovo = responder(tentar(falhou()))
    assert.equal(denovo.tentando, false)
    assert.equal(denovo.falhaId, 1)
  })
})
