import { t } from '../i18n/idioma.js'
import { dataEHora } from './data.js'

const SEM_PRIORIDADE = t('Sem prioridade')
const ORIGENS = { sindico: t('Definida pelo síndico'), ia: t('Sugerida pela IA') }

export function prioridadeVigenteNaFila({ prioridade_vigente: vigente, priority }) {
  const analise = !vigente && ['revisao_humana', 'desatualizada', 'indisponivel'].includes(priority?.estado)
    ? telaDoEstado(priority) : null
  return {
    estadoDaAnalise: analise?.titulo,
    titulo: t(vigente?.nome) ?? SEM_PRIORIDADE,
    origem: ORIGENS[vigente?.origem],
    urgente: vigente?.nivel === 'urgente',
    texto: vigente?.origem === 'ia' ? priority?.motivo : analise?.texto ?? null,
  }
}

export function mudancaDePrioridade(evento) {
  return `${t(evento.prioridade_anterior?.nome) ?? SEM_PRIORIDADE} → ${t(evento.prioridade_nova.nome)}`
}

export function cardDaPrioridade({ vigente, origem, sugestao, decisao }, historico) {
  const nome = t(vigente?.nome) ?? SEM_PRIORIDADE
  const fonte = ORIGENS[origem]
  const ia = telaDoEstado(sugestao)
  const contexto = ia.estado === 'sugerida'
    ? decisao && t('IA sugeriu {}.', ia.titulo)
    : ia.titulo
  return {
    titulo: t('Prioridade atual'),
    linha: fonte ? `${nome} · ${fonte}` : nome,
    atual: fonte ? `${nome} (${fonte[0].toLowerCase()}${fonte.slice(1)})` : nome,
    texto: [contexto, ia.texto].filter(Boolean).join(' '),
    entradas: (historico ?? []).filter(e => e.tipo === 'prioridade').reverse().map(e => ({
      linha: [mudancaDePrioridade(e), e.autor?.nome_completo?.trim(), dataEHora(e.criado_em)]
        .filter(Boolean).join(' · '),
      justificativa: e.justificativa,
    })),
  }
}

export function podeRevisar({ papel, status, em_incidente, prioridade, prioridadeEncerrada }) {
  if (papel !== 'sindico' || prioridadeEncerrada) return false
  return Boolean(prioridade) && em_incidente === false && ['registrada', 'em_andamento'].includes(status)
}

const INDISPONIVEL = { estado: 'indisponivel', titulo: t('Prioridade indisponível'), texto: null }

function telaDoEstado(prioridade) {
  switch (prioridade?.estado) {
    case 'sugerida':
      if (!prioridade.nome) return INDISPONIVEL
      return {
        estado: 'sugerida',
        titulo: t(prioridade.nome),
        texto: prioridade.motivo ?? null,
      }
    case 'revisao_humana':
      return { estado: 'revisao_humana', titulo: t('Revisão humana'), texto: prioridade.motivo ?? null }
    case 'desatualizada':
      return {
        estado: 'desatualizada',
        titulo: t('Sugestão desatualizada'),
        texto: t('O relato foi atualizado após a análise.'),
      }
    default:
      return INDISPONIVEL
  }
}
