import { ACAO } from '../ocorrencias/detalhe.js'
import { podeRevisar } from '../ocorrencias/prioridade.js'

export const niveis = { baixa: 'Baixa', media: 'Média', alta: 'Alta', urgente: 'Urgente' }
export const fechada = { fase: 'fechada' }
const naoRevisavel = 'Este relato não pode mais ter a prioridade revisada.'

const falhaDeAcesso = status => [401, 403, 404].includes(status)

export function respostaDaRevisao({ ok, status, dados }, cargaId) {
  if (ok) {
    const { prioridade, historico } = dados
    return {
      acoes: [{ tipo: ACAO.PRIORIDADE_SALVA, prioridade, historico }],
      resultado: { tipo: 'resultado', dados },
    }
  }
  if (status === 409) return { reler: true, erro: dados?.error }
  return {
    acoes: falhaDeAcesso(status) ? [{ tipo: ACAO.CARREGAR_FALHA, cargaId, status }] : [],
    resultado: status === 400 ? { tipo: 'erro', campos: dados?.campos } : { tipo: 'erro' },
  }
}

export function resolverConflito(erro, carga) {
  const { ocorrencia } = carga
  const acoes = ocorrencia || falhaDeAcesso(carga.status) ? [carga] : []
  if (erro === 'prioridade_nao_revisavel') {
    acoes.push({ tipo: ACAO.PRIORIDADE_ENCERRADA })
    return { acoes, resultado: { tipo: 'nao_revisavel' } }
  }
  if (!ocorrencia) return { acoes, resultado: { tipo: 'erro' } }
  return {
    acoes,
    resultado: podeRevisar(ocorrencia)
      ? { tipo: 'desatualizada', prioridade: ocorrencia.prioridade }
      : { tipo: 'nao_revisavel' },
  }
}

function validar({ nivel, justificativa }) {
  const campos = {}
  if (!Object.hasOwn(niveis, nivel)) campos.nivel = 'Escolha uma prioridade válida.'
  const texto = justificativa.trim()
  if (!texto) campos.justificativa = 'Informe a justificativa.'
  else if ([...texto].length > 1000) campos.justificativa = 'Use no máximo 1000 caracteres.'
  return campos
}

export function reducer(estado, acao) {
  const livre = ['editando', 'erro', 'desatualizada'].includes(estado.fase)
  if (acao.tipo === 'abrir' && ['fechada', 'concluida'].includes(estado.fase)) {
    return {
      fase: 'editando',
      nivel: acao.prioridade.vigente?.nivel ?? '',
      justificativa: '',
      versao: acao.prioridade.versao,
    }
  }
  if (livre) {
    if (acao.tipo === 'cancelar') return fechada
    if (acao.tipo === 'editar')
      return { ...estado, [acao.campo]: acao.valor, fase: 'editando', campos: null, mensagem: '' }
    if (acao.tipo === 'salvar') {
      const campos = validar(estado)
      return Object.keys(campos).length
        ? { ...estado, fase: 'erro', campos }
        : { ...estado, fase: 'salvando', campos: null, mensagem: '' }
    }
  }
  if (estado.fase !== 'salvando') return estado
  switch (acao.tipo) {
    case 'erro':
      return {
        ...estado,
        fase: 'erro',
        campos: acao.campos,
        mensagem: 'Não foi possível salvar a prioridade. Tente novamente.',
      }
    case 'desatualizada':
      return {
        ...estado,
        fase: 'desatualizada',
        versao: acao.prioridade.versao,
        mensagem: 'A prioridade mudou em outra aba. Confira a prioridade atual antes de salvar de novo.',
      }
    case 'nao_revisavel':
      return { fase: 'concluida', mensagem: naoRevisavel }
    case 'resultado': {
      const { decisao } = acao.dados.prioridade
      const identica =
        decisao.nivel.trim() === estado.nivel.trim() &&
        decisao.justificativa.trim() === estado.justificativa.trim()
      return {
        fase: 'concluida',
        mensagem:
          acao.dados.alterado || identica
            ? 'Prioridade salva.'
            : `A prioridade continua ${decisao.nome}. A justificativa anterior foi mantida.`,
      }
    }
    default:
      return estado
  }
}
