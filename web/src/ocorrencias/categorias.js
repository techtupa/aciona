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
