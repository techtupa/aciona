export const niveis = { baixa: 'Baixa', media: 'Média', alta: 'Alta', urgente: 'Urgente' }
export const fechada = { fase: 'fechada' }
export const naoRevisavel = 'Esta ocorrência não pode mais ter a prioridade revisada.'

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
    return { fase: 'editando', nivel: acao.prioridade.vigente?.nivel ?? '', justificativa: '', versao: acao.prioridade.versao }
  }
  if (livre) {
    if (acao.tipo === 'cancelar') return fechada
    if (acao.tipo === 'editar') return { ...estado, [acao.campo]: acao.valor, fase: 'editando', campos: null, mensagem: '' }
    if (acao.tipo === 'salvar') {
      const campos = validar(estado)
      return Object.keys(campos).length ? { ...estado, fase: 'erro', campos } : { ...estado, fase: 'salvando', campos: null, mensagem: '' }
    }
  }
  if (estado.fase !== 'salvando') return estado
  switch (acao.tipo) {
    case 'erro': return { ...estado, fase: 'erro', campos: acao.campos, mensagem: acao.mensagem || 'Não foi possível salvar agora. Tente de novo.' }
    case 'desatualizada': return { ...estado, fase: 'desatualizada', versao: acao.prioridade.versao, mensagem: 'A prioridade foi alterada em outra tela. Confira a prioridade atual e salve de novo.' }
    case 'nao_revisavel': return { fase: 'concluida', mensagem: naoRevisavel }
    case 'resultado': {
      const { decisao } = acao.dados.prioridade
      const identica = decisao.nivel.trim() === estado.nivel.trim() && decisao.justificativa.trim() === estado.justificativa.trim()
      return { fase: 'concluida', mensagem: acao.dados.alterado || identica ? 'Prioridade salva.' : `A prioridade já era ${decisao.nome}, definida pelo síndico. A decisão e a justificativa anteriores foram mantidas.` }
    }
    default: return estado
  }
}
