import { t } from '../i18n/idioma.js'
import { dataEHora } from './data.js'

// Regras puras da lista "Minhas ocorrências" do morador (ORB-145).
export const FALHA_AO_CARREGAR = t('Não foi possível carregar suas ocorrências.')
export const SEM_ACESSO_CONDOMINIO = t('Sua conta não tem acesso ao condomínio deste link.')

export function lerCondominioIdDaUrl(valor) {
  if (typeof valor !== 'string' || !/^[1-9][0-9]{0,8}$/.test(valor)) {
    return null
  }
  return valor
}

// Decide qual condomínio exibir a partir dos vínculos de morador e do parâmetro `?condominio=`.
// Condomínio fora dos vínculos gera `sem_acesso` sem trocar para outro; sem nenhum vínculo de morador,
// indica redirecionamento para a fila.
export function decidirCondominio(condominios, parametroUrl) {
  if (condominios.length === 0) {
    return { estado: 'sem_vinculo_morador', condominio: null }
  }
  if (parametroUrl === null) {
    return { estado: 'ativo', condominio: condominios[0] }
  }
  const idValido = lerCondominioIdDaUrl(parametroUrl)
  const escolhido = idValido ? condominios.find((item) => item.id === idValido) ?? null : null
  if (!escolhido) {
    return { estado: 'sem_acesso', condominio: null }
  }
  return { estado: 'ativo', condominio: escolhido }
}

function itemValido(item) {
  return (
    typeof item?.numero === 'string' &&
    typeof item.resumo === 'string' &&
    typeof item.status === 'string' &&
    typeof item.ultima_atualizacao === 'string'
  )
}

export function extrairPagina(resposta, agora = new Date()) {
  const dados = resposta?.dados
  const ocorrencias = dados?.ocorrencias
  const total = dados?.total
  const porPagina = dados?.por_pagina

  if (
    !resposta?.ok ||
    dados?.papel !== 'morador' ||
    !Array.isArray(ocorrencias) ||
    !Number.isInteger(total) ||
    !Number.isInteger(porPagina) ||
    !ocorrencias.every(itemValido)
  ) {
    return { ok: false, status: resposta?.status ?? 0 }
  }

  const itens = ocorrencias.map((item) => ({
    id: item.numero,
    numero: item.numero,
    resumo: item.resumo,
    status: item.status,
    ultimaAtualizacao: item.ultima_atualizacao,
    ultimaAtualizacaoTexto: dataEHora(item.ultima_atualizacao, agora),
  }))

  return { ok: true, itens, total, porPagina }
}

// Com a ordem por última atualização, um item atualizado entre uma página e outra pode reaparecer.
export function mesclarPaginas(anteriores, novas) {
  const carregados = new Set(anteriores.map((item) => item.id))
  const adicionadas = novas.filter((item) => !carregados.has(item.id))
  return { itens: [...anteriores, ...adicionadas], adicionadas }
}
