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
