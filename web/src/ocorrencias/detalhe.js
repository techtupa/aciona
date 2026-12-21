import { t } from '../i18n/idioma.js'
// Estado da consulta de uma ocorrência. Tudo aqui é puro: a página chama a API e conta o que aconteceu
// por ações. `cargaId` identifica a leitura, e a resposta de uma leitura antiga é descartada.
export const FALHA_AO_CARREGAR = t('Não foi possível carregar a ocorrência.')

export const ACAO = {
  PRIORIDADE_ENCERRADA: 'prioridade_encerrada',
  PRIORIDADE_SALVA: 'prioridade_salva',
  CARREGAR_OK: 'carregar_ok',
  CARREGAR_FALHA: 'carregar_falha',
  TENTAR_DE_NOVO: 'tentar_de_novo',
  // Vêm do encaminhamento, que lê a mesma ocorrência depois.
  ATUALIZAR_STATUS: 'atualizar_status',
  NAO_ENCONTRADA: 'nao_encontrada',
}

// Sem acesso aparece igual a não encontrada (DESIGN.md). O que não está aqui é falha.
const CARGA_POR_STATUS = { 401: 'sem_sessao', 403: 'nao_encontrada', 404: 'nao_encontrada' }

export function retornoParaFila(condominioId, filtros) {
  const params = new URLSearchParams(filtros)
  if (condominioId != null) params.set('condominio', condominioId)
  return params.size ? `/ocorrencias/fila?${params}` : '/ocorrencias/fila'
}

export function estadoInicial() {
  // `tentando`: outra leitura depois da falha, com o botão ainda na tela.
  // `falhaId`: a leitura que falhou por último; acima de zero, veio de uma nova tentativa.
  return { carga: 'carregando', cargaId: 0, ocorrencia: null, tentando: false, falhaId: 0 }
}

// Traduz o que a API respondeu na ação que o reducer entende.
export function acaoDaCarga(cargaId, { ok, status, dados }) {
  if (ok && typeof dados?.descricao === 'string' && Array.isArray(dados.complementos)) {
    return { tipo: ACAO.CARREGAR_OK, cargaId, ocorrencia: dados }
  }
  return { tipo: ACAO.CARREGAR_FALHA, cargaId, status }
}

export function reducer(estado, acao) {
  if (acao.tipo === ACAO.TENTAR_DE_NOVO) {
    if (estado.tentando) return estado
    return { ...estado, cargaId: estado.cargaId + 1, tentando: true }
  }
  if (acao.tipo === ACAO.NAO_ENCONTRADA) {
    return { ...estado, carga: 'nao_encontrada' }
  }
  if (acao.tipo === ACAO.PRIORIDADE_ENCERRADA && estado.carga === 'pronta') {
    return { ...estado, ocorrencia: { ...estado.ocorrencia, prioridadeEncerrada: true } }
  }
  if (acao.tipo === ACAO.PRIORIDADE_SALVA && estado.carga === 'pronta') {
    const { prioridade, historico } = acao
    return { ...estado, ocorrencia: { ...estado.ocorrencia, prioridade, historico } }
  }
  if (acao.tipo === ACAO.ATUALIZAR_STATUS) {
    if (estado.carga !== 'pronta' || estado.ocorrencia.status === acao.status) return estado
    return { ...estado, ocorrencia: { ...estado.ocorrencia, status: acao.status } }
  }
  if (acao.cargaId !== estado.cargaId) return estado
  if (acao.tipo === ACAO.CARREGAR_OK) {
    return { ...estado, carga: 'pronta', ocorrencia: acao.ocorrencia, tentando: false }
  }
  const carga = CARGA_POR_STATUS[acao.status] ?? 'falha'
  return { ...estado, carga, tentando: false, falhaId: acao.cargaId }
}
