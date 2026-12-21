import { t } from '../i18n/idioma.js'
// Estado da consulta do detalhe de uma ocorrência pelo morador. Tudo aqui é puro: a página chama a
// API e conta o que aconteceu por ações. `cargaId` identifica a leitura, e a resposta de uma leitura
// antiga é descartada.
export const FALHA_AO_CARREGAR = t('Não foi possível carregar a ocorrência.')

export const ACAO = {
  CARREGAR_OK: 'carregar_ok',
  CARREGAR_FALHA: 'carregar_falha',
  REDIRECIONAR_SINDICO: 'redirecionar_sindico',
  TENTAR_DE_NOVO: 'tentar_de_novo',
}

// Sem acesso aparece igual a não encontrada (DESIGN.md). O que não está aqui é falha.
const CARGA_POR_STATUS = { 401: 'sem_sessao', 403: 'nao_encontrada', 404: 'nao_encontrada' }

function conclusaoValida(conclusao) {
  if (conclusao === null) return true
  return (
    typeof conclusao === 'object' &&
    typeof conclusao.nota === 'string' &&
    typeof conclusao.criado_em === 'string'
  )
}

function dadosDoMoradorValidos(dados) {
  return (
    dados?.papel === 'morador' &&
    typeof dados.numero === 'string' &&
    typeof dados.resumo === 'string' &&
    typeof dados.status === 'string' &&
    Number.isInteger(dados.condominio_id) &&
    typeof dados.ultima_atualizacao === 'string' &&
    conclusaoValida(dados.conclusao)
  )
}

export function estadoInicial() {
  // `tentando`: outra leitura depois da falha, com o botão ainda na tela.
  // `falhaId`: a leitura que falhou por último; acima de zero, veio de uma nova tentativa.
  return { carga: 'carregando', cargaId: 0, ocorrencia: null, tentando: false, falhaId: 0 }
}

// Traduz o que a API respondeu na ação que o reducer entende.
export function acaoDaCarga(cargaId, { ok, status, dados }) {
  if (ok && dados?.papel === 'sindico') {
    return { tipo: ACAO.REDIRECIONAR_SINDICO, cargaId }
  }
  if (ok && dadosDoMoradorValidos(dados)) {
    return { tipo: ACAO.CARREGAR_OK, cargaId, ocorrencia: dados }
  }
  return { tipo: ACAO.CARREGAR_FALHA, cargaId, status }
}

export function reducer(estado, acao) {
  if (acao.tipo === ACAO.TENTAR_DE_NOVO) {
    if (estado.tentando) return estado
    return { ...estado, cargaId: estado.cargaId + 1, tentando: true }
  }
  if (acao.cargaId !== estado.cargaId) return estado
  if (acao.tipo === ACAO.REDIRECIONAR_SINDICO) {
    return { ...estado, carga: 'redirecionar_sindico', ocorrencia: null, tentando: false }
  }
  if (acao.tipo === ACAO.CARREGAR_OK) {
    return { ...estado, carga: 'pronta', ocorrencia: acao.ocorrencia, tentando: false }
  }
  const carga = CARGA_POR_STATUS[acao.status] ?? 'falha'
  return { ...estado, carga, tentando: false, falhaId: acao.cargaId }
}
