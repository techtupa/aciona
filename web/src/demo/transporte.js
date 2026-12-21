import { estadoInicial, simular, aplicarTriagem } from './simulador.js'
import { lerDados, gravarDados, papelAtual, geracao } from './sessao.js'
import { consultarDemo, informar, online } from './ia.js'
import { idioma } from '../i18n/idioma.js'

const cancelado = { ok: false, status: 0, dados: null }
const pendentes = new Map()

// Somente dois passos do morador usam a rede. O resto continua na aba.
async function processar(caminho, papel, opcoes, corpo, etapa) {
  const inicio = geracao()
  const resultado = simular(lerDados() ?? estadoInicial(), caminho, papel, opcoes)
  if (!resultado.ok || resultado.dados.ja_existia) return resultado
  const resposta = await consultarDemo(etapa, corpo, idioma, fetch, opcoes.signal)
  if (inicio !== geracao() || papel !== papelAtual() || opcoes.signal?.aborted) return cancelado
  informar(resposta.modo)
  if (etapa === 'perguntas') {
    if (!resposta.dados) return resultado
    const { perguntas } = resposta.dados
    return { ...resultado, dados: { perguntas, status: perguntas.length ? 'com_perguntas' : 'sem_perguntas' } }
  }
  // Relê após a chamada para não sobrescrever alterações feitas enquanto a IA respondia.
  const estado = lerDados() ?? estadoInicial()
  const criado = simular(estado, caminho, papel, opcoes)
  if (criado.ok && !criado.dados.ja_existia) {
    if (resposta.dados) aplicarTriagem(estado.relatos[0], resposta.dados)
    gravarDados(estado)
  }
  return criado
}

export async function chamarApi(caminho, papel, opcoes = {}) {
  if (!papel || papel !== papelAtual()) return { ok: false, status: 401, dados: null }
  try {
    if (online && papel === 'morador' && opcoes.method === 'POST') {
      const perguntas = caminho === '/ocorrencias/sugestao-perguntas'
      if (perguntas || caminho === '/ocorrencias') {
        const corpo = JSON.parse(opcoes.body)
        if (perguntas) return await processar(caminho, papel, opcoes, corpo, 'perguntas')
        const id = corpo.id_solicitacao
        if (pendentes.has(id)) return await pendentes.get(id)
        const tarefa = processar(caminho, papel, opcoes, corpo, 'triagem')
        pendentes.set(id, tarefa)
        try { return await tarefa } finally { pendentes.delete(id) }
      }
    }
    const estado = lerDados() ?? estadoInicial()
    const resultado = simular(estado, caminho, papel, opcoes)
    if (resultado.ok) gravarDados(estado)
    return resultado
  } catch {
    return cancelado
  }
}
