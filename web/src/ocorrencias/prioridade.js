import { dataEHora } from './data.js'

const SEM_PRIORIDADE = 'Sem prioridade'
const ORIGENS = { sindico: 'Definida pelo síndico', ia: 'Sugerida pela IA' }

export function prioridadeVigenteNaFila({ prioridade_vigente: vigente, priority }) {
  const analise = !vigente && ['revisao_humana', 'desatualizada', 'indisponivel'].includes(priority?.estado)
    ? telaDoEstado(priority) : null
  return {
    estadoDaAnalise: analise?.titulo,
    titulo: vigente?.nome ?? SEM_PRIORIDADE,
    origem: ORIGENS[vigente?.origem],
    urgente: vigente?.nivel === 'urgente',
    texto: vigente?.origem === 'ia' ? priority?.motivo : analise?.texto ?? null,
  }
}

export function mudancaDePrioridade(evento) {
  return `${evento.prioridade_anterior?.nome ?? SEM_PRIORIDADE} → ${evento.prioridade_nova.nome}`
}

export function cardDaPrioridade({ vigente, origem, sugestao, decisao }, historico) {
  const nome = vigente?.nome ?? SEM_PRIORIDADE
  const fonte = ORIGENS[origem]
  const ia = telaDoEstado(sugestao)
  const contexto = ia.estado === 'sugerida'
    ? decisao && `IA sugeriu ${ia.titulo}.`
    : ia.titulo
  return {
    titulo: 'Prioridade atual',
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

const INDISPONIVEL = { estado: 'indisponivel', titulo: 'Prioridade indisponível', texto: null }

function telaDoEstado(prioridade) {
  switch (prioridade?.estado) {
    case 'sugerida':
      if (!prioridade.nome) return INDISPONIVEL
      return {
        estado: 'sugerida',
        titulo: prioridade.nome,
        texto: prioridade.motivo ?? null,
      }
    case 'revisao_humana':
      return { estado: 'revisao_humana', titulo: 'Revisão humana', texto: prioridade.motivo ?? null }
    case 'desatualizada':
      return {
        estado: 'desatualizada',
        titulo: 'Sugestão desatualizada',
        texto: 'O relato foi atualizado após a análise.',
      }
    default:
      return INDISPONIVEL
  }
}
