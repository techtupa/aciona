import { idioma } from '../i18n/idioma.js'

// Os registros fictícios permanecem nesta aba.
const morador = { usuario_id: 'resident', nome_completo: 'Alex Costa' }
const sindico = { usuario_id: 'manager', nome_completo: 'Sam Martins' }
const predio = { id: 1, nome: 'Vista Park' }
const areas = [
  { id: 1, nome: 'Hidráulica', categorias: [{ slug: 'hidraulica', nome: 'Vazamentos e hidráulica' }] },
  { id: 2, nome: 'Elétrica', categorias: [{ slug: 'eletrica', nome: 'Elétrica e iluminação' }] },
  { id: 3, nome: 'Geral e triagem', categorias: [{ slug: 'outros', nome: 'Outros' }] },
]
const prestador = { usuario_id: 'maintenance', nome_completo: 'Taylor Lima', areas }
const niveis = { baixa: 'Baixa', media: 'Média', alta: 'Alta', urgente: 'Urgente' }
const agora = () => new Date().toISOString()
const resposta = (dados, status = 200) => ({ ok: status < 400, status, dados: structuredClone(dados) })
const falha = (status, error) => resposta({ error }, status)

function relato(numero, { local, descricao, complementos = [], id_solicitacao }) {
  const criado_em = agora()
  const texto = (local + ' ' + descricao).toLowerCase()
  const area = /water|leak|pipe|água|vazamento|cano/.test(texto) ? areas[0]
    : /light|power|lamp|luz|lâmpada|elétric/.test(texto) ? areas[1] : areas[2]
  const vigente = { nivel: 'media', nome: 'Média' }
  return {
    numero, local, descricao, complementos, id_solicitacao, resumo: descricao.slice(0, 120),
    registrado_por: morador, condominio_id: predio.id, condominio: predio.nome,
    criado_em, ultima_atualizacao: criado_em, status: 'registrada', em_incidente: false,
    responsavel: null, encaminhamento: null, conclusao: null,
    classificacao: { estado: 'sugerida', sugestao: { ...area.categorias[0] } },
    prioridade: { vigente, origem: 'ia', decisao: null, versao: 1,
      sugestao: { estado: 'sugerida', ...vigente } },
    historico: [{ tipo: 'registro', autor: morador, criado_em }],
  }
}

function exemplo(en) {
  return {
    local: en ? 'Garage ramp' : 'Rampa da garagem',
    descricao: en ? 'Water is leaking from a pipe above the garage ramp.'
      : 'Um cano está vazando sobre a rampa da garagem.',
  }
}

export function estadoInicial() {
  return {
    areas: areas.map(area => ({ area, responsavel: null })),
    relatos: [relato('AC-0017', exemplo(false))],
  }
}

export function aplicarTriagem(item, { categoria, prioridade }) {
  const escolha = areas.flatMap(a => a.categorias).find(c => c.slug === categoria.categoria)
  item.classificacao = escolha
    ? { estado: 'sugerida', sugestao: { ...escolha, motivo: categoria.motivo } }
    : { estado: 'a_classificar', sugestao: null }
  const nivel = prioridade.prioridade
  const vigente = Object.hasOwn(niveis, nivel) ? { nivel, nome: niveis[nivel] } : null
  item.prioridade = { ...item.prioridade, vigente, origem: vigente ? 'ia' : null,
    sugestao: { estado: vigente ? 'sugerida' : 'revisao_humana', ...vigente, motivo: prioridade.motivo } }
  item.iaReal = true
}

function localizar(item, en) {
  if (item.iaReal) return
  if (item.numero === 'AC-0017') {
    const dados = exemplo(en)
    Object.assign(item, dados, { resumo: dados.descricao })
  }
  item.classificacao.sugestao.motivo = en ? 'Simulated category based on keywords.'
    : 'Categoria simulada por palavras-chave.'
  item.prioridade.sugestao.motivo = en ? 'Simulated priority. Verify the risk on site.'
    : 'Prioridade simulada. Verifique o risco no local.'
  // Preservar as perguntas que o morador realmente respondeu.
}

const pergunta = en => en ? 'When did you first notice the issue?' : 'Quando você percebeu o problema?'

function visao(item, papel, fila = false) {
  const { numero, resumo, status, ultima_atualizacao, conclusao, condominio_id, prioridade } = item
  if (papel === 'morador') return { papel, numero, resumo, status, ultima_atualizacao, conclusao, condominio_id }
  return fila ? { ...item, papel, prioridade: prioridade.sugestao,
    prioridade_vigente: prioridade.vigente && { ...prioridade.vigente, origem: prioridade.origem } } : { ...item, papel }
}

function atualizar(item, acao, corpo) {
  if (item.status === 'resolvida') return falha(409, 'ocorrencia_resolvida')
  const criado_em = agora()
  const evento = { tipo: acao, criado_em, autor: sindico }
  if (acao === 'prioridade') {
    const { nivel, justificativa, versao } = corpo
    const p = item.prioridade
    if (versao !== p.versao) return falha(409, 'prioridade_alterada')
    if (!Object.hasOwn(niveis, nivel) || !justificativa?.trim()) return falha(400)
    if (p.decisao?.nivel === nivel) return resposta({ ...item, alterado: false })
    const vigente = { nivel, nome: niveis[nivel] }
    item.prioridade = { ...p, vigente, origem: 'sindico', versao: versao + 1,
      decisao: { ...vigente, justificativa } }
    item.historico.push({ ...evento, justificativa, prioridade_anterior: p.vigente, prioridade_nova: vigente })
  } else if (acao === 'categoria') {
    const categoria = areas.flatMap(a => a.categorias).find(c => c.slug === corpo.categoria)
    if (!categoria) return falha(400)
    const { sugestao } = item.classificacao
    item.classificacao = { sugestao, categoria, estado: categoria.slug === sugestao?.slug ? 'confirmada' : 'corrigida' }
  } else if (acao === 'encaminhamento') {
    if (item.responsavel) return falha(409, 'responsavel_alterado')
    if (corpo.acao !== 'assumir' && (corpo.acao !== 'delegar' || corpo.usuario_id !== prestador.usuario_id)) return falha(400)
    item.responsavel = corpo.acao === 'assumir' ? sindico : prestador
    item.encaminhamento = { ...evento, responsavel: item.responsavel }
    item.status = 'em_andamento'
    item.historico.push(item.encaminhamento)
  } else if (acao === 'conclusao') {
    if (!corpo.nota?.trim()) return falha(400)
    item.conclusao = { ...evento, nota: corpo.nota }
    item.status = 'resolvida'
    item.historico.push(evento)
  } else return falha(404)
  item.ultima_atualizacao = criado_em
  return resposta({ ...item, alterado: true })
}

function administracao(estado, rota, method, corpo, consulta) {
  if (rota === '/areas') return resposta({ areas })
  if (rota === '/condominios/1/responsaveis') return resposta({ areas: estado.areas })
  if (rota === '/condominios/1/pessoas-elegiveis') return resposta({ pessoas: [prestador], total: 1, por_pagina: 20 })
  if (rota === '/condominios/1/incidentes') return resposta({ incidentes: [] })
  if (/^\/condominios\/1\/sugestoes-agrupamento(\/analisar)?$/.test(rota)) return resposta({ sugestoes: [] })
  const id = rota.match(/^\/condominios\/1\/areas\/(\d+)\/responsavel$/)?.[1]
  const item = estado.areas.find(a => String(a.area.id) === id)
  if (!item || !['PUT', 'DELETE'].includes(method)) return falha(404)
  const atual = method === 'PUT' ? corpo.designacao_atual_id : consulta.get('designacao_id')
  if (String(atual) !== String(item.responsavel?.designacao_id ?? null)) return falha(409, 'responsavel_alterado')
  if (method === 'PUT' && corpo.usuario_id !== prestador.usuario_id) return falha(400)
  item.responsavel = method === 'PUT' ? { ...prestador, designacao_id: crypto.randomUUID() } : null
  return resposta(item)
}

export function simular(estado, caminho, papel, { method = 'GET', body } = {}, lang = idioma) {
  const en = lang === 'en'
  if (!['sindico', 'morador'].includes(papel)) return falha(401)
  const [rota, busca] = caminho.split('?')
  const consulta = new URLSearchParams(busca)
  const corpo = body ? JSON.parse(body) : {}
  if (String(corpo.condominio_id ?? consulta.get('condominio_id') ?? 1) !== '1') return falha(403)
  if (rota === '/meu-perfil') return resposta(papel === 'morador' ? morador : sindico)
  if (rota === '/meus-condominios') {
    const filtro = consulta.get('papel')
    const condominios = !filtro || filtro.split(',').includes(papel) ? [{ ...predio, papel }] : []
    return resposta({ condominios, total: condominios.length, por_pagina: 20 })
  }
  if (rota === '/ocorrencias/sugestao-perguntas') return resposta({
    status: 'com_perguntas', perguntas: [pergunta(en)],
  })
  const { relatos } = estado
  if (rota === '/ocorrencias' && method === 'POST') {
    if (papel !== 'morador') return falha(403)
    if (!corpo.id_solicitacao || !corpo.local?.trim() || !corpo.descricao?.trim()) return falha(400)
    const existente = relatos.find(r => r.id_solicitacao === corpo.id_solicitacao)
    if (existente) return resposta({ numero: existente.numero, ja_existia: true })
    const numero = 'AC-' + String(17 + relatos.length).padStart(4, '0')
    relatos.unshift(relato(numero, corpo))
    return resposta({ numero, ja_existia: false }, 201)
  }
  for (const item of relatos) localizar(item, en)
  if (rota === '/ocorrencias' && method === 'GET') {
    const inicio = (Number(consulta.get('pagina') || 1) - 1) * 20
    return resposta({ papel, total: relatos.length, por_pagina: 20,
      ocorrencias: relatos.slice(inicio, inicio + 20).map(r => visao(r, papel, true)) })
  }
  const partes = rota.match(/^\/ocorrencias\/([^/]+)(?:\/([^/]+))?$/)
  if (!partes) return papel === 'sindico' ? administracao(estado, rota, method, corpo, consulta) : falha(403)
  const [, numero, acao] = partes
  const item = relatos.find(r => r.numero === numero)
  if (!item) return falha(404)
  if (!acao && method === 'GET') return resposta(visao(item, papel))
  if (acao === 'sugestao-categoria') return resposta({ classificacao: item.classificacao })
  if (papel !== 'sindico') return falha(403)
  if (acao === 'encaminhamento' && method === 'GET') return resposta(visao(item, papel))
  const metodos = { prioridade: 'PATCH', categoria: 'PATCH', encaminhamento: 'PUT', conclusao: 'POST' }
  return metodos[acao] === method ? atualizar(item, acao, corpo) : falha(404)
}
