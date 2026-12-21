import { t } from '../i18n/idioma.js'
export const LIMITE_LOCAL = 120
export const LIMITE_DESCRICAO = 2000
export const LIMITE_PERGUNTA = 160
export const LIMITE_RESPOSTA = 500
export const MAX_PERGUNTAS = 2

export function validarRelato(local, descricao) {
  const localLimpo = typeof local === 'string' ? local.trim() : ''
  const descricaoLimpa = typeof descricao === 'string' ? descricao.trim() : ''
  const erros = {}

  if (!localLimpo) {
    erros.local = t('Informe o local da ocorrência.')
  } else if (localLimpo.length > LIMITE_LOCAL) {
    erros.local = t('Use no máximo {} caracteres.', LIMITE_LOCAL)
  }

  if (!descricaoLimpa) {
    erros.descricao = t('Informe a descrição da ocorrência.')
  } else if (descricaoLimpa.length > LIMITE_DESCRICAO) {
    erros.descricao = t('Use no máximo {} caracteres.', LIMITE_DESCRICAO)
  }

  return { erros, localLimpo, descricaoLimpa }
}

// Adapta string[] do backend para [{ id, texto }] esperado por PerguntasComplementares.
export function adaptarPerguntas(perguntas) {
  if (!Array.isArray(perguntas)) {
    return []
  }

  const validas = []
  for (const item of perguntas) {
    if (typeof item !== 'string') continue
    const texto = item.trim()
    if (!texto || texto.length > LIMITE_PERGUNTA) continue
    validas.push(texto)
    if (validas.length === MAX_PERGUNTAS) break
  }

  return validas.map((texto, indice) => ({
    id: `pergunta-${indice + 1}`,
    texto,
  }))
}

export function validarRespostas(perguntas, respostas = {}) {
  if (!Array.isArray(perguntas) || perguntas.length === 0) {
    return {}
  }

  const erros = {}
  for (const pergunta of perguntas.slice(0, MAX_PERGUNTAS)) {
    const bruta = respostas?.[pergunta.id]
    if (typeof bruta !== 'string') continue
    const limpa = bruta.trim()
    if (limpa.length > LIMITE_RESPOSTA) {
      erros[pergunta.id] = t('Use no máximo {} caracteres.', LIMITE_RESPOSTA)
    }
  }
  return erros
}

// Monta a lista opcional de complementos apenas com perguntas respondidas (após trim).
export function montarComplementos(perguntas, respostas = {}) {
  if (!Array.isArray(perguntas) || perguntas.length === 0) {
    return []
  }

  const complementos = []
  for (const pergunta of perguntas.slice(0, MAX_PERGUNTAS)) {
    const textoPergunta = typeof pergunta?.texto === 'string' ? pergunta.texto.trim() : ''
    const bruta = respostas?.[pergunta?.id]
    const resposta = typeof bruta === 'string' ? bruta.trim() : ''
    if (!textoPergunta || !resposta) continue
    complementos.push({ pergunta: textoPergunta, resposta })
  }
  return complementos
}

export function temRespostaPreenchida(perguntas, respostas = {}) {
  return montarComplementos(perguntas, respostas).length > 0
}
