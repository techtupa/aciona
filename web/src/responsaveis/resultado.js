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

// `elegiveis` é o resultado de buscarTodasElegiveis: { ok, pessoas } ou { ok: false, status }.
export function acaoDaCarga(cargaId, responsaveis, elegiveis) {
  if (responsaveis.ok && Array.isArray(responsaveis.dados?.areas) && elegiveis.ok) {
    return {
      tipo: ACAO.CARREGAR_OK,
      cargaId,
      areas: responsaveis.dados.areas,
      pessoas: elegiveis.pessoas,
    }
  }
  // Sessão vencida em qualquer leitura leva ao login; senão vale o primeiro status de erro.
  const status = [responsaveis.status, elegiveis.status].includes(401)
    ? 401
    : !responsaveis.ok || !Array.isArray(responsaveis.dados?.areas)
      ? responsaveis.status
      : elegiveis.status
  return { tipo: ACAO.CARREGAR_FALHA, cargaId, status }
}
