import { categoriaVigente } from '../ocorrencias/categorias.js'

// A sugestão de responsável: categoria da ocorrência → área do catálogo → designação aberta.

export function areaDaCategoria(classificacao, areas) {
  const slug = categoriaVigente(classificacao)?.slug
  return areas.find((area) => area.categorias?.some((categoria) => categoria.slug === slug)) ?? null
}

// `designacoes` são as áreas do GET responsáveis. Sem nome, ninguém é sugerido.
export function sugerirResponsavel({ classificacao, areas, designacoes }) {
  const area = areaDaCategoria(classificacao, areas)
  const responsavel = designacoes.find((item) => item.area.id === area?.id)?.responsavel
  if (!responsavel?.nome_completo?.trim()) return null
  return { usuarioId: responsavel.usuario_id, areaNome: area.nome }
}
