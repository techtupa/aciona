import { haMais, juntarPagina } from './paginas.js'
import { rotuloDoResponsavel, TEXTOS, textoDeContato } from './textos.js'

// Estado da tela de responsáveis de um condomínio. Tudo aqui é puro: a página faz as chamadas
// à API e conta o que aconteceu por ações.
//
// - `cargaId` identifica a leitura (GET responsáveis + total de pessoas elegíveis). A página lê de novo
//   sempre que ele muda, e a resposta de uma leitura antiga é descartada.
// - `pedidoDaLista` é a leitura em andamento das pessoas que atendem a área, ou null. A página busca
//   sempre que ele muda, e a resposta de outro pedido é descartada.
// - `pedido.id` identifica o envio em andamento, e a resposta de outro pedido é descartada.
// Um condomínio por estado: a página monta um reducer novo (key) ao trocar de condomínio.
export const ACAO = {
  CARREGAR_OK: 'carregar_ok',
  CARREGAR_FALHA: 'carregar_falha',
  TENTAR_DE_NOVO: 'tentar_de_novo',
  PEDIR_PESSOAS: 'pedir_pessoas',
  PESSOAS_OK: 'pessoas_ok',
  PESSOAS_FALHA: 'pessoas_falha',
  SELECIONAR_AREA: 'selecionar_area',
  SELECIONAR_PESSOA: 'selecionar_pessoa',
  ENVIAR: 'enviar',
  ENVIO_OK: 'envio_ok',
  ENVIO_FALHA: 'envio_falha',
  LEITURA_RESPONDEU: 'leitura_respondeu',
}

export function estadoInicial(condominioId) {
  return {
    condominioId,
    carga: 'carregando', // 'carregando' | 'pronta' | 'falha'
    cargaId: 0,
    recarregando: false,
    tentando: false, // outra leitura depois da falha, com o botão ainda na tela
    falhaId: 0, // a leitura que falhou por último; acima de zero, é nova tentativa ou releitura
    ultimoPedido: 0,
    areas: [],
    temElegivel: false, // há alguma pessoa elegível no condomínio, em qualquer área
    pessoas: [], // as que atendem a área selecionada
    pagina: 0, // última página carregada delas
    temMais: false,
    falhaNaLista: false,
    pedidoDaLista: null,
    ultimaLista: 0,
    focarLista: null, // saiu da tela o botão que tinha o foco: { id do pedido ou da leitura, destino }
    areaId: null,
    pessoaId: '',
    salvando: false,
    pedido: null,
    aviso: null, // { tipo: 'info' | 'sucesso' | 'erro', texto }
    status: null,
  }
}

function areaDe(estado, areaId = estado.areaId) {
  return estado.areas.find((item) => item.area.id === areaId)
}

function opcoesDaArea(estado) {
  return estado.pessoas.map((pessoa) => ({ id: pessoa.usuario_id, nome: pessoa.nome_completo }))
}

function pessoaEscolhida(estado) {
  return opcoesDaArea(estado).some((opcao) => opcao.id === estado.pessoaId)
}

// `peloBotao`: pedida em "Mostrar mais pessoas" ou "Tentar novamente".
function pedirPessoas(estado, pagina = estado.pagina + 1, peloBotao = false) {
  const id = estado.ultimaLista + 1
  const pedidoDaLista = { id, areaId: estado.areaId, pagina, ...(peloBotao && { peloBotao }) }
  return { ...estado, ultimaLista: id, pedidoDaLista, falhaNaLista: false }
}

// Seleciona a área, esvazia a lista anterior e pede a dela.
function abrirArea(estado, areaId) {
  const vazia = {
    ...estado,
    areaId,
    pessoaId: '',
    pessoas: [],
    pagina: 0,
    temMais: false,
    falhaNaLista: false,
    pedidoDaLista: null,
  }
  return areaId === null ? vazia : pedirPessoas(vazia)
}

// Depois do 409, `recarregando` só termina quando a lista da área também chega. Até lá a lista anterior
// continua na tela, desabilitada, e a primeira página é lida de novo.
function aoCarregar(estado, { cargaId, areas, temElegivel }) {
  if (cargaId !== estado.cargaId) return estado
  const areaId = areas.some((item) => item.area.id === estado.areaId)
    ? estado.areaId
    : (areas[0]?.area.id ?? null)
  const lido = {
    ...estado,
    carga: 'pronta',
    recarregando: estado.recarregando && areaId !== null,
    tentando: false,
    // O botão da nova tentativa sai junto com a falha.
    focarLista: estado.tentando ? { id: cargaId, destino: 'area' } : estado.focarLista,
    status: null,
    areas,
    temElegivel,
  }
  const relendo = lido.recarregando && areaId === estado.areaId
  return relendo ? pedirPessoas(lido, 1) : abrirArea(lido, areaId)
}

// A primeira página substitui a lista e a escolha; as seguintes se juntam a elas. Se nada foi escolhido e a
// página trouxe quem já responde pela área, essa pessoa fica selecionada.
function aoReceberPessoas(estado, { listaId, pessoas, total, porPagina }) {
  if (estado.pedidoDaLista?.id !== listaId) return estado
  const { pagina } = estado.pedidoDaLista
  const anteriores = pagina === 1 ? [] : estado.pessoas
  const escolha = pagina === 1 ? '' : estado.pessoaId
  const juntas = juntarPagina(anteriores, pessoas)
  const vigente = areaDe(estado)?.responsavel?.usuario_id
  const veioVigente = pessoas.some((pessoa) => pessoa.usuario_id === vigente)
  return {
    ...estado,
    recarregando: false,
    pedidoDaLista: null,
    pessoas: juntas,
    pagina,
    temMais: haMais({ total, porPagina, pagina, carregadas: juntas.length, recebidas: pessoas.length }),
    pessoaId: escolha || (veioVigente ? vigente : ''),
  }
}

// Se falhar a primeira página, não sobra lista: depois do 409, a anterior não pode servir para salvar.
function aoFalharPessoas(estado, { listaId, status }) {
  if (estado.pedidoDaLista?.id !== listaId) return estado
  const semLista = estado.pedidoDaLista.pagina === 1 ? { pessoas: [], pessoaId: '', pagina: 0, temMais: false } : {}
  return { ...estado, ...semLista, recarregando: false, pedidoDaLista: null, falhaNaLista: true, status }
}

function aoFalharCarga(estado, { cargaId, status }) {
  if (cargaId !== estado.cargaId) return estado
  return { ...estado, carga: 'falha', recarregando: false, tentando: false, falhaId: cargaId, status }
}

function aoTentarDeNovo(estado) {
  if (estado.tentando) return estado
  return {
    ...estado,
    tentando: true,
    cargaId: estado.cargaId + 1,
    pedidoDaLista: null,
    aviso: null,
    status: null,
  }
}

function podeMexer(estado) {
  return estado.carga === 'pronta' && !estado.salvando && !estado.recarregando
}

function aoSelecionarArea(estado, { areaId }) {
  const id = Number(areaId)
  if (!podeMexer(estado) || !areaDe(estado, id)) return estado
  return abrirArea({ ...estado, aviso: null }, id)
}

// Pede a página que falta: a seguinte, ou a que falhou.
function aoPedirPessoas(estado) {
  if (!podeMexer(estado) || estado.pedidoDaLista) return estado
  if (!estado.falhaNaLista && !estado.temMais) return estado
  return pedirPessoas(estado, estado.pagina + 1, true)
}

// O botão sai quando a primeira página chega ou quando não há mais o que mostrar; aí o foco vai para a caixa
// de pessoas ou, se ela ficar vazia e desabilitada, para a da área.
function aoReceberEFocar(estado, acao) {
  const novo = aoReceberPessoas(estado, acao)
  if (novo === estado) return estado
  const { id, pagina, peloBotao } = estado.pedidoDaLista
  const saiu = peloBotao && (pagina === 1 || !novo.temMais)
  const destino = novo.pessoas.length ? 'pessoa' : 'area'
  return { ...novo, focarLista: saiu ? { id, destino } : null }
}

function aoSelecionarPessoa(estado, { pessoaId }) {
  if (!podeMexer(estado)) return estado
  return { ...estado, pessoaId, aviso: null }
}

function aoEnviar(estado, { envio }) {
  if (!podeMexer(estado)) return estado
  const atual = areaDe(estado)?.responsavel
  const id = estado.ultimoPedido + 1
  const base = { id, envio, condominioId: estado.condominioId, areaId: estado.areaId }

  let pedido
  if (envio === 'salvar') {
    if (!pessoaEscolhida(estado)) return estado
    pedido = { ...base, usuarioId: estado.pessoaId, designacaoAtualId: atual?.designacao_id ?? null }
  } else if (envio === 'remover') {
    if (!atual) return estado
    pedido = { ...base, designacaoId: atual.designacao_id }
  } else {
    return estado
  }

  return {
    ...estado,
    salvando: true,
    pedido,
    ultimoPedido: id,
    aviso: { tipo: 'info', texto: TEXTOS.salvando },
  }
}

function aoConfirmar(estado, { pedidoId, responsavel }) {
  if (estado.pedido?.id !== pedidoId) return estado
  const { envio, areaId } = estado.pedido
  return {
    ...estado,
    salvando: false,
    pedido: null,
    areas: estado.areas.map((item) => (item.area.id === areaId ? { ...item, responsavel } : item)),
    pessoaId: envio === 'remover' ? '' : estado.pessoaId,
    aviso: { tipo: 'sucesso', texto: envio === 'remover' ? TEXTOS.removido : TEXTOS.salvo },
  }
}

function aoFalharEnvio(estado, { pedidoId, status, dados }) {
  if (estado.pedido?.id !== pedidoId) return estado
  const encerrado = { ...estado, salvando: false, pedido: null, status }

  // Outra pessoa mudou a área: lê tudo de novo e deixa o síndico conferir antes de salvar.
  if (status === 409 && dados?.error === 'responsavel_alterado') {
    return {
      ...encerrado,
      cargaId: estado.cargaId + 1,
      recarregando: true,
      pedidoDaLista: null,
      aviso: { tipo: 'erro', texto: TEXTOS.responsavelAlterado },
    }
  }
  // Qualquer outra falha preserva a seleção e as áreas como estavam.
  return { ...encerrado, aviso: { tipo: 'erro', texto: TEXTOS.falhaAoSalvar } }
}

const TRATAMENTO = {
  [ACAO.CARREGAR_OK]: aoCarregar,
  [ACAO.CARREGAR_FALHA]: aoFalharCarga,
  [ACAO.TENTAR_DE_NOVO]: aoTentarDeNovo,
  [ACAO.PEDIR_PESSOAS]: aoPedirPessoas,
  [ACAO.PESSOAS_OK]: aoReceberEFocar,
  [ACAO.PESSOAS_FALHA]: aoFalharPessoas,
  [ACAO.SELECIONAR_AREA]: aoSelecionarArea,
  [ACAO.SELECIONAR_PESSOA]: aoSelecionarPessoa,
  [ACAO.ENVIAR]: aoEnviar,
  [ACAO.ENVIO_OK]: aoConfirmar,
  [ACAO.ENVIO_FALHA]: aoFalharEnvio,
}

export function reducer(estado, acao) {
  const tratar = TRATAMENTO[acao.tipo]
  return tratar ? tratar(estado, acao) : estado
}

// O que a tela mostra, calculado do estado. Com uma pessoa escolhida, a linha de contato traz o telefone dela
// (ou diz que não foi informado); só essa pessoa mostra telefone, a lista de responsáveis não.
export function derivar(estado) {
  const opcoes = opcoesDaArea(estado)
  const escolhida = pessoaEscolhida(estado)
  const ocupado = estado.salvando || estado.recarregando

  const nadaLido = estado.pagina === 0
  const esperando = nadaLido && (estado.pedidoDaLista !== null || estado.recarregando)

  // Na primeira página, um pedido pelo botão é a nova tentativa.
  const buscandoDeNovo = nadaLido && Boolean(estado.pedidoDaLista?.peloBotao)

  let contato = TEXTOS.escolhaUmaPessoa
  let opcaoVazia = TEXTOS.selecionePessoa
  if (esperando) {
    // A linha de contato é região viva: o carregando fica só na caixa.
    contato = ''
    opcaoVazia = TEXTOS.carregando
  } else if (!opcoes.length && estado.falhaNaLista) {
    contato = ''
  } else if (!opcoes.length) {
    contato = estado.temElegivel ? TEXTOS.semElegivelNaArea : TEXTOS.semElegivel
    opcaoVazia = TEXTOS.nenhumaPessoa
  } else if (escolhida) {
    contato = textoDeContato(estado.pessoas.find((p) => p.usuario_id === estado.pessoaId)?.telefone)
  }

  return {
    carregando: estado.carga === 'carregando',
    falha: estado.carga === 'falha',
    tentando: estado.tentando,
    falhaId: estado.falhaId,
    semSessao: estado.status === 401,
    linhas: estado.areas.map((item) => ({
      areaId: item.area.id,
      nome: item.area.nome,
      responsavel: rotuloDoResponsavel(item.responsavel),
    })),
    areaId: estado.areaId,
    opcoes,
    opcaoVazia,
    falhaDaLista: estado.falhaNaLista,
    tentarDaLista: buscandoDeNovo || (estado.falhaNaLista && nadaLido),
    buscandoDeNovo,
    focarLista: estado.focarLista,
    temMais: estado.temMais,
    buscandoMais: estado.temMais && estado.pedidoDaLista?.pagina > 1,
    maisDesabilitado: ocupado || estado.pedidoDaLista !== null,
    pessoaId: estado.pessoaId,
    contato,
    aviso: estado.aviso,
    areaDesabilitada: ocupado,
    pessoaDesabilitada: ocupado || !opcoes.length,
    salvarDesabilitado: ocupado || !escolhida,
    removerDesabilitado: ocupado || !areaDe(estado)?.responsavel,
  }
}

// Uma leitura com "Tentar novamente": os condomínios daqui e, na fila, também a primeira página e as
// categorias. Na nova tentativa a resposta com falha continua, para o botão não sair da tela com o foco.
// `falhaId` é a tentativa que respondeu por último.
export function leituraInicial() {
  return { resposta: null, tentativa: 0, tentando: false, falhaId: 0 }
}

export function reducerDaLeitura(estado, acao) {
  if (acao.tipo === ACAO.TENTAR_DE_NOVO) {
    if (estado.tentando) return estado
    return { ...estado, tentativa: estado.tentativa + 1, tentando: true }
  }
  return { ...estado, resposta: acao.resposta, tentando: false, falhaId: estado.tentativa }
}
