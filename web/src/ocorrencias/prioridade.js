import { dataEHora } from './data.js'

const SEM_PRIORIDADE = 'Sem prioridade'
const ORIGENS = { sindico: 'Definida pelo síndico', ia: 'Sugerida pela IA' }

export function prioridadeVigenteNaFila({ prioridade_vigente: vigente }) {
  return { titulo: vigente?.nome ?? SEM_PRIORIDADE, origem: ORIGENS[vigente?.origem], urgente: vigente?.nivel === 'urgente' }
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
    entradas: historico.filter(e => e.tipo === 'prioridade').reverse().map(e => ({
      linha: `${mudancaDePrioridade(e)} · ${e.autor.nome_completo} · ${dataEHora(e.criado_em)}`,
      justificativa: e.justificativa,
    })),
  }
}

export function podeRevisar({ status, em_incidente, prioridade }) {
  return Boolean(prioridade) && em_incidente === false && ['registrada', 'em_andamento'].includes(status)
}

// Prioridade sugerida (ORB-95) como a API devolve → o que a fila mostra. Objeto ausente, estado
// desconhecido ou sugestão sem nome aparecem como indisponível. O urgente só ganha destaque: a ordem
// da fila não muda. `curto` é a forma do cartão do mobile: "IA · Alta", ou o próprio estado sem nível.
const ROTULO = 'Prioridade sugerida pela IA'

const INDISPONIVEL = { estado: 'indisponivel', titulo: 'Prioridade indisponível', texto: null }

export function prioridadeNaFila(prioridade) {
  const tela = { rotulo: ROTULO, urgente: false, ...telaDoEstado(prioridade) }
  return { ...tela, curto: tela.estado === 'sugerida' ? `IA · ${tela.titulo}` : tela.titulo }
}

function telaDoEstado(prioridade) {
  switch (prioridade?.estado) {
    case 'sugerida':
      if (!prioridade.nome) return INDISPONIVEL
      return {
        estado: 'sugerida',
        titulo: prioridade.nome,
        texto: prioridade.motivo ?? null,
        urgente: prioridade.nivel === 'urgente',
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
