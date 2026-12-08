// A lista de pessoas elegíveis chega da API uma página de cada vez.

// A paginação é por posição: quem entra na lista empurra outros para a página seguinte, e eles voltam.
export function juntarPagina(anteriores, pessoas) {
  const carregados = new Set(anteriores.map((pessoa) => pessoa.usuario_id))
  return [...anteriores, ...pessoas.filter((pessoa) => !carregados.has(pessoa.usuario_id))]
}

// Há mais a buscar enquanto faltarem pessoas e houver página adiante. Só a primeira conta não basta: se alguém
// sai da lista entre duas páginas, o total nunca é alcançado. Sem total, vale a página cheia.
export function haMais({ total, porPagina, pagina, carregadas, recebidas }) {
  if (!Number.isInteger(total)) return recebidas === porPagina
  return carregadas < total && pagina * porPagina < total
}
