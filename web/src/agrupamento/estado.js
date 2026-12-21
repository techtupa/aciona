import { t } from '../i18n/idioma.js'
// Agrupamento de relatos na fila (ORB-92): o estado da sugestão e dos incidentes, sem React.

// O valor é o fim do caminho da rota.
export const CONFIRMAR = 'confirmacao'
export const REJEITAR = 'rejeicao'

export const TEXTOS = {
  selo: t('Sugestão de agrupamento'),
  daIa: t('Sugerido pela IA'),
  confirmar: t('Confirmar agrupamento'),
  confirmando: t('Confirmando…'),
  rejeitar: t('Rejeitar sugestão'),
  rejeitando: t('Rejeitando…'),
  confirmado: t('Agrupamento confirmado'),
  rejeitada: t('Sugestão rejeitada. Os relatos seguem separados.'),
  mudou: t('Esta sugestão mudou. Confira os relatos antes de decidir.'),
  falhaAoDecidir: t('Não foi possível salvar. Tente novamente.'),
  falhaNaCarga: t('Não foi possível carregar os agrupamentos.'),
  tentarNovamente: t('Tentar novamente'),
  carregados: t('Agrupamentos carregados.'),
  relatosVinculados: t('Relatos vinculados'),
  outrosRelatos: t('Outros relatos'),
  semOutrosRelatos: t('Nenhum outro relato'),
}

export const ACAO = {
  CARREGOU: 'carregou',
  ANALISOU: 'analisou',
  TENTAR_DE_NOVO: 'tentar_de_novo',
  DECIDIR: 'decidir',
  DECIDIU: 'decidiu',
}

// `versao` pede uma nova leitura das sugestões e dos incidentes; `versaoDaFila`, da fila.
export function estadoInicial() {
  return {
    versao: 0,
    versaoDaFila: 0,
    sugestoes: null,
    incidentes: [],
    falhaNaCarga: false,
    tentandoDeNovo: false,
    enviando: null,
    falhaDaDecisao: null,
    aviso: null,
    semSessao: false,
  }
}

function carregou(estado, { versao, sugestoes, incidentes }) {
  if (versao !== estado.versao) return estado
  if (sugestoes.status === 401 || incidentes.status === 401) return { ...estado, semSessao: true }
  const novasSugestoes = sugestoes.ok ? sugestoes.dados?.sugestoes : null
  const novosIncidentes = incidentes.ok ? incidentes.dados?.incidentes : null
  const falhaNaCarga = !novasSugestoes || !novosIncidentes
  // O botão da nova tentativa sai com a falha: o aviso recebe o foco.
  const recuperou = estado.tentandoDeNovo && !falhaNaCarga
  return {
    ...estado,
    sugestoes: novasSugestoes ?? estado.sugestoes ?? [],
    incidentes: novosIncidentes ?? estado.incidentes,
    falhaNaCarga,
    tentandoDeNovo: false,
    aviso: recuperou ? { texto: TEXTOS.carregados, erro: false } : estado.aviso,
  }
}

function decidiu(estado, { resposta }) {
  const { id, decisao } = estado.enviando
  const livre = { ...estado, enviando: null }
  if (resposta.status === 401) return { ...livre, semSessao: true }

  const mudou = resposta.status === 409 || resposta.status === 404
  if (!resposta.ok && !mudou) {
    return { ...livre, falhaDaDecisao: { id, vez: (estado.falhaDaDecisao?.vez ?? 0) + 1 } }
  }

  const confirmou = decisao === CONFIRMAR
  const texto = mudou ? TEXTOS.mudou : confirmou ? TEXTOS.confirmado : TEXTOS.rejeitada
  return {
    ...livre,
    aviso: { texto, erro: mudou },
    falhaDaDecisao: null,
    sugestoes: mudou ? estado.sugestoes : estado.sugestoes.filter((sugestao) => sugestao.id !== id),
    versao: estado.versao + 1,
    versaoDaFila: estado.versaoDaFila + (mudou || confirmou ? 1 : 0),
  }
}

export function reducer(estado, acao) {
  switch (acao.tipo) {
    case ACAO.CARREGOU:
      return carregou(estado, acao)
    case ACAO.ANALISOU: {
      const sugestoes = acao.resposta.ok ? acao.resposta.dados?.sugestoes : null
      // A análise é um extra: se falhar, ou se a pessoa já decidiu algo, a tela fica como está.
      return sugestoes && acao.versao === estado.versao ? { ...estado, sugestoes } : estado
    }
    case ACAO.TENTAR_DE_NOVO:
      return { ...estado, tentandoDeNovo: true, versao: estado.versao + 1 }
    case ACAO.DECIDIR: {
      if (estado.enviando) return estado
      const { id, base } = acao.sugestao
      return { ...estado, aviso: null, enviando: { id, base, decisao: acao.decisao } }
    }
    case ACAO.DECIDIU:
      return decidiu(estado, acao)
    default:
      return estado
  }
}

export function textoDaContagem(total) {
  return t('Incidente · {} {}', total, total === 1 ? t('relato vinculado') : t('relatos vinculados'))
}

export function localDoIncidente(relatos, condominio) {
  const locais = new Set(relatos.map((relato) => relato.local))
  return locais.size === 1 ? `${[...locais][0]} · ${condominio}` : condominio
}

// Os incidentes abertos no mobile. Fica fora do componente para a lista continuar aberta quando a
// pessoa volta de um relato; recarregar a página recolhe tudo.
const abertos = new Set()

export const estaAberto = (id) => abertos.has(id)

export function lembrarAberto(id, aberto) {
  if (aberto) abertos.add(id)
  else abertos.delete(id)
}
