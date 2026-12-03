import { elegiveisDaArea } from './elegiveis.js'
import { rotuloDoResponsavel, TEXTOS } from './textos.js'

// Estado da tela de responsáveis de um condomínio. Tudo aqui é puro: a página faz as chamadas
// à API e conta o que aconteceu por ações.
//
// - `cargaId` identifica a leitura (GET responsáveis + pessoas elegíveis). A página lê de novo
//   sempre que ele muda, e a resposta de uma leitura antiga é descartada.
// - `pedido.id` identifica o envio em andamento, e a resposta de outro pedido é descartada.
//   O contador `ultimoPedido` não volta atrás quando o condomínio muda.
export const ACAO = {
  CARREGAR_OK: 'carregar_ok',
  CARREGAR_FALHA: 'carregar_falha',
  TENTAR_DE_NOVO: 'tentar_de_novo',
  SELECIONAR_AREA: 'selecionar_area',
  SELECIONAR_PESSOA: 'selecionar_pessoa',
  ENVIAR: 'enviar',
  ENVIO_OK: 'envio_ok',
  ENVIO_FALHA: 'envio_falha',
  TROCAR_CONDOMINIO: 'trocar_condominio',
}

export function estadoInicial(condominioId) {
  return {
    condominioId,
    carga: 'carregando', // 'carregando' | 'pronta' | 'falha'
    cargaId: 0,
    recarregando: false,
    ultimoPedido: 0,
    areas: [],
    pessoas: [],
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

// A pessoa que já responde pela área, se ela ainda puder ser escolhida na lista.
function pessoaVigente(areas, pessoas, areaId) {
  const responsavel = areas.find((item) => item.area.id === areaId)?.responsavel
  const escolhivel = elegiveisDaArea(pessoas, areaId).some(
    (pessoa) => pessoa.usuario_id === responsavel?.usuario_id,
  )
  return escolhivel ? responsavel.usuario_id : ''
}

function opcoesDaArea(estado) {
  return elegiveisDaArea(estado.pessoas, estado.areaId).map((pessoa) => ({
    id: pessoa.usuario_id,
    nome: pessoa.nome_completo,
  }))
}

function pessoaEscolhida(estado) {
  return opcoesDaArea(estado).some((opcao) => opcao.id === estado.pessoaId)
}

function aoCarregar(estado, { cargaId, areas, pessoas }) {
  if (cargaId !== estado.cargaId) return estado
  const areaId = areas.some((item) => item.area.id === estado.areaId)
    ? estado.areaId
    : (areas[0]?.area.id ?? null)
  return {
    ...estado,
    carga: 'pronta',
    recarregando: false,
    status: null,
    areas,
    pessoas,
    areaId,
    pessoaId: pessoaVigente(areas, pessoas, areaId),
  }
}

function aoFalharCarga(estado, { cargaId, status }) {
  if (cargaId !== estado.cargaId) return estado
  return { ...estado, carga: 'falha', recarregando: false, status }
}

function aoTentarDeNovo(estado) {
  return { ...estado, carga: 'carregando', cargaId: estado.cargaId + 1, aviso: null, status: null }
}

function podeMexer(estado) {
  return estado.carga === 'pronta' && !estado.salvando && !estado.recarregando
}

function aoSelecionarArea(estado, { areaId }) {
  const id = Number(areaId)
  if (!podeMexer(estado) || !areaDe(estado, id)) return estado
  return { ...estado, areaId: id, pessoaId: pessoaVigente(estado.areas, estado.pessoas, id), aviso: null }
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
      aviso: { tipo: 'erro', texto: TEXTOS.responsavelAlterado },
    }
  }
  // Qualquer outra falha preserva a seleção e as áreas como estavam.
  return { ...encerrado, aviso: { tipo: 'erro', texto: TEXTOS.falhaAoSalvar } }
}

// Ao trocar de condomínio, nada do anterior sobrevive: nem a seleção, nem a lista, nem as respostas pendentes.
function aoTrocarCondominio(estado, { condominioId }) {
  if (condominioId === estado.condominioId) return estado
  return {
    ...estadoInicial(condominioId),
    cargaId: estado.cargaId + 1,
    ultimoPedido: estado.ultimoPedido,
  }
}

const TRATAMENTO = {
  [ACAO.CARREGAR_OK]: aoCarregar,
  [ACAO.CARREGAR_FALHA]: aoFalharCarga,
  [ACAO.TENTAR_DE_NOVO]: aoTentarDeNovo,
  [ACAO.SELECIONAR_AREA]: aoSelecionarArea,
  [ACAO.SELECIONAR_PESSOA]: aoSelecionarPessoa,
  [ACAO.ENVIAR]: aoEnviar,
  [ACAO.ENVIO_OK]: aoConfirmar,
  [ACAO.ENVIO_FALHA]: aoFalharEnvio,
  [ACAO.TROCAR_CONDOMINIO]: aoTrocarCondominio,
}

export function reducer(estado, acao) {
  const tratar = TRATAMENTO[acao.tipo]
  return tratar ? tratar(estado, acao) : estado
}

// O que a tela mostra, calculado do estado. O telefone não vem do contrato, então
// com uma pessoa escolhida a linha de contato diz que ele não foi informado.
export function derivar(estado) {
  const opcoes = opcoesDaArea(estado)
  const escolhida = pessoaEscolhida(estado)
  const ocupado = estado.salvando || estado.recarregando

  let contato = TEXTOS.escolhaUmaPessoa
  if (!opcoes.length) contato = TEXTOS.semElegivel
  else if (escolhida) contato = TEXTOS.semTelefone

  return {
    carregando: estado.carga === 'carregando',
    falha: estado.carga === 'falha',
    semSessao: estado.status === 401,
    linhas: estado.areas.map((item) => ({
      areaId: item.area.id,
      nome: item.area.nome,
      responsavel: rotuloDoResponsavel(item.responsavel),
    })),
    areaId: estado.areaId,
    opcoes,
    pessoaId: estado.pessoaId,
    contato,
    aviso: estado.aviso,
    areaDesabilitada: ocupado,
    pessoaDesabilitada: ocupado || !opcoes.length,
    salvarDesabilitado: ocupado || !escolhida,
    removerDesabilitado: ocupado || !areaDe(estado)?.responsavel,
  }
}
