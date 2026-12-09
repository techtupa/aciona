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
    titulo: 'Vínculo de prestador confirmado',
    texto: 'Você já está vinculado como prestador. A área de atendimentos ficará disponível quando for liberada.',
  },
  [ESTADO_LOGIN.BLOQUEADA]: {
    variante: 'error',
    titulo: 'Sua conta está bloqueada',
    texto: 'Fale com o síndico para verificar seu acesso.',
  },
  [ESTADO_LOGIN.SEM_ACESSO]: {
    variante: 'error',
    titulo: 'Seu acesso ao Aciona não está disponível',
    texto: 'Fale com o síndico.',
  },
  [ESTADO_LOGIN.CREDENCIAIS]: {
    variante: 'error',
    titulo: 'E-mail ou senha incorretos',
    texto: 'Confira os dados e tente novamente.',
  },
  [ESTADO_LOGIN.FALHA]: {
    variante: 'error',
    titulo: 'Não foi possível carregar o acesso',
    texto: 'Tente entrar novamente em instantes.',
  },
}

export const BOTOES = {
  entrar: 'Entrar',
  entrando: 'Entrando…',
  tentarNovamente: 'Tentar novamente',
  outraConta: 'Usar outra conta',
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
