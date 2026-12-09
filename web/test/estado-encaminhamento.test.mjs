import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import { ACAO, derivar, estadoInicial, reducer } from '../src/encaminhamento/estado.js'
import { acaoDaCarga, acaoDaConclusao, acaoDoEnvio } from '../src/encaminhamento/resultado.js'
import { TEXTOS, linhasDoHistorico, textoDoRegistro, textoDoResponsavelNaFila } from '../src/encaminhamento/textos.js'
import { acaoDasPessoas } from '../src/responsaveis/resultado.js'

const AGORA = new Date('2026-12-07T22:00:00Z')
const AREAS = [
  { id: 1, nome: 'Elétrica', categorias: [{ slug: 'eletrica', nome: 'Elétrica e iluminação' }] },
  { id: 2, nome: 'Hidráulica', categorias: [{ slug: 'hidraulica', nome: 'Vazamentos' }] },
]
const PAULO = { usuario_id: 'u-paulo', nome_completo: 'Paulo', areas: [{ id: 1, nome: 'Elétrica' }] }
const ANA = {
  usuario_id: 'u-ana',
  nome_completo: 'Ana',
  areas: [{ id: 1, nome: 'Elétrica' }, { id: 2, nome: 'Hidráulica' }],
}
const DESIGNACOES = [
  { area: { id: 1 }, responsavel: { usuario_id: 'u-paulo', nome_completo: 'Paulo' } },
  { area: { id: 2 }, responsavel: { usuario_id: 'u-ana', nome_completo: 'Ana' } },
]
const SUGERIDA = {
  estado: 'sugerida',
  sugestao: { slug: 'eletrica', nome: 'Elétrica e iluminação' },
  categoria: null,
}
const CORRIGIDA = {
  estado: 'corrigida',
  sugestao: SUGERIDA.sugestao,
  categoria: { slug: 'hidraulica', nome: 'Vazamentos' },
}
const SEM_ENCAMINHAMENTO = {
  numero: 'AC-0017',
  status: 'registrada',
  classificacao: SUGERIDA,
  responsavel: null,
  encaminhamento: null,
}
const ENCAMINHADA = {
  ...SEM_ENCAMINHAMENTO,
  status: 'em_andamento',
  responsavel: { usuario_id: 'u-paulo', nome_completo: 'Paulo' },
  encaminhamento: {
    autor: { usuario_id: 'u-sergio', nome_completo: 'Sérgio' },
    criado_em: '2026-12-07T21:42:00Z',
  },
}

const ok = (dados) => ({ ok: true, status: 200, dados })
const erro = (status, dados = null) => ({ ok: false, status, dados })

const respostas = (encaminhamento = SEM_ENCAMINHAMENTO) => ({
  encaminhamento: ok(encaminhamento),
  areas: ok({ areas: AREAS }),
  responsaveis: ok({ areas: DESIGNACOES }),
  perfil: ok({ nome_completo: 'Sérgio' }),
})

const carregar = (estado, resposta = respostas()) =>
  reducer(estado, acaoDaCarga(estado.cargaId, resposta))
const receber = (estado, pessoas, total = pessoas.length) =>
  reducer(estado, acaoDasPessoas(estado.pedidoDaLista, ok({ pessoas, total, por_pagina: 100 })))
const pronta = (pessoas = [PAULO, ANA], encaminhamento = SEM_ENCAMINHAMENTO) =>
  receber(carregar(estadoInicial(), respostas(encaminhamento)), pessoas)
const fazer = (estado, tipo, dados = {}) => reducer(estado, { tipo, ...dados })
const escolher = (estado, pessoaId) => fazer(estado, ACAO.SELECIONAR_PESSOA, { pessoaId })
const enviar = (estado) => fazer(estado, ACAO.ENVIAR)
const responder = (estado, resposta) => reducer(estado, acaoDoEnvio(estado.pedido, resposta))
const ver = (estado) => derivar(estado, { condominio: 'Vista', agora: AGORA })

describe('carga do encaminhamento', () => {
  test('começa carregando, com Delegar escolhido', () => {
    const vista = ver(estadoInicial())
    assert.equal(vista.carregando, true)
    assert.equal(vista.acao, 'delegar')
  })

  test('pronta, pede a primeira página com a área da categoria primeiro', () => {
    const estado = carregar(estadoInicial())
    assert.equal(estado.carga, 'pronta')
    assert.deepEqual(estado.pedidoDaLista, { id: 1, areaId: 1, pagina: 1 })
    assert.equal(ver(estado).opcaoVazia, 'Carregando…')
    assert.equal(ver(estado).salvarDesabilitado, true)
  })

  test('sem categoria, pede a lista sem área na frente', () => {
    const aClassificar = { estado: 'a_classificar', sugestao: null, categoria: null }
    const estado = carregar(
      estadoInicial(),
      respostas({ ...SEM_ENCAMINHAMENTO, classificacao: aClassificar }),
    )
    assert.equal(estado.pedidoDaLista.areaId, null)
    assert.equal(ver(estado).rotuloDaClassificacao, 'A classificar')
  })

  for (const [status, campo] of [
    [401, 'semSessao'],
    [403, 'naoEncontrada'],
    [404, 'naoEncontrada'],
    [503, 'falha'],
    [0, 'falha'],
  ]) {
    test(`status ${status} no encaminhamento leva a ${campo}`, () => {
      const estado = carregar(estadoInicial(), { ...respostas(), encaminhamento: erro(status) })
      assert.equal(ver(estado)[campo], true)
    })
  }

  for (const leitura of ['areas', 'responsaveis', 'perfil']) {
    test(`falha em ${leitura} é falha de consulta`, () => {
      const estado = carregar(estadoInicial(), { ...respostas(), [leitura]: erro(503) })
      assert.equal(ver(estado).falha, true)
    })

    test(`sessão vencida em ${leitura} leva ao login`, () => {
      const estado = carregar(estadoInicial(), { ...respostas(), [leitura]: erro(401) })
      assert.equal(ver(estado).semSessao, true)
    })
  }

  test('ao abrir uma ocorrência já encaminhada, o foco não é movido', () => {
    const estado = carregar(estadoInicial(), respostas(ENCAMINHADA))
    assert.equal(ver(estado).focarResultado, false)
  })

  test('tentar de novo faz outra leitura, e a antiga é descartada', () => {
    const falha = carregar(estadoInicial(), { ...respostas(), areas: erro(503) })
    const novo = fazer(falha, ACAO.TENTAR_DE_NOVO)
    assert.equal(novo.cargaId, 1)
    assert.equal(reducer(novo, acaoDaCarga(0, respostas())), novo)
  })

  const falhou = () => carregar(estadoInicial(), { ...respostas(), areas: erro(503) })

  test('enquanto tenta de novo, a falha e o botão continuam na tela', () => {
    const tentando = fazer(falhou(), ACAO.TENTAR_DE_NOVO)
    assert.equal(ver(tentando).falha, true)
    assert.equal(ver(tentando).carregando, false)
    assert.equal(ver(tentando).tentando, true)
    assert.equal(fazer(tentando, ACAO.TENTAR_DE_NOVO), tentando)
    const outraVez = carregar(tentando, { ...respostas(), areas: erro(503) })
    assert.equal(ver(outraVez).falha, true)
    assert.equal(ver(outraVez).tentando, false)
  })

  test('recuperada a carga, o foco vai para o conteúdo que entrou', () => {
    for (const encaminhamento of [SEM_ENCAMINHAMENTO, ENCAMINHADA]) {
      const estado = carregar(fazer(falhou(), ACAO.TENTAR_DE_NOVO), respostas(encaminhamento))
      assert.equal(ver(estado).focarResultado, true)
    }
  })
})

describe('falhas da seção', () => {
  const semAreas = { ...respostas(), areas: erro(503) }
  const falhou = () => carregar(estadoInicial(), semAreas)
  const tentarOutraVez = (estado) => carregar(fazer(estado, ACAO.TENTAR_DE_NOVO), semAreas)
  const conflito = () => responder(enviar(pronta()), erro(409, { error: 'responsavel_alterado' }))

  test('a falha ao abrir a seção não puxa o foco', () => {
    assert.equal(ver(falhou()).falhaId, 0)
  })

  test('cada nova falha tem outro identificador, que não muda durante a tentativa', () => {
    const segunda = tentarOutraVez(falhou())
    const terceira = tentarOutraVez(segunda)
    assert.deepEqual([segunda, terceira].map((estado) => ver(estado).falhaId), [1, 2])
    assert.equal(ver(fazer(segunda, ACAO.TENTAR_DE_NOVO)).falhaId, 1)
  })

  test('releitura que falha depois do conflito leva o foco ao "Tentar novamente"', () => {
    const estado = carregar(conflito(), semAreas)
    assert.equal(ver(estado).falha, true)
    assert.ok(ver(estado).falhaId)
  })

  test('recuperada pelo botão, o foco vai para o conteúdo', () => {
    const falha = carregar(conflito(), semAreas)
    const estado = carregar(fazer(falha, ACAO.TENTAR_DE_NOVO), respostas(ENCAMINHADA))
    assert.equal(ver(estado).focarResultado, true)
  })
})

describe('botões da lista de pessoas', () => {
  const falhar = (estado) => reducer(estado, acaoDasPessoas(estado.pedidoDaLista, erro(503)))
  const pedir = (estado) => fazer(estado, ACAO.PEDIR_PESSOAS)
  const semLista = () => falhar(carregar(estadoInicial()))
  const comMais = () => receber(carregar(estadoInicial()), [PAULO], 101)

  test('"Tentar novamente" continua na tela, indisponível, até a lista chegar', () => {
    const tentando = pedir(semLista())
    assert.equal(ver(tentando).tentarDaLista, true)
    assert.equal(ver(tentando).buscandoDeNovo, true)
    assert.equal(ver(tentando).falhaDaLista, false)
    assert.equal(pedir(tentando), tentando)
    const outraVez = falhar(tentando)
    assert.equal(ver(outraVez).tentarDaLista, true)
    assert.equal(ver(outraVez).buscandoDeNovo, false)
    assert.equal(ver(outraVez).falhaDaLista, true)
  })

  test('a primeira leitura da lista não mostra "Tentar novamente"', () => {
    assert.equal(ver(carregar(estadoInicial())).tentarDaLista, false)
  })

  test('recuperada a lista, o foco vai para ela', () => {
    const estado = receber(pedir(semLista()), [PAULO, ANA])
    assert.equal(ver(estado).tentarDaLista, false)
    assert.ok(ver(estado).focarLista)
  })

  test('na última página, "Mostrar mais pessoas" sai e o foco vai para a lista', () => {
    const estado = receber(pedir(comMais()), [ANA], 101)
    assert.equal(ver(estado).temMais, false)
    assert.ok(ver(estado).focarLista)
  })

  test('com mais páginas, ou se a página falhar, o foco fica no botão', () => {
    const maisUma = receber(pedir(comMais()), [ANA], 201)
    assert.equal(ver(maisUma).temMais, true)
    assert.equal(ver(maisUma).focarLista, null)
    const falha = falhar(pedir(comMais()))
    assert.equal(ver(falha).temMais, true)
    assert.equal(ver(falha).focarLista, null)
  })

  test('uma lista que ninguém pediu pelo botão não move o foco', () => {
    assert.equal(ver(pronta()).focarLista, null)
  })
})

describe('lista do Delegar', () => {
  test('cada opção traz o nome e as áreas da pessoa', () => {
    assert.deepEqual(ver(pronta()).opcoes, [
      { id: 'u-paulo', texto: 'Paulo · Elétrica' },
      { id: 'u-ana', texto: 'Ana · Elétrica, Hidráulica' },
    ])
  })

  test('a pessoa sugerida vem selecionada, com a dica', () => {
    const vista = ver(pronta())
    assert.equal(vista.pessoaId, 'u-paulo')
    assert.equal(vista.dica, 'Sugestão de Elétrica para o Vista.')
    assert.equal(vista.salvarDesabilitado, false)
  })

  test('sem sugestão, a pessoa escolhe', () => {
    const vista = ver(pronta([ANA]))
    assert.equal(vista.pessoaId, '')
    assert.equal(vista.opcaoVazia, 'Selecione uma pessoa')
    assert.equal(vista.dica, 'Escolha uma pessoa elegível do Vista.')
    assert.equal(vista.salvarDesabilitado, true)
  })

  test('ao escolher outra pessoa, a dica deixa de falar da sugestão', () => {
    assert.equal(ver(escolher(pronta(), 'u-ana')).dica, 'Escolha uma pessoa elegível do Vista.')
  })

  test('lista vazia desabilita Delegar e deixa Assumir escolhido', () => {
    const vista = ver(pronta([]))
    assert.equal(vista.delegarDesabilitado, true)
    assert.equal(vista.acao, 'assumir')
    assert.equal(vista.dica, 'Nenhuma pessoa elegível neste condomínio.')
    assert.equal(vista.salvarDesabilitado, false)
  })

  test('com mais pessoas, pede a página seguinte e junta sem repetir', () => {
    let estado = receber(carregar(estadoInicial()), [PAULO], 101)
    assert.equal(ver(estado).temMais, true)
    estado = fazer(estado, ACAO.PEDIR_PESSOAS)
    assert.equal(estado.pedidoDaLista.pagina, 2)
    assert.equal(ver(estado).buscandoMais, true)
    estado = receber(estado, [PAULO, ANA], 101)
    assert.deepEqual(ver(estado).opcoes.map((opcao) => opcao.id), ['u-paulo', 'u-ana'])
    assert.equal(ver(estado).temMais, false)
  })

  test('falha na primeira página permite tentar de novo, e Assumir continua', () => {
    const lendo = carregar(estadoInicial())
    const estado = reducer(lendo, acaoDasPessoas(lendo.pedidoDaLista, erro(503)))
    assert.equal(ver(estado).falhaDaLista, true)
    assert.equal(ver(estado).salvarDesabilitado, true)
    assert.equal(ver(fazer(estado, ACAO.ESCOLHER_ACAO, { acao: 'assumir' })).salvarDesabilitado, false)
    assert.equal(fazer(estado, ACAO.PEDIR_PESSOAS).pedidoDaLista.pagina, 1)
  })
})

describe('troca de categoria no detalhe', () => {
  const trocar = (estado) => fazer(estado, ACAO.CATEGORIA_SALVA, { classificacao: CORRIGIDA })

  test('relê a lista com a área nova e seleciona a nova sugestão', () => {
    let estado = trocar(pronta())
    assert.equal(estado.pedidoDaLista.areaId, 2)
    assert.equal(ver(estado).rotuloDaClassificacao, 'Categoria corrigida pelo síndico')
    estado = receber(estado, [ANA, PAULO])
    assert.equal(ver(estado).pessoaId, 'u-ana')
    assert.equal(ver(estado).dica, 'Sugestão de Hidráulica para o Vista.')
  })

  test('quem o síndico escolheu à mão continua escolhido', () => {
    let estado = trocar(escolher(pronta(), 'u-paulo'))
    estado = receber(estado, [ANA], 101)
    assert.equal(ver(estado).pessoaId, 'u-paulo')
    assert.ok(ver(estado).opcoes.some((opcao) => opcao.id === 'u-paulo'))
  })

  test('confirmar a mesma categoria não relê a lista', () => {
    const confirmada = { estado: 'confirmada', sugestao: SUGERIDA.sugestao, categoria: SUGERIDA.sugestao }
    const estado = fazer(pronta(), ACAO.CATEGORIA_SALVA, { classificacao: confirmada })
    assert.equal(estado.pedidoDaLista, null)
    assert.equal(ver(estado).rotuloDaClassificacao, 'Categoria confirmada')
  })

  test('não grava o encaminhamento', () => {
    assert.equal(trocar(pronta()).pedido, null)
  })
})

describe('salvar', () => {
  test('delegar manda a pessoa escolhida', () => {
    assert.deepEqual(enviar(pronta()).pedido.corpo, { acao: 'delegar', usuario_id: 'u-paulo' })
  })

  test('assumir manda só a ação', () => {
    const estado = enviar(fazer(pronta(), ACAO.ESCOLHER_ACAO, { acao: 'assumir' }))
    assert.deepEqual(estado.pedido.corpo, { acao: 'assumir' })
  })

  test('antes de assumir mostra quem será o responsável', () => {
    assert.equal(ver(pronta()).quemAssume, 'Sérgio · Síndico do Vista')
  })

  test('sem nome no perfil, fica só o papel', () => {
    const estado = carregar(estadoInicial(), { ...respostas(), perfil: ok({ nome_completo: null }) })
    assert.equal(ver(estado).quemAssume, 'Síndico do Vista')
  })

  test('um envio por vez', () => {
    const enviando = enviar(pronta())
    assert.equal(enviar(enviando), enviando)
    assert.equal(escolher(enviando, 'u-ana'), enviando)
  })

  test('durante o envio o botão continua focável, só marcado como indisponível', () => {
    const vista = ver(enviar(pronta()))
    assert.equal(vista.salvarDesabilitado, false)
    assert.equal(vista.salvarIndisponivel, true)
  })

  test('antes de enviar, sem pessoa escolhida, o botão fica desabilitado', () => {
    const vista = ver(pronta([ANA]))
    assert.equal(vista.salvarDesabilitado, true)
    assert.equal(vista.salvarIndisponivel, false)
  })

  test('sucesso mostra o responsável, o status novo e a linha, sem ações', () => {
    const estado = responder(enviar(pronta()), ok({ ...ENCAMINHADA, alterado: true }))
    const vista = ver(estado)
    assert.equal(vista.status, 'em_andamento')
    assert.equal(vista.responsavelAtual, 'Paulo')
    assert.deepEqual(vista.encaminhamento, {
      titulo: 'Encaminhada para Paulo',
      autoria: 'Sérgio · Hoje, 18:42',
    })
    assert.equal(vista.podeEncaminhar, false)
    assert.equal(vista.focarResultado, true)
  })

  test('resposta de pedido antigo é descartada', () => {
    const enviando = enviar(pronta())
    const antiga = acaoDoEnvio({ ...enviando.pedido, id: 99 }, ok(ENCAMINHADA))
    assert.equal(reducer(enviando, antiga), enviando)
  })

  for (const [nome, resposta] of [
    ['503', erro(503, { error: 'falha_gravacao' })],
    ['sem resposta', erro(0)],
    ['200 sem o encaminhamento', ok({})],
  ]) {
    test(`falha (${nome}) preserva a escolha`, () => {
      const estado = responder(enviar(escolher(pronta(), 'u-ana')), resposta)
      assert.equal(ver(estado).pessoaId, 'u-ana')
      assert.equal(ver(estado).salvarDesabilitado, false)
      assert.equal(ver(estado).salvarIndisponivel, false)
      assert.equal(ver(estado).pessoaInvalida, false)
      assert.deepEqual(ver(estado).aviso, {
        tipo: 'erro',
        texto: 'Não foi possível salvar. Sua seleção foi mantida. Tente novamente.',
      })
    })
  }

  const recusa = erro(400, {
    error: 'dados_invalidos',
    campos: { usuario_id: 'Escolha uma pessoa elegível neste condomínio.' },
  })
  const recusada = () => responder(enviar(pronta()), recusa)
  const semNinguemEscolhido = (estado) => {
    assert.equal(ver(estado).acao, 'delegar')
    assert.equal(ver(estado).pessoaId, '')
    assert.equal(enviar(estado), estado)
  }

  test('pessoa indisponível: mostra a mensagem da API, relê a lista e mantém a ação', () => {
    const estado = responder(enviar(pronta()), recusa)
    assert.equal(ver(estado).acao, 'delegar')
    assert.equal(ver(estado).pessoaId, '')
    assert.equal(estado.pedidoDaLista.pagina, 1)
    assert.equal(ver(estado).aviso.texto, 'Escolha uma pessoa elegível neste condomínio.')
    // O foco está no botão: ele não pode ser desabilitado enquanto ninguém é escolhido.
    assert.equal(ver(estado).salvarDesabilitado, false)
    assert.equal(ver(estado).salvarIndisponivel, true)
    assert.equal(enviar(estado), estado)
  })

  test('pessoa indisponível: a lista relida não traz ninguém pré-selecionado', () => {
    const estado = receber(recusada(), [PAULO, ANA])
    semNinguemEscolhido(estado)
    assert.equal(ver(estado).dica, 'Escolha uma pessoa elegível do Vista.')
    assert.equal(ver(estado).salvarDesabilitado, false)
    assert.equal(ver(estado).salvarIndisponivel, true)
  })

  test('pessoa indisponível: a sugestão não volta ao trocar a categoria ou a ação', () => {
    let estado = receber(recusada(), [PAULO, ANA])
    estado = fazer(estado, ACAO.CATEGORIA_SALVA, { classificacao: CORRIGIDA })
    semNinguemEscolhido(receber(estado, [ANA, PAULO]))
    estado = fazer(estado, ACAO.ESCOLHER_ACAO, { acao: 'assumir' })
    semNinguemEscolhido(fazer(estado, ACAO.ESCOLHER_ACAO, { acao: 'delegar' }))
  })

  test('pessoa indisponível: nem depois de a releitura falhar e ser repetida', () => {
    const lendo = recusada()
    let estado = reducer(lendo, acaoDasPessoas(lendo.pedidoDaLista, erro(503)))
    estado = fazer(estado, ACAO.PEDIR_PESSOAS)
    semNinguemEscolhido(receber(estado, [PAULO, ANA]))
  })

  test('pessoa indisponível: a caixa fica inválida até o síndico escolher, e então ele salva', () => {
    assert.equal(ver(recusada()).pessoaInvalida, true)
    let estado = receber(recusada(), [PAULO, ANA])
    assert.equal(ver(estado).pessoaInvalida, true)
    estado = escolher(estado, 'u-ana')
    assert.equal(ver(estado).pessoaInvalida, false)
    assert.deepEqual(enviar(estado).pedido.corpo, { acao: 'delegar', usuario_id: 'u-ana' })
  })

  test('conflito: avisa, lê de novo e mostra o responsável que ficou', () => {
    let estado = responder(enviar(pronta()), erro(409, { error: 'responsavel_alterado' }))
    assert.equal(estado.cargaId, 1)
    assert.equal(ver(estado).salvarDesabilitado, false)
    assert.equal(ver(estado).salvarIndisponivel, true)
    assert.equal(enviar(estado), estado)
    estado = carregar(estado, respostas(ENCAMINHADA))
    // O botão deixa de existir: o foco vai para o resultado.
    assert.equal(ver(estado).focarResultado, true)
    assert.equal(ver(estado).responsavelAtual, 'Paulo')
    assert.equal(ver(estado).podeEncaminhar, false)
    assert.equal(
      ver(estado).aviso.texto,
      'O responsável desta ocorrência foi alterado por outra pessoa. A tela foi atualizada; confira antes de continuar.',
    )
  })

  for (const [status, campo] of [
    [401, 'semSessao'],
    [403, 'naoEncontrada'],
    [404, 'naoEncontrada'],
  ]) {
    test(`status ${status} ao salvar leva a ${campo}`, () => {
      assert.equal(ver(responder(enviar(pronta()), erro(status)))[campo], true)
    })
  }
})

describe('com responsável ou resolvida', () => {
  const lida = (encaminhamento) => carregar(estadoInicial(), respostas(encaminhamento))

  test('sem encaminhamento, o responsável ainda não foi atribuído', () => {
    assert.equal(ver(pronta()).responsavelAtual, 'Ainda não atribuído')
    assert.equal(ver(pronta()).encaminhamento, null)
  })

  for (const [nome, encaminhamento] of [
    ['com responsável', ENCAMINHADA],
    ['resolvida sem responsável', { ...SEM_ENCAMINHAMENTO, status: 'resolvida' }],
  ]) {
    test(`${nome}: não há ações nem lista`, () => {
      const estado = lida(encaminhamento)
      assert.equal(ver(estado).podeEncaminhar, false)
      assert.equal(estado.pedidoDaLista, null)
      assert.equal(enviar(estado), estado)
    })
  }

  test('em atendimento sem responsável ainda pode ser encaminhada', () => {
    assert.equal(ver(lida({ ...SEM_ENCAMINHAMENTO, status: 'em_andamento' })).podeEncaminhar, true)
  })

  test('quem assumiu aparece como autor', () => {
    const assumida = {
      ...ENCAMINHADA,
      responsavel: { usuario_id: 'u-sergio', nome_completo: 'Sérgio' },
    }
    assert.equal(ver(lida(assumida)).encaminhamento.titulo, 'Sérgio assumiu o atendimento')
  })

  test('responsável e autor sem nome', () => {
    const semNomes = {
      ...ENCAMINHADA,
      responsavel: { usuario_id: 'u-x', nome_completo: null },
      encaminhamento: { autor: null, criado_em: '2026-12-07T21:42:00Z' },
    }
    const vista = ver(lida(semNomes))
    assert.equal(vista.responsavelAtual, 'Responsável sem nome cadastrado')
    assert.deepEqual(vista.encaminhamento, { titulo: null, autoria: 'Hoje, 18:42' })
  })
})

describe('textos fora da seção de ações', () => {
  test('registro com quem registrou e a data', () => {
    const ocorrencia = { registrado_por: { nome_completo: 'Marina' }, criado_em: '2026-12-07T21:42:00Z' }
    assert.equal(textoDoRegistro(ocorrencia, AGORA), 'Marina · Hoje, 18:42')
  })

  for (const registradoPor of [null, undefined, { nome_completo: null }]) {
    test(`registro sem nome (${JSON.stringify(registradoPor)}) mostra só a data`, () => {
      const ocorrencia = { registrado_por: registradoPor, criado_em: '2026-12-07T21:42:00Z' }
      assert.equal(textoDoRegistro(ocorrencia, AGORA), 'Hoje, 18:42')
    })
  }

  for (const [nome, responsavel, texto] of [
    ['com nome', { nome_completo: 'Paulo' }, 'Responsável: Paulo'],
    ['sem nome', { nome_completo: null }, 'Responsável sem nome cadastrado'],
    ['sem encaminhamento', null, null],
    ['para o morador', undefined, null],
  ]) {
    test(`na fila, ${nome}`, () => {
      assert.equal(textoDoResponsavelNaFila(responsavel), texto)
    })
  }
})

// ORB-132: concluir pelo detalhe.
const CONCLUSAO = { nota: 'Lâmpada trocada.', autor: { usuario_id: 'u-sergio', nome_completo: 'Sérgio' }, criado_em: '2026-12-07T21:55:00Z' }
const HISTORICO = [
  { tipo: 'registro', autor: { usuario_id: 'u-m', nome_completo: 'Marina' }, criado_em: '2026-12-07T21:00:00Z' },
  { tipo: 'encaminhamento', autor: { usuario_id: 'u-sergio', nome_completo: 'Sérgio' }, responsavel: { usuario_id: 'u-paulo', nome_completo: 'Paulo' }, criado_em: '2026-12-07T21:42:00Z' },
  { tipo: 'conclusao', ...CONCLUSAO },
]

describe('conclusão', () => {
  const escrever = (estado, nota) => fazer(estado, ACAO.ESCREVER_NOTA, { nota })
  const concluir = (estado) => fazer(estado, ACAO.CONCLUIR)
  const voltou = (estado, resposta) => reducer(estado, acaoDaConclusao(estado.pedido, resposta))
  const enviando = () => concluir(escrever(pronta(), '  Lâmpada trocada.  '))

  test('pode concluir enquanto não estiver resolvida, com ou sem responsável', () => {
    assert.equal(ver(pronta()).podeConcluir, true)
    assert.equal(ver(carregar(estadoInicial(), respostas(ENCAMINHADA))).podeConcluir, true)
    const resolvida = carregar(estadoInicial(), respostas({ ...ENCAMINHADA, status: 'resolvida' }))
    assert.equal(ver(resolvida).podeConcluir, false)
  })

  test('nota vazia ou só com espaços não é enviada e avisa no campo', () => {
    const estado = concluir(escrever(pronta(), '   '))
    assert.equal(estado.pedido, null)
    assert.equal(ver(estado).erroDaNota, TEXTOS.notaVazia)
    assert.equal(ver(escrever(estado, 'a')).erroDaNota, '')
  })

  test('um clique envia a nota sem os espaços das pontas, e o segundo não repete', () => {
    const estado = enviando()
    assert.deepEqual(estado.pedido.corpo, { nota: 'Lâmpada trocada.' })
    assert.equal(concluir(estado), estado)
    assert.equal(enviar(estado), estado)
    assert.equal(ver(estado).concluindo, true)
    assert.equal(ver(estado).salvando, false)
  })

  test('confirmada pela API: resolvida, com a solução e o histórico, e o foco neles', () => {
    const estado = voltou(enviando(), ok({ numero: 'AC-0017', status: 'resolvida', conclusao: CONCLUSAO, historico: HISTORICO }))
    const vista = ver(estado)
    assert.equal(vista.status, 'resolvida')
    assert.equal(vista.podeConcluir, false)
    assert.equal(vista.podeEncaminhar, false)
    assert.deepEqual(estado.fim, { conclusao: CONCLUSAO, historico: HISTORICO })
    assert.equal(vista.focarResultado, true)
  })

  test('falha mantém a nota para tentar de novo', () => {
    for (const status of [0, 503]) {
      const estado = voltou(enviando(), erro(status))
      assert.equal(estado.nota, '  Lâmpada trocada.  ')
      assert.equal(ver(estado).falhaDaConclusao, TEXTOS.falhaAoConcluir)
      assert.notEqual(concluir(estado).pedido, null)
    }
  })

  test('400 da nota aparece no campo', () => {
    const estado = voltou(enviando(), erro(400, { error: 'dados_invalidos', campos: { nota: 'Use no máximo 1000 caracteres.' } }))
    assert.equal(ver(estado).erroDaNota, 'Use no máximo 1000 caracteres.')
  })

  test('409: já concluída, relê e avisa', () => {
    const estado = voltou(enviando(), erro(409, { error: 'ocorrencia_concluida' }))
    assert.equal(estado.cargaId, 1)
    assert.equal(estado.recarregando, true)
    assert.equal(ver(estado).aviso.texto, TEXTOS.jaConcluida)
  })

  test('sem sessão leva ao login, e sem acesso é não encontrada', () => {
    assert.equal(voltou(enviando(), erro(401)).carga, 'sem_sessao')
    assert.equal(voltou(enviando(), erro(404)).carga, 'nao_encontrada')
  })

  test('a leitura de uma resolvida traz a solução e o histórico', () => {
    const resposta = { ...respostas({ ...ENCAMINHADA, status: 'resolvida' }), detalhe: ok({ conclusao: CONCLUSAO, historico: HISTORICO }) }
    assert.deepEqual(carregar(estadoInicial(), resposta).fim, { conclusao: CONCLUSAO, historico: HISTORICO })
  })

  test('se a releitura do detalhe falhar, a carga falha', () => {
    const resposta = { ...respostas({ ...ENCAMINHADA, status: 'resolvida' }), detalhe: erro(503) }
    assert.equal(carregar(estadoInicial(), resposta).carga, 'falha')
  })
})

describe('histórico', () => {
  test('do mais novo para o mais antigo, com autor e data', () => {
    assert.deepEqual(linhasDoHistorico(HISTORICO, 'Hall', AGORA), [
      { titulo: 'Concluída por Sérgio', detalhe: 'Hoje, 18:55' },
      { titulo: 'Encaminhada para Paulo', detalhe: 'Hoje, 18:42 · por Sérgio' },
      { titulo: 'Registrada por Marina', detalhe: 'Hoje, 18:00 · Hall' },
    ])
  })

  test('quem assumiu, e eventos sem autor', () => {
    const quem = { usuario_id: 'u-sergio', nome_completo: 'Sérgio' }
    assert.deepEqual(
      linhasDoHistorico([
        { tipo: 'registro', autor: null, criado_em: '2026-12-07T21:00:00Z' },
        { tipo: 'encaminhamento', autor: quem, responsavel: quem, criado_em: '2026-12-07T21:42:00Z' },
      ], 'Hall', AGORA),
      [
        { titulo: 'Assumida por Sérgio', detalhe: 'Hoje, 18:42' },
        { titulo: 'Registrada', detalhe: 'Hoje, 18:00 · Hall' },
      ],
    )
  })
})
