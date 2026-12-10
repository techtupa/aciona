import { ACAO } from './estado.js'

// Traduz o que a API respondeu na ação que o reducer entende. A página de pessoas elegíveis usa o
// `acaoDasPessoas` da tela de responsáveis.

const temEncaminhamento = (dados) =>
  typeof dados?.status === 'string' && 'responsavel' in dados && Boolean(dados.classificacao)

// `detalhe` só vem quando a ocorrência está resolvida: dele saem a solução e o histórico.
export function acaoDaCarga(cargaId, { encaminhamento, areas, responsaveis, perfil, detalhe }) {
  const leituras = [encaminhamento, areas, responsaveis, perfil, ...(detalhe ? [detalhe] : [])]
  if (
    leituras.every((leitura) => leitura.ok) &&
    temEncaminhamento(encaminhamento.dados) &&
    Array.isArray(areas.dados?.areas) &&
    Array.isArray(responsaveis.dados?.areas) &&
    perfil.dados
  ) {
    return {
      tipo: ACAO.CARREGAR_OK,
      cargaId,
      dados: encaminhamento.dados,
      areas: areas.dados.areas,
      designacoes: responsaveis.dados.areas,
      nome: perfil.dados.nome_completo ?? null,
      fim: detalhe
        ? { conclusao: detalhe.dados?.conclusao ?? null, historico: detalhe.dados?.historico ?? [] }
        : null,
    }
  }
  // Sessão vencida em qualquer leitura leva ao login; senão vale a falha do encaminhamento.
  const falha = encaminhamento.ok ? leituras.find((leitura) => !leitura.ok) : encaminhamento
  const status = leituras.some((leitura) => leitura.status === 401) ? 401 : (falha?.status ?? 200)
  return { tipo: ACAO.CARREGAR_FALHA, cargaId, status }
}

export function acaoDoEnvio(pedido, { ok, status, dados }) {
  if (ok && temEncaminhamento(dados)) return { tipo: ACAO.ENVIO_OK, pedidoId: pedido.id, dados }
  return { tipo: ACAO.ENVIO_FALHA, pedidoId: pedido.id, status, dados }
}

export function acaoDaConclusao(pedido, { ok, status, dados }) {
  if (ok && dados?.status === 'resolvida' && Array.isArray(dados.historico)) {
    return { tipo: ACAO.CONCLUSAO_OK, pedidoId: pedido.id, dados }
  }
  return { tipo: ACAO.CONCLUSAO_FALHA, pedidoId: pedido.id, status, dados }
}
