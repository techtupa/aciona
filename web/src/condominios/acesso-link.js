import { t } from '../i18n/idioma.js'
// ORB-112: regra pura para resolver o parâmetro ?condominio= da URL nas telas de formulário, fila e responsáveis.

export const TEXTOS_ACESSO_CONDOMINIO = {
  tituloAviso: t('Condomínio indisponível'),
  mensagemAviso: t('Sua conta não tem acesso ao condomínio deste link.'),
  botaoEscolher: t('Escolher condomínio'),
  tituloEscolha: t('Escolher condomínio'),
  subtituloEscolha: {
    fila: t('Selecione um condomínio para continuar na Fila de ocorrências.'),
    formulario: t('Selecione um condomínio para continuar em Registrar ocorrência.'),
    responsaveis: t('Selecione um condomínio para continuar em Responsáveis.'),
  },
  mensagemSemOpcoes: t('O acesso a esta área não está disponível para a sua conta.'),
  botaoIrParaEntrada: t('Ir para a entrada do Aciona'),
  botaoIrParaFormulario: t('Ir para Registrar ocorrência'),
}

export function lerCondominioIdDaUrl(valor) {
  if (typeof valor !== 'string' || !/^[1-9][0-9]{0,8}$/.test(valor)) {
    return null
  }
  return valor
}

export function formatarNomeCondominio(nome) {
  const texto = typeof nome === 'string' ? nome.trim() : ''
  if (!texto) return t('Condomínio')
  return /^condom[ií]nio\b/i.test(texto) ? texto : t('Condomínio {}', texto)
}

export function resolverCondominioDoLink({ condominios, parametroUrl }) {
  const lista = Array.isArray(condominios) ? condominios : []

  if (parametroUrl === null || parametroUrl === undefined) {
    return {
      tipo: 'sem_parametro',
      condominio: lista[0] ?? null,
    }
  }

  const idSolicitado = lerCondominioIdDaUrl(parametroUrl)
  const encontrado = idSolicitado !== null
    ? lista.find((item) => String(item.id) === idSolicitado) ?? null
    : null

  if (encontrado) {
    return {
      tipo: 'autorizado',
      condominio: encontrado,
    }
  }

  if (lista.length === 1) {
    return {
      tipo: 'indisponivel',
      recuperacao: 'unico',
      destino: lista[0],
    }
  }

  if (lista.length > 1) {
    return {
      tipo: 'indisponivel',
      recuperacao: 'escolher',
      opcoes: lista,
    }
  }

  return {
    tipo: 'indisponivel',
    recuperacao: 'sem_opcoes',
  }
}
