import { categoriaVigente, categoriasDasAreas, rotuloDaClassificacao } from '../ocorrencias/categorias.js'
import { ACAO as DE_RESPONSAVEIS } from '../responsaveis/estado.js'
import { haMais, juntarPagina } from '../responsaveis/paginas.js'
import { areaDaCategoria, sugerirResponsavel } from './sugestao.js'
import {
  TEXTOS,
  linhaDoEncaminhamento,
  textoDaEscolha,
  textoDaOpcao,
  textoDaSugestao,
  textoDeQuemAssume,
  textoDoResponsavelAtual,
} from './textos.js'

// Estado do encaminhamento de uma ocorrência. Tudo aqui é puro: o componente chama a API e conta o que
// aconteceu por ações. Os identificadores seguem os de `src/responsaveis/estado.js`: `cargaId` para a
// leitura, `pedidoDaLista` para a página de pessoas e `pedido` para o envio. Resposta antiga é descartada.
// Uma ocorrência por estado: quem usa remonta (key) ao abrir outra.
export const ACAO = {
  CARREGAR_OK: 'carregar_ok',
  CARREGAR_FALHA: 'carregar_falha',
  TENTAR_DE_NOVO: 'tentar_de_novo',
  PEDIR_PESSOAS: 'pedir_pessoas',
  PESSOAS_OK: DE_RESPONSAVEIS.PESSOAS_OK,
  PESSOAS_FALHA: DE_RESPONSAVEIS.PESSOAS_FALHA,
  ESCOLHER_ACAO: 'escolher_acao',
  SELECIONAR_PESSOA: 'selecionar_pessoa',
  CATEGORIA_SALVA: 'categoria_salva',
  ENVIAR: 'enviar',
  ENVIO_OK: 'envio_ok',
  ENVIO_FALHA: 'envio_falha',
  ESCREVER_NOTA: 'escrever_nota',
  CONCLUIR: 'concluir',
  CONCLUSAO_OK: 'conclusao_ok',
  CONCLUSAO_FALHA: 'conclusao_falha',
}

// Sem acesso aparece igual a não encontrada (DESIGN.md). O que não está aqui é falha.
const CARGA_POR_STATUS = { 401: 'sem_sessao', 403: 'nao_encontrada', 404: 'nao_encontrada' }

const LISTA_VAZIA = {
  pessoas: [],
  pagina: 0,
  temMais: false,
  falhaNaLista: false,
  pedidoDaLista: null,
  pessoaId: '',
  escolhidaNaMao: false,
}

export function estadoInicial() {
  return {
    carga: 'carregando', // 'carregando' | 'pronta' | 'falha' | 'nao_encontrada' | 'sem_sessao'
    cargaId: 0,
    recarregando: false,
    tentando: false, // outra leitura depois da falha, com o botão ainda na tela
    dados: null, // o que o GET e o PUT de encaminhamento devolvem
    areas: [],
    designacoes: [],
    nome: null, // de quem está logado
    acao: 'delegar',
    ...LISTA_VAZIA,
    esperaEscolha: false, // a pessoa enviada foi recusada: a sugestão não preenche a caixa
    ultimaLista: 0,
    pedido: null,
    ultimoPedido: 0,
    aviso: null, // { tipo: 'erro', texto, campo? }
    focarResultado: false, // saiu da tela o botão que tinha o foco, e o conteúdo entrou no lugar
    focarLista: null, // o mesmo, para os botões da lista de pessoas: o id do pedido atendido
    falhaId: 0, // a leitura que falhou por último; acima de zero, é nova tentativa ou releitura
    nota: '', // o que foi feito, enquanto a ocorrência não é concluída
    erroDaNota: '',
    falhaDaConclusao: '',
    fim: null, // { conclusao, historico } de uma resolvida
  }
}

// Só se encaminha o que não tem responsável nem está resolvido.
function podeEncaminhar(dados) {
  return Boolean(dados) && !dados.responsavel && dados.status !== 'resolvida'
}

function podeMexer(estado) {
  return (
    estado.carga === 'pronta' &&
    !estado.recarregando &&
    !estado.pedido &&
    podeEncaminhar(estado.dados)
  )
}

// Concluir não depende de haver responsável.
function podeConcluir(dados) {
  return Boolean(dados) && dados.status !== 'resolvida'
}

function listaSemNinguem(estado) {
  return estado.pagina > 0 && estado.pessoas.length === 0
}

// `peloBotao`: pedida em "Mostrar mais pessoas" ou "Tentar novamente".
function pedirPessoas(estado, pagina = estado.pagina + 1, peloBotao = false) {
  const id = estado.ultimaLista + 1
  const areaId = areaDaCategoria(estado.dados.classificacao, estado.areas)?.id ?? null
  return {
    ...estado,
    ultimaLista: id,
    pedidoDaLista: { id, areaId, pagina, ...(peloBotao && { peloBotao }) },
    falhaNaLista: false,
  }
}

function aoCarregar(estado, { cargaId, dados, areas, designacoes, nome, fim }) {
  if (cargaId !== estado.cargaId) return estado
  const lido = {
    ...estado,
    ...LISTA_VAZIA,
    carga: 'pronta',
    recarregando: false,
    tentando: false,
    focarResultado: estado.recarregando || estado.tentando,
    dados,
    areas,
    designacoes,
    nome,
    fim,
  }
  return podeEncaminhar(dados) ? pedirPessoas(lido, 1) : lido
}

function aoFalharCarga(estado, { cargaId, status }) {
  if (cargaId !== estado.cargaId) return estado
  const carga = CARGA_POR_STATUS[status] ?? 'falha'
  return { ...estado, carga, recarregando: false, tentando: false, falhaId: cargaId }
}

function aoTentarDeNovo(estado) {
  if (estado.tentando) return estado
  const { cargaId, falhaId, ultimaLista, ultimoPedido } = estado
  const novo = { ...estadoInicial(), cargaId: cargaId + 1, falhaId, ultimaLista, ultimoPedido }
  return { ...novo, carga: 'falha', tentando: true }
}

// Quem o síndico escolheu à mão continua escolhido; sem isso, vale a pessoa sugerida, se ela já veio.
// Depois de uma recusa, a caixa fica vazia até ele escolher.
function aoReceberPessoas(estado, { listaId, pessoas, total, porPagina }) {
  if (estado.pedidoDaLista?.id !== listaId) return estado
  const { id, pagina, peloBotao } = estado.pedidoDaLista
  let juntas = juntarPagina(pagina === 1 ? [] : estado.pessoas, pessoas)
  const temMais = haMais({ total, porPagina, pagina, carregadas: juntas.length, recebidas: pessoas.length })

  let { pessoaId } = estado
  if (estado.escolhidaNaMao) {
    // Com outra área na frente, quem foi escolhido pode ter ido para uma página seguinte.
    juntas = juntarPagina(juntas, estado.pessoas.filter((pessoa) => pessoa.usuario_id === pessoaId))
  } else if (!estado.esperaEscolha) {
    const sugerida = sugerirResponsavel({ ...estado, classificacao: estado.dados.classificacao })
    const veio = juntas.some((pessoa) => pessoa.usuario_id === sugerida?.usuarioId)
    pessoaId = veio ? sugerida.usuarioId : ''
  }

  return {
    ...estado,
    pedidoDaLista: null,
    pessoas: juntas,
    pagina,
    temMais,
    pessoaId,
    // O botão sai quando a primeira página chega ou quando não há mais o que mostrar.
    focarLista: peloBotao && (pagina === 1 || !temMais) ? id : null,
    acao: juntas.length === 0 ? 'assumir' : estado.acao,
  }
}

// Se falhar a primeira página, não sobra lista para salvar.
function aoFalharPessoas(estado, { listaId, status }) {
  if (estado.pedidoDaLista?.id !== listaId) return estado
  const semLista = estado.pedidoDaLista.pagina === 1 ? LISTA_VAZIA : {}
  return {
    ...estado,
    ...semLista,
    carga: status === 401 ? 'sem_sessao' : estado.carga,
    pedidoDaLista: null,
    falhaNaLista: true,
  }
}

// Pede a página que falta: a seguinte, ou a que falhou.
function aoPedirPessoas(estado) {
  if (!podeMexer(estado) || estado.pedidoDaLista) return estado
  if (!estado.falhaNaLista && !estado.temMais) return estado
  return pedirPessoas(estado, estado.pagina + 1, true)
}

function aoEscolherAcao(estado, { acao }) {
  if (!podeMexer(estado) || (acao === 'delegar' && listaSemNinguem(estado))) return estado
  return { ...estado, acao, aviso: null }
}

function aoSelecionarPessoa(estado, { pessoaId }) {
  if (!podeMexer(estado)) return estado
  const escolheu = pessoaId !== ''
  const esperaEscolha = estado.esperaEscolha && !escolheu
  return { ...estado, pessoaId, escolhidaNaMao: escolheu, esperaEscolha, aviso: null }
}

// Com outra área, a lista é relida para trazer na frente quem a atende. Nada é gravado aqui.
function aoSalvarCategoria(estado, { classificacao }) {
  if (!estado.dados) return estado
  const antes = areaDaCategoria(estado.dados.classificacao, estado.areas)?.id
  const novo = { ...estado, dados: { ...estado.dados, classificacao }, aviso: null }
  const depois = areaDaCategoria(classificacao, estado.areas)?.id
  if (antes === depois || !podeEncaminhar(estado.dados)) return novo
  return pedirPessoas({ ...novo, pessoaId: estado.escolhidaNaMao ? estado.pessoaId : '' }, 1)
}

function aoEnviar(estado) {
  if (!podeMexer(estado)) return estado
  const { acao, pessoaId } = estado
  const delegando = acao === 'delegar'
  if (delegando && !estado.pessoas.some((pessoa) => pessoa.usuario_id === pessoaId)) return estado
  const id = estado.ultimoPedido + 1
  const corpo = delegando ? { acao, usuario_id: pessoaId } : { acao }
  return { ...estado, pedido: { id, corpo }, ultimoPedido: id, aviso: null }
}

function aoConfirmar(estado, { pedidoId, dados }) {
  if (estado.pedido?.id !== pedidoId) return estado
  return { ...estado, pedido: null, pedidoDaLista: null, dados, focarResultado: true }
}

const erro = (texto) => ({ tipo: 'erro', texto })

function aoFalharEnvio(estado, { pedidoId, status, dados }) {
  if (estado.pedido?.id !== pedidoId) return estado
  const encerrado = { ...estado, pedido: null }

  if (CARGA_POR_STATUS[status]) return { ...encerrado, carga: CARGA_POR_STATUS[status] }
  // Outra pessoa encaminhou: lê tudo de novo.
  if (status === 409 && dados?.error === 'responsavel_alterado') {
    return {
      ...encerrado,
      cargaId: estado.cargaId + 1,
      recarregando: true,
      pedidoDaLista: null,
      aviso: erro(TEXTOS.conflito),
    }
  }
  // A pessoa deixou de ser elegível: relê a lista e mantém a ação.
  const recusa = dados?.campos?.usuario_id
  if (status === 400 && recusa && estado.pedido.corpo.acao === 'delegar') {
    const aviso = { ...erro(recusa), campo: 'pessoa' }
    return pedirPessoas(
      { ...encerrado, pessoaId: '', escolhidaNaMao: false, esperaEscolha: true, aviso },
      1,
    )
  }
  // Qualquer outra falha preserva a escolha.
  return { ...encerrado, aviso: erro(TEXTOS.falhaAoSalvar) }
}

function aoEscreverNota(estado, { nota }) {
  return { ...estado, nota, erroDaNota: '' }
}

function aoConcluir(estado) {
  const livre = estado.carga === 'pronta' && !estado.recarregando && !estado.pedido
  if (!livre || !podeConcluir(estado.dados)) return estado
  const nota = estado.nota.trim()
  if (!nota) return { ...estado, erroDaNota: TEXTOS.notaVazia, falhaDaConclusao: '' }
  const id = estado.ultimoPedido + 1
  const pedido = { id, conclusao: true, corpo: { nota } }
  return { ...estado, pedido, ultimoPedido: id, aviso: null, erroDaNota: '', falhaDaConclusao: '' }
}

function aoConfirmarConclusao(estado, { pedidoId, dados }) {
  if (estado.pedido?.id !== pedidoId) return estado
  const { status, conclusao, historico } = dados
  return {
    ...estado,
    pedido: null,
    pedidoDaLista: null,
    dados: { ...estado.dados, status },
    fim: { conclusao, historico },
    nota: '',
    focarResultado: true,
  }
}

function aoFalharConclusao(estado, { pedidoId, status, dados }) {
  if (estado.pedido?.id !== pedidoId) return estado
  const encerrado = { ...estado, pedido: null }

  if (CARGA_POR_STATUS[status]) return { ...encerrado, carga: CARGA_POR_STATUS[status] }
  if (status === 409) {
    return {
      ...encerrado,
      cargaId: estado.cargaId + 1,
      recarregando: true,
      pedidoDaLista: null,
      aviso: erro(TEXTOS.jaConcluida),
    }
  }
  const recusa = status === 400 && dados?.campos?.nota
  if (recusa) return { ...encerrado, erroDaNota: recusa }
  return { ...encerrado, falhaDaConclusao: TEXTOS.falhaAoConcluir }
}

const TRATAMENTO = {
  [ACAO.CARREGAR_OK]: aoCarregar,
  [ACAO.CARREGAR_FALHA]: aoFalharCarga,
  [ACAO.TENTAR_DE_NOVO]: aoTentarDeNovo,
  [ACAO.PEDIR_PESSOAS]: aoPedirPessoas,
  [ACAO.PESSOAS_OK]: aoReceberPessoas,
  [ACAO.PESSOAS_FALHA]: aoFalharPessoas,
  [ACAO.ESCOLHER_ACAO]: aoEscolherAcao,
  [ACAO.SELECIONAR_PESSOA]: aoSelecionarPessoa,
  [ACAO.CATEGORIA_SALVA]: aoSalvarCategoria,
  [ACAO.ENVIAR]: aoEnviar,
  [ACAO.ENVIO_OK]: aoConfirmar,
  [ACAO.ENVIO_FALHA]: aoFalharEnvio,
  [ACAO.ESCREVER_NOTA]: aoEscreverNota,
  [ACAO.CONCLUIR]: aoConcluir,
  [ACAO.CONCLUSAO_OK]: aoConfirmarConclusao,
  [ACAO.CONCLUSAO_FALHA]: aoFalharConclusao,
}

export function reducer(estado, acao) {
  const tratar = TRATAMENTO[acao.tipo]
  return tratar ? tratar(estado, acao) : estado
}

// A linha abaixo da caixa "Responsável".
function dica(estado, sugerida, condominio) {
  if (listaSemNinguem(estado)) return TEXTOS.semElegivel
  if (estado.pessoas.length === 0) return ''
  const escolheuSugerida = sugerida && sugerida.usuarioId === estado.pessoaId
  return escolheuSugerida
    ? textoDaSugestao(sugerida.areaNome, condominio)
    : textoDaEscolha(condominio)
}

// O que a tela mostra, calculado do estado.
export function derivar(estado, { condominio, agora }) {
  const { carga, dados, pessoas, pagina, pessoaId, pedidoDaLista, acao } = estado
  const situacao = {
    carregando: carga === 'carregando',
    falha: carga === 'falha',
    tentando: estado.tentando,
    falhaId: estado.falhaId,
    naoEncontrada: carga === 'nao_encontrada',
    semSessao: carga === 'sem_sessao',
    acao,
  }
  if (!dados) return situacao

  const sugerida = sugerirResponsavel({ ...estado, classificacao: dados.classificacao })
  const ocupado = Boolean(estado.pedido) || estado.recarregando
  const escolhida = pessoas.some((pessoa) => pessoa.usuario_id === pessoaId)
  const semEscolha = acao === 'delegar' && !escolhida
  // Depois de um envio o foco está no botão, e `disabled` o tiraria de lá.
  const guardaFoco = ocupado || Boolean(estado.aviso)
  // Na primeira página, um pedido pelo botão é a nova tentativa.
  const buscandoDeNovo = pagina === 0 && Boolean(pedidoDaLista?.peloBotao)
  let opcaoVazia = TEXTOS.selecionePessoa
  if (pagina === 0 && pedidoDaLista) opcaoVazia = TEXTOS.carregando
  else if (listaSemNinguem(estado)) opcaoVazia = TEXTOS.nenhumaPessoa

  return {
    ...situacao,
    status: dados.status,
    responsavelAtual: textoDoResponsavelAtual(dados.responsavel),
    encaminhamento: linhaDoEncaminhamento(dados, agora),
    podeEncaminhar: podeEncaminhar(dados),
    rotuloDaClassificacao: rotuloDaClassificacao(dados.classificacao.estado),
    categoria: categoriaVigente(dados.classificacao),
    categorias: categoriasDasAreas(estado.areas),
    delegarDesabilitado: listaSemNinguem(estado),
    acoesDesabilitadas: ocupado,
    opcoes: pessoas.map((pessoa) => ({ id: pessoa.usuario_id, texto: textoDaOpcao(pessoa) })),
    opcaoVazia,
    pessoaId,
    pessoaDesabilitada: ocupado || pessoas.length === 0,
    pessoaInvalida: estado.aviso?.campo === 'pessoa',
    dica: dica(estado, sugerida, condominio),
    falhaDaLista: estado.falhaNaLista,
    tentarDaLista: buscandoDeNovo || (estado.falhaNaLista && pagina === 0),
    buscandoDeNovo,
    temMais: estado.temMais,
    buscandoMais: estado.temMais && pedidoDaLista?.pagina > 1,
    maisDesabilitado: ocupado || pedidoDaLista !== null,
    quemAssume: textoDeQuemAssume(estado.nome, condominio),
    salvando: Boolean(estado.pedido) && !estado.pedido.conclusao,
    salvarDesabilitado: semEscolha && !guardaFoco,
    salvarIndisponivel: guardaFoco && (ocupado || semEscolha),
    aviso: estado.aviso,
    focarResultado: estado.focarResultado,
    focarLista: estado.focarLista,
    podeConcluir: podeConcluir(dados),
    concluindo: Boolean(estado.pedido?.conclusao),
    concluirIndisponivel: ocupado,
    erroDaNota: estado.erroDaNota,
    falhaDaConclusao: estado.falhaDaConclusao,
  }
}
