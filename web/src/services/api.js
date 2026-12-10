// O `?.` deixa os testes do Node (sem Vite) importarem este arquivo.
const API_URL = import.meta.env?.VITE_API_URL

// Chama a API do Aciona com o token da pessoa.
// Nunca lança erro: devolve { ok, status, dados }, e status 0 quando a resposta não chegou, por falha de
// rede, cancelamento ou prazo estourado. Estourar o prazo não desfaz o que a API já fez: um PUT repetido
// depois disso pode voltar 409.
export async function chamarApi(caminho, token, opcoes = {}, prazoMs = 15_000) {
  const prazo = AbortSignal.timeout(prazoMs)
  const signal = opcoes.signal ? AbortSignal.any([opcoes.signal, prazo]) : prazo
  const semResposta = { ok: false, status: 0, dados: null }
  let resposta
  try {
    resposta = await fetch(`${API_URL}${caminho}`, {
      ...opcoes,
      signal,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(opcoes.body ? { 'Content-Type': 'application/json' } : {}),
      },
    })
  } catch {
    return semResposta
  }
  let dados = null
  try {
    dados = await resposta.json()
  } catch {
    if (signal.aborted) return semResposta
  }
  return { ok: resposta.ok, status: resposta.status, dados }
}

// Junta ao caminho só os parâmetros que vieram: os ausentes ficam com o padrão da API.
function comParametros(caminho, parametros) {
  const informados = Object.entries(parametros).filter(([, valor]) => valor !== undefined)
  const consulta = new URLSearchParams(informados).toString()
  return consulta ? `${caminho}?${consulta}` : caminho
}

// GET /meus-condominios: os condomínios da pessoa e o papel dela em cada um.
// `papel` aceita mais de um, separados por vírgula.
export function buscarMeusCondominios(token, { papel, porPagina } = {}) {
  return chamarApi(comParametros('/meus-condominios', { papel, por_pagina: porPagina }), token)
}

// POST /ocorrencias/sugestao-perguntas: avalia local e descrição antes do registro
// e devolve até 2 perguntas curtas opcionais (status: com_perguntas | sem_perguntas | indisponivel).
export function sugerirPerguntas(token, { condominio_id, local, descricao }, opcoes = {}) {
  return chamarApi('/ocorrencias/sugestao-perguntas', token, {
    ...opcoes,
    method: 'POST',
    body: JSON.stringify({
      condominio_id: Number(condominio_id),
      local,
      descricao,
    }),
  })
}

// POST /ocorrencias: grava uma nova ocorrência.
// Em repetição com o mesmo id_solicitacao, a API devolve 200 com { numero, ja_existia: true }.
export function criarOcorrencia(
  token,
  { condominio_id, local, descricao, id_solicitacao, complementos },
) {
  const corpo = {
    condominio_id: Number(condominio_id),
    local,
    descricao,
    id_solicitacao,
  }
  if (Array.isArray(complementos) && complementos.length > 0) {
    corpo.complementos = complementos
  }
  return chamarApi('/ocorrencias', token, {
    method: 'POST',
    body: JSON.stringify(corpo),
  })
}

// GET /ocorrencias: a fila de um condomínio, das mais recentes para as mais antigas.
// Cada página traz até 20.
export function buscarOcorrencias(token, condominioId, pagina = 1) {
  return chamarApi(`/ocorrencias?condominio_id=${condominioId}&pagina=${pagina}`, token)
}

// GET /ocorrencias/{numero}: o relato completo e os complementos de uma ocorrência, só para o síndico.
export function buscarDetalheDaOcorrencia(token, numero) {
  return chamarApi(`/ocorrencias/${encodeURIComponent(numero)}`, token)
}

export function revisarPrioridade(token, numero, { nivel, justificativa, versao = null }) {
  return chamarApi(`/ocorrencias/${encodeURIComponent(numero)}/prioridade`, token, {
    method: 'PATCH',
    body: JSON.stringify({ nivel, justificativa, versao }),
  })
}

// GET /ocorrencias/{numero}/encaminhamento: status, classificação, responsável e quem encaminhou.
export function buscarEncaminhamento(token, numero) {
  return chamarApi(`/ocorrencias/${encodeURIComponent(numero)}/encaminhamento`, token)
}

// PUT /ocorrencias/{numero}/encaminhamento: { acao: 'assumir' } ou { acao: 'delegar', usuario_id }.
// Ao assumir, usuario_id não pode ir, nem como null.
export function encaminharOcorrencia(token, numero, corpo) {
  return chamarApi(`/ocorrencias/${encodeURIComponent(numero)}/encaminhamento`, token, {
    method: 'PUT',
    body: JSON.stringify(corpo),
  })
}

// POST /ocorrencias/{numero}/conclusao: { nota }. Marca como resolvida e devolve a solução e o histórico.
export function concluirOcorrencia(token, numero, corpo) {
  return chamarApi(`/ocorrencias/${encodeURIComponent(numero)}/conclusao`, token, {
    method: 'POST',
    body: JSON.stringify(corpo),
  })
}

// GET /meu-perfil: o nome de quem está logado.
export function buscarMeuPerfil(token) {
  return chamarApi('/meu-perfil', token)
}

// GET /areas: consulta o catálogo oficial de áreas e categorias.
export function buscarAreas(token) {
  return chamarApi('/areas', token)
}

// POST /ocorrencias/{numero}/sugestao-categoria: pede à API a sugestão de categoria (ORB-87).
// Sem corpo. O pedido segue mesmo se a pessoa sair da página logo depois de ver o protocolo.
// A rota é idempotente: se já houver sugestão ou decisão do síndico, devolve o estado atual sem chamar a IA.
export function sugerirCategoria(token, numero) {
  return chamarApi(`/ocorrencias/${encodeURIComponent(numero)}/sugestao-categoria`, token, {
    method: 'POST',
    keepalive: true,
  })
}

// PATCH /ocorrencias/:numero/categoria:
// confirma ou corrige a categoria escolhida pelo síndico.
export function classificarOcorrencia(token, numero, categoria) {
  return chamarApi(
    `/ocorrencias/${numero}/categoria`,
    token,
    {
      method: 'PATCH',
      body: JSON.stringify({ categoria }),
    },
  )
}

// GET /condominios/{id}/responsaveis: cada área ativa com o responsável vigente, ou null.
export function buscarResponsaveis(token, condominioId) {
  return chamarApi(`/condominios/${condominioId}/responsaveis`, token)
}

// GET /condominios/{id}/pessoas-elegiveis: uma página das pessoas elegíveis, com as áreas de cada uma.
// Com `areaId`, só quem atende a área; com `areaPrimeiro`, todos, e quem a atende vem antes.
export function buscarPessoasElegiveis(
  token,
  condominioId,
  { pagina, porPagina, areaId, areaPrimeiro } = {},
) {
  const parametros = { pagina, por_pagina: porPagina, area_id: areaId, area_primeiro: areaPrimeiro }
  return chamarApi(comParametros(`/condominios/${condominioId}/pessoas-elegiveis`, parametros), token)
}

// PUT /condominios/{id}/areas/{area}/responsavel: associa ou substitui o responsável da área.
// designacao_atual_id é o designacao_id que a tela viu, ou null se a área estava sem responsável.
// Se outra pessoa mudou a área nesse meio tempo, a API responde 409 responsavel_alterado.
export function definirResponsavel(token, condominioId, areaId, { usuario_id, designacao_atual_id }) {
  return chamarApi(`/condominios/${condominioId}/areas/${areaId}/responsavel`, token, {
    method: 'PUT',
    body: JSON.stringify({ usuario_id, designacao_atual_id }),
  })
}

// DELETE /condominios/{id}/areas/{area}/responsavel?designacao_id=: desassocia o responsável atual.
export function removerResponsavel(token, condominioId, areaId, designacaoId) {
  return chamarApi(
    `/condominios/${condominioId}/areas/${areaId}/responsavel?designacao_id=${designacaoId}`,
    token,
    { method: 'DELETE' },
  )
}

// GET /condominios/{id}/sugestoes-agrupamento: as sugestões de agrupamento pendentes (ORB-91).
export function buscarSugestoesDeAgrupamento(token, condominioId) {
  return chamarApi(`/condominios/${condominioId}/sugestoes-agrupamento`, token)
}

// POST /condominios/{id}/sugestoes-agrupamento/analisar: procura relatos para agrupar e devolve as pendentes.
export function analisarAgrupamento(token, condominioId) {
  return chamarApi(`/condominios/${condominioId}/sugestoes-agrupamento/analisar`, token, { method: 'POST' })
}

// POST /condominios/{id}/sugestoes-agrupamento/{sugestao}/confirmacao ou /rejeicao, com a base vista na tela.
// Se o conjunto mudou nesse meio tempo, a API responde 409 sugestao_alterada.
export function decidirAgrupamento(token, condominioId, sugestaoId, decisao, base) {
  return chamarApi(`/condominios/${condominioId}/sugestoes-agrupamento/${sugestaoId}/${decisao}`, token, {
    method: 'POST',
    body: JSON.stringify({ base }),
  })
}

// GET /condominios/{id}/incidentes: os incidentes ativos com os relatos vinculados.
export function buscarIncidentes(token, condominioId) {
  return chamarApi(`/condominios/${condominioId}/incidentes`, token)
}
