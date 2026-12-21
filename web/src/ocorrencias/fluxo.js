import { t } from '../i18n/idioma.js'
import {
  adaptarPerguntas,
  montarComplementos,
  temRespostaPreenchida,
  validarRelato,
  validarRespostas,
} from './perguntas.js'

export const ETAPA = {
  EDICAO: 'edicao',
  AVALIANDO: 'avaliando',
  PERGUNTAS: 'perguntas',
  ENVIANDO: 'enviando',
  CONFIRMADA: 'confirmada',
}

export const ACAO = {
  ATUALIZAR_LOCAL: 'atualizar_local',
  ATUALIZAR_DESCRICAO: 'atualizar_descricao',
  ATUALIZAR_RESPOSTA: 'atualizar_resposta',
  SUBMETER: 'submeter',
  AVALIACAO_RESULTADO: 'avaliacao_resultado',
  ENVIO_RESULTADO: 'envio_resultado',
  INICIAR_NOVO: 'iniciar_novo',
  TROCAR_CONDOMINIO: 'trocar_condominio',
}

export function estadoInicial({ avaliacaoSeq = 0, envioSeq = 0 } = {}) {
  return {
    etapa: ETAPA.EDICAO,
    local: '',
    descricao: '',
    relatoAvaliado: null,
    avaliacaoSeq,
    avaliacaoAtivaId: null,
    avaliacaoConcluida: false,
    perguntas: [],
    respostas: {},
    envioSeq,
    envioAtivoId: null,
    idSolicitacao: null,
    pedidoAvaliacao: null,
    pedidoEnvio: null,
    errosCampos: {},
    erroGeral: null,
    numeroConfirmado: '',
  }
}

function iniciarEnvio(estado, { localLimpo, descricaoLimpa, idSolicitacao, complementos }) {
  const envioId = estado.envioSeq + 1
  const idEfetivo = estado.idSolicitacao ?? idSolicitacao

  return {
    ...estado,
    etapa: ETAPA.ENVIANDO,
    avaliacaoAtivaId: null,
    pedidoAvaliacao: null,
    envioSeq: envioId,
    envioAtivoId: envioId,
    idSolicitacao: idEfetivo,
    pedidoEnvio: {
      id: envioId,
      local: localLimpo,
      descricao: descricaoLimpa,
      idSolicitacao: idEfetivo,
      complementos,
    },
    errosCampos: {},
    erroGeral: null,
  }
}

function erroSessaoExpirada(mensagem) {
  return {
    mensagem: mensagem
      ? t('{} Seu relato foi mantido.', mensagem)
      : t('Sua sessão expirou. Entre de novo; seu relato foi mantido.'),
    recuperavel: false,
    sessaoExpirada: true,
  }
}

function erroSemAcesso(mensagem) {
  return {
    mensagem: mensagem || t('Sua conta não tem acesso a este condomínio.'),
    recuperavel: false,
    sessaoExpirada: false,
  }
}

function mapearErro400(dados) {
  const campos = dados?.campos
  if (!campos || typeof campos !== 'object') {
    return {
      errosCampos: {},
      erroGeral: {
        mensagem: dados?.mensagem || t('Confira os dados informados e tente novamente.'),
        recuperavel: false,
        sessaoExpirada: false,
      },
      resetarId: false,
    }
  }

  const errosCampos = {}
  if (campos.local) errosCampos.local = campos.local
  if (campos.descricao) errosCampos.descricao = campos.descricao
  if (campos.complementos) errosCampos.complementosGeral = campos.complementos

  const semErroDeCampo = Object.keys(errosCampos).length === 0
  const mensagemGeral = campos.condominio_id || campos.categoria || campos.id_solicitacao || (
    semErroDeCampo ? dados?.mensagem : ''
  )

  return {
    errosCampos,
    erroGeral: mensagemGeral
      ? { mensagem: mensagemGeral, recuperavel: false, sessaoExpirada: false }
      : null,
    resetarId: Boolean(campos.id_solicitacao),
  }
}

function aoAtualizarTexto(estado, campo, valor) {
  if (
    estado.etapa === ETAPA.ENVIANDO ||
    estado.etapa === ETAPA.CONFIRMADA ||
    estado.erroGeral?.recuperavel
  ) {
    return estado
  }

  const proximoLocal = campo === 'local' ? valor : estado.local
  const proximaDescricao = campo === 'descricao' ? valor : estado.descricao
  const mudouTextoAvaliado = Boolean(
    estado.relatoAvaliado && (
      proximoLocal.trim() !== estado.relatoAvaliado.local ||
      proximaDescricao.trim() !== estado.relatoAvaliado.descricao
    ),
  )

  if (mudouTextoAvaliado && estado.etapa !== ETAPA.PERGUNTAS) {
    return {
      ...estado,
      etapa: ETAPA.EDICAO,
      [campo]: valor,
      relatoAvaliado: null,
      avaliacaoSeq: estado.avaliacaoSeq + 1,
      avaliacaoAtivaId: null,
      avaliacaoConcluida: false,
      pedidoAvaliacao: null,
      perguntas: [],
      respostas: {},
      errosCampos: {},
      erroGeral: null,
    }
  }

  const proximosErros = estado.errosCampos[campo]
    ? { ...estado.errosCampos, [campo]: '' }
    : estado.errosCampos

  return {
    ...estado,
    [campo]: valor,
    errosCampos: proximosErros,
  }
}

function aoAtualizarResposta(estado, { idPergunta, valor }) {
  if (estado.etapa !== ETAPA.PERGUNTAS || estado.erroGeral?.recuperavel) {
    return estado
  }

  const errosRespostasAtuais = estado.errosCampos.respostas
  let proximosErros = estado.errosCampos

  if (errosRespostasAtuais?.[idPergunta] || estado.errosCampos.complementosGeral) {
    const novasRespostasErro = errosRespostasAtuais ? { ...errosRespostasAtuais } : {}
    delete novasRespostasErro[idPergunta]
    proximosErros = {
      ...estado.errosCampos,
      respostas: novasRespostasErro,
      complementosGeral: '',
    }
  }

  return {
    ...estado,
    respostas: {
      ...estado.respostas,
      [idPergunta]: valor,
    },
    errosCampos: proximosErros,
  }
}

function aoSubmeter(estado, { idSolicitacao }) {
  if (
    estado.etapa === ETAPA.AVALIANDO ||
    estado.etapa === ETAPA.ENVIANDO ||
    estado.etapa === ETAPA.CONFIRMADA
  ) {
    return estado
  }

  const { erros, localLimpo, descricaoLimpa } = validarRelato(estado.local, estado.descricao)

  if (estado.etapa === ETAPA.PERGUNTAS) {
    const errosRespostas = validarRespostas(estado.perguntas, estado.respostas)
    if (Object.keys(erros).length > 0 || Object.keys(errosRespostas).length > 0) {
      return {
        ...estado,
        etapa: ETAPA.PERGUNTAS,
        errosCampos: {
          ...erros,
          ...(Object.keys(errosRespostas).length > 0 ? { respostas: errosRespostas } : {}),
        },
        erroGeral: null,
      }
    }

    const complementos = montarComplementos(estado.perguntas, estado.respostas)
    return iniciarEnvio(estado, {
      localLimpo,
      descricaoLimpa,
      idSolicitacao,
      complementos,
    })
  }

  if (Object.keys(erros).length > 0) {
    return {
      ...estado,
      etapa: ETAPA.EDICAO,
      errosCampos: erros,
      erroGeral: null,
    }
  }

  const mesmoRelatoJaAvaliado = Boolean(
    estado.avaliacaoConcluida &&
    estado.relatoAvaliado &&
    estado.relatoAvaliado.local === localLimpo &&
    estado.relatoAvaliado.descricao === descricaoLimpa,
  )

  if (mesmoRelatoJaAvaliado) {
    return iniciarEnvio(estado, {
      localLimpo,
      descricaoLimpa,
      idSolicitacao,
      complementos: [],
    })
  }

  const avaliacaoId = estado.avaliacaoSeq + 1
  return {
    ...estado,
    etapa: ETAPA.AVALIANDO,
    relatoAvaliado: { local: localLimpo, descricao: descricaoLimpa },
    avaliacaoSeq: avaliacaoId,
    avaliacaoAtivaId: avaliacaoId,
    avaliacaoConcluida: false,
    perguntas: [],
    respostas: {},
    pedidoAvaliacao: {
      id: avaliacaoId,
      local: localLimpo,
      descricao: descricaoLimpa,
    },
    pedidoEnvio: null,
    errosCampos: {},
    erroGeral: null,
  }
}

function aoResultadoAvaliacao(estado, { avaliacaoId, idSolicitacao, resposta }) {
  if (estado.etapa !== ETAPA.AVALIANDO || avaliacaoId !== estado.avaliacaoAtivaId) {
    return estado
  }

  const basePosAvaliacao = {
    ...estado,
    avaliacaoAtivaId: null,
    pedidoAvaliacao: null,
  }

  if (resposta?.status === 401) {
    return {
      ...basePosAvaliacao,
      etapa: ETAPA.EDICAO,
      avaliacaoConcluida: false,
      relatoAvaliado: null,
      errosCampos: {},
      erroGeral: erroSessaoExpirada(resposta.dados?.mensagem),
    }
  }

  if (resposta?.status === 403) {
    return {
      ...basePosAvaliacao,
      etapa: ETAPA.EDICAO,
      avaliacaoConcluida: false,
      relatoAvaliado: null,
      errosCampos: {},
      erroGeral: erroSemAcesso(resposta.dados?.mensagem),
    }
  }

  if (resposta?.status === 400) {
    const mapeado = mapearErro400(resposta.dados)
    return {
      ...basePosAvaliacao,
      etapa: ETAPA.EDICAO,
      avaliacaoConcluida: false,
      relatoAvaliado: null,
      errosCampos: mapeado.errosCampos,
      erroGeral: mapeado.erroGeral,
    }
  }

  if (resposta?.ok && resposta.dados?.status === 'com_perguntas') {
    const perguntas = adaptarPerguntas(resposta.dados.perguntas)
    if (perguntas.length > 0) {
      return {
        ...basePosAvaliacao,
        etapa: ETAPA.PERGUNTAS,
        avaliacaoConcluida: true,
        perguntas,
        respostas: {},
        errosCampos: {},
        erroGeral: null,
      }
    }
  }

  const relato = estado.relatoAvaliado ?? {
    local: estado.local.trim(),
    descricao: estado.descricao.trim(),
  }

  return iniciarEnvio(
    {
      ...basePosAvaliacao,
      avaliacaoConcluida: true,
      perguntas: [],
      respostas: {},
    },
    {
      localLimpo: relato.local,
      descricaoLimpa: relato.descricao,
      idSolicitacao,
      complementos: [],
    },
  )
}

function aoResultadoEnvio(estado, { envioId, resposta }) {
  if (estado.etapa !== ETAPA.ENVIANDO || envioId !== estado.envioAtivoId) {
    return estado
  }

  const base = {
    ...estado,
    envioAtivoId: null,
    pedidoEnvio: null,
  }

  const numero = typeof resposta?.dados?.numero === 'string'
    ? resposta.dados.numero.trim()
    : ''

  if (resposta?.ok && numero) {
    return {
      ...base,
      etapa: ETAPA.CONFIRMADA,
      numeroConfirmado: numero,
      idSolicitacao: null,
      errosCampos: {},
      erroGeral: null,
    }
  }

  const etapaRetorno = estado.perguntas.length > 0 ? ETAPA.PERGUNTAS : ETAPA.EDICAO
  const status = resposta?.status
  const dados = resposta?.dados

  if (status === 400) {
    const mapeado = mapearErro400(dados)
    return {
      ...base,
      etapa: etapaRetorno,
      idSolicitacao: mapeado.resetarId ? null : estado.idSolicitacao,
      errosCampos: mapeado.errosCampos,
      erroGeral: mapeado.erroGeral,
    }
  }

  if (status === 401) {
    return {
      ...base,
      etapa: etapaRetorno,
      erroGeral: erroSessaoExpirada(dados?.mensagem),
    }
  }

  if (status === 403) {
    return {
      ...base,
      etapa: etapaRetorno,
      erroGeral: erroSemAcesso(dados?.mensagem),
    }
  }

  if (status === 409) {
    return {
      ...base,
      etapa: etapaRetorno,
      idSolicitacao: null,
      erroGeral: {
        mensagem: dados?.mensagem || t('Este identificador de envio já foi utilizado. Tente enviar novamente.'),
        recuperavel: true,
        sessaoExpirada: false,
      },
    }
  }

  return {
    ...base,
    etapa: etapaRetorno,
    erroGeral: {
      mensagem: dados?.mensagem || t('Não foi possível salvar agora. Seu relato foi mantido para você tentar novamente.'),
      recuperavel: true,
      sessaoExpirada: false,
    },
  }
}

function aoReiniciar(estado) {
  return estadoInicial({
    avaliacaoSeq: estado.avaliacaoSeq + 1,
    envioSeq: estado.envioSeq + 1,
  })
}

const TRATAMENTO = {
  [ACAO.ATUALIZAR_LOCAL]: (estado, acao) => aoAtualizarTexto(estado, 'local', acao.valor),
  [ACAO.ATUALIZAR_DESCRICAO]: (estado, acao) => aoAtualizarTexto(estado, 'descricao', acao.valor),
  [ACAO.ATUALIZAR_RESPOSTA]: aoAtualizarResposta,
  [ACAO.SUBMETER]: aoSubmeter,
  [ACAO.AVALIACAO_RESULTADO]: aoResultadoAvaliacao,
  [ACAO.ENVIO_RESULTADO]: aoResultadoEnvio,
  [ACAO.INICIAR_NOVO]: aoReiniciar,
  [ACAO.TROCAR_CONDOMINIO]: aoReiniciar,
}

export function reducer(estado, acao) {
  const tratar = TRATAMENTO[acao.tipo]
  return tratar ? tratar(estado, acao) : estado
}

export function derivar(estado) {
  const avaliando = estado.etapa === ETAPA.AVALIANDO
  const enviando = estado.etapa === ETAPA.ENVIANDO
  const emPerguntas = estado.etapa === ETAPA.PERGUNTAS
  const bloqueadoParaRetentativa = Boolean(estado.erroGeral?.recuperavel)
  const temResposta = temRespostaPreenchida(estado.perguntas, estado.respostas)

  let textoBotaoPrincipal = t('Enviar ocorrência')
  if (avaliando) {
    textoBotaoPrincipal = t('Verificando relato…')
  } else if (enviando) {
    textoBotaoPrincipal = t('Enviando…')
  } else if (bloqueadoParaRetentativa) {
    textoBotaoPrincipal = t('Tentar novamente')
  }

  return {
    avaliando,
    enviando,
    ocupado: avaliando || enviando,
    camposTravados: enviando || bloqueadoParaRetentativa,
    mostrandoPerguntas: estado.perguntas.length > 0 && (emPerguntas || enviando),
    temRespostaPreenchida: temResposta,
    textoBotaoPrincipal,
    botaoPrincipalDesabilitado: avaliando || enviando,
  }
}
