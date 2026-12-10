import { ACAO } from './estado.js'

// Traduz o que a API respondeu na ação que o reducer entende.

// O sucesso só vale com a confirmação da API: salvar traz o responsável, remover traz null.
export function acaoDoEnvio(pedido, resposta) {
  const { ok, status, dados } = resposta
  const confirmado =
    ok && (pedido.envio === 'salvar' ? Boolean(dados?.responsavel) : dados?.responsavel === null)
  if (confirmado) return { tipo: ACAO.ENVIO_OK, pedidoId: pedido.id, responsavel: dados.responsavel }
  return { tipo: ACAO.ENVIO_FALHA, pedidoId: pedido.id, status, dados }
}

// `elegiveis` é a consulta de uma pessoa só: dela a tela usa o total do condomínio.
export function acaoDaCarga(cargaId, responsaveis, elegiveis) {
  const areas = responsaveis.dados?.areas
  const pessoas = elegiveis.dados?.pessoas
  const temAreas = responsaveis.ok && Array.isArray(areas)
  if (temAreas && elegiveis.ok && Array.isArray(pessoas)) {
    // Quando o banco não informa o total, vale o que veio.
    const temElegivel = (elegiveis.dados.total ?? pessoas.length) > 0
    return { tipo: ACAO.CARREGAR_OK, cargaId, areas, temElegivel }
  }
  // Sessão vencida em qualquer leitura leva ao login; senão vale o primeiro status de erro.
  const status = [responsaveis.status, elegiveis.status].includes(401)
    ? 401
    : !temAreas
      ? responsaveis.status
      : elegiveis.status
  return { tipo: ACAO.CARREGAR_FALHA, cargaId, status }
}

// Uma página das pessoas que atendem a área, para o `pedido` que a buscou.
export function acaoDasPessoas(pedido, { ok, status, dados }) {
  if (ok && Array.isArray(dados?.pessoas) && Number.isInteger(dados.por_pagina)) {
    const { pessoas, total, por_pagina: porPagina } = dados
    return { tipo: ACAO.PESSOAS_OK, listaId: pedido.id, pessoas, total, porPagina }
  }
  return { tipo: ACAO.PESSOAS_FALHA, listaId: pedido.id, status }
}
