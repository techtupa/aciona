// Pessoas elegíveis a responsável de uma área: regra do ORB-57 (a pessoa precisa ter a área no vínculo).
// A API devolve as áreas de cada pessoa, e o filtro por área é feito aqui.

// Fica só com quem atende a área, na ordem recebida (a API já ordena por nome).
export function elegiveisDaArea(pessoas, areaId) {
  const id = Number(areaId)
  if (!Number.isInteger(id)) return []
  return pessoas.filter(
    (pessoa) => Array.isArray(pessoa.areas) && pessoa.areas.some((area) => area.id === id),
  )
}

// Junta todas as páginas de pessoas-elegiveis. `buscarPagina(n)` devolve { ok, status, dados }.
// Devolve { ok: true, pessoas } ou, se qualquer página falhar, só { ok: false, status }: nunca uma lista parcial.
export async function buscarTodasElegiveis(buscarPagina) {
  const pessoas = []
  const vistos = new Set()

  for (let pagina = 1; ; pagina++) {
    const resposta = await buscarPagina(pagina)
    const recebidas = resposta.dados?.pessoas
    if (!resposta.ok || !Array.isArray(recebidas)) {
      return { ok: false, status: resposta.status }
    }

    // Um cadastro novo empurra a lista: quem já veio na página anterior não entra de novo.
    for (const pessoa of recebidas) {
      if (vistos.has(pessoa.usuario_id)) continue
      vistos.add(pessoa.usuario_id)
      pessoas.push(pessoa)
    }

    const { total, por_pagina: porPagina = 100 } = resposta.dados
    const acabou = Number.isInteger(total)
      ? pagina * porPagina >= total
      : recebidas.length < porPagina
    if (recebidas.length === 0 || acabou) return { ok: true, pessoas }
  }
}
