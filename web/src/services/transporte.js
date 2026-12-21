import { idioma, t } from '../i18n/idioma.js'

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
        'Accept-Language': idioma,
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
  if (!resposta.ok && idioma === 'en' && dados) {
    if (dados.mensagem) dados.mensagem = t(dados.mensagem)
    for (const [campo, mensagem] of Object.entries(dados.campos ?? {})) {
      if (typeof mensagem === 'string') dados.campos[campo] = t(mensagem)
    }
  }
  return { ok: resposta.ok, status: resposta.status, dados }
}
