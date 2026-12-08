// A classificação de uma ocorrência e o catálogo de categorias.
const ROTULOS = {
  sugerida: 'Categoria sugerida pela IA',
  a_classificar: 'A classificar',
  confirmada: 'Categoria confirmada',
  corrigida: 'Categoria corrigida pelo síndico',
}

export function rotuloDaClassificacao(estado) {
  return ROTULOS[estado] ?? 'Classificação indisponível'
}

// A categoria decidida pelo síndico; sem decisão, a sugerida pela IA.
export function categoriaVigente(classificacao) {
  return classificacao?.categoria ?? classificacao?.sugestao ?? null
}

// As categorias do GET /areas numa lista só, cada uma com o nome da área.
export function categoriasDasAreas(areas) {
  if (!Array.isArray(areas)) return []
  return areas.flatMap((area) =>
    (Array.isArray(area.categorias) ? area.categorias : []).map((categoria) => ({
      ...categoria,
      areaNome: area.nome,
    })),
  )
}

// ORB-94: a categoria compacta da fila (chip + botão). O botão segue a regra da fila: só some quando o
// síndico já decidiu (confirmada ou corrigida). Em a_classificar não há o que revisar: "Classificar categoria".
const NA_FILA = { sugerida: 'sugerida pela IA', confirmada: 'confirmada', corrigida: 'corrigida' }

export function categoriaNaFila(classificacao) {
  const estado = classificacao?.estado
  const revisavel = estado !== 'confirmada' && estado !== 'corrigida'
  if (estado === 'a_classificar') {
    return { texto: rotuloDaClassificacao(estado), aClassificar: true, revisavel, acao: 'Classificar categoria' }
  }
  const acao = revisavel ? 'Revisar categoria' : null
  const categoria = estado === 'sugerida' ? classificacao.sugestao : classificacao?.categoria
  if (NA_FILA[estado] && categoria?.nome) {
    return { texto: `${categoria.nome} · ${NA_FILA[estado]}`, aClassificar: false, revisavel, acao }
  }
  return { texto: rotuloDaClassificacao(), aClassificar: false, revisavel, acao }
}
