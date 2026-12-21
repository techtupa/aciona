import { t } from '../i18n/idioma.js'
// Textos da tela de login (protótipo do ORB-111). Os estados daqui são os únicos avisos que ela mostra.
export const ESTADO_LOGIN = {
  PRESTADOR: 'prestador',
  BLOQUEADA: 'bloqueada',
  SEM_ACESSO: 'sem_acesso',
  CREDENCIAIS: 'credenciais',
  FALHA: 'falha',
}

export const MENSAGENS = {
  [ESTADO_LOGIN.PRESTADOR]: {
    variante: 'success',
    titulo: t('Vínculo de prestador confirmado'),
    texto: t('Você já está vinculado como prestador. A área de atendimentos ficará disponível quando for liberada.'),
  },
  [ESTADO_LOGIN.BLOQUEADA]: {
    variante: 'error',
    titulo: t('Sua conta está bloqueada'),
    texto: t('Fale com o síndico para verificar seu acesso.'),
  },
  [ESTADO_LOGIN.SEM_ACESSO]: {
    variante: 'error',
    titulo: t('Seu acesso ao Aciona não está disponível'),
    texto: t('Fale com o síndico.'),
  },
  [ESTADO_LOGIN.CREDENCIAIS]: {
    variante: 'error',
    titulo: t('E-mail ou senha incorretos'),
    texto: t('Confira os dados e tente novamente.'),
  },
  [ESTADO_LOGIN.FALHA]: {
    variante: 'error',
    titulo: t('Não foi possível carregar o acesso'),
    texto: t('Tente entrar novamente em instantes.'),
  },
}

export const BOTOES = {
  entrar: t('Entrar'),
  entrando: t('Entrando…'),
  tentarNovamente: t('Tentar novamente'),
  outraConta: t('Usar outra conta'),
}

export function botaoDeEntrar(estado, entrando) {
  if (entrando) return { texto: BOTOES.entrando, indisponivel: true }
  const texto = estado === ESTADO_LOGIN.FALHA ? BOTOES.tentarNovamente : BOTOES.entrar
  return { texto, indisponivel: false }
}

// O código do Supabase Auth vence o status: conta bloqueada é bloqueio. Qualquer outro 400 é credencial
// incorreta; o resto (rede, 5xx, limite de tentativas) é falha temporária.
export function estadoDoErroDeLogin(error) {
  if (error?.code === 'user_banned') return ESTADO_LOGIN.BLOQUEADA
  if (error?.status === 400) return ESTADO_LOGIN.CREDENCIAIS
  return ESTADO_LOGIN.FALHA
}

// Aviso que outra tela manda para o login (state do navigate).
export function estadoDoAviso(aviso) {
  return aviso === ESTADO_LOGIN.SEM_ACESSO ? ESTADO_LOGIN.SEM_ACESSO : null
}
