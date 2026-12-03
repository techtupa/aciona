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

// Até onde a busca vai: 50 páginas de 100, ou 5.000 pessoas. Um condomínio não chega perto disso;
// passou, algo está errado (por exemplo, total null com a API devolvendo páginas sempre cheias).
export const TETO_DE_PAGINAS = 50

// Junta todas as páginas de pessoas-elegiveis. `buscarPagina(n)` devolve { ok, status, dados }.
// Devolve { ok: true, pessoas } ou, se qualquer página falhar, só { ok: false, status }: nunca uma lista parcial.
// Passar do teto de páginas sem terminar também é falha, com status 0 (não veio de uma resposta HTTP).
export async function buscarTodasElegiveis(buscarPagina) {
  const pessoas = []
  const vistos = new Set()

  for (let pagina = 1; pagina <= TETO_DE_PAGINAS; pagina++) {
    const resposta = await buscarPagina(pagina)
    const recebidas = resposta.dados?.pessoas
    if (!resposta.ok || !Array.isArray(recebidas)) {
      return { ok: false, status: resposta.status }
    }

    // A paginação é por posição. Se alguém entrar no meio da leitura, quem já veio na página anterior
    // reaparece e não entra de novo; se alguém sair do vínculo, a pessoa seguinte pode ser pulada.
    // É improvável aqui (a lista é curta e a leitura dura instantes), e uma nova leitura traz tudo.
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
  return { ok: false, status: 0 }
}
