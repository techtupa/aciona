let versao = 0
export const geracao = () => versao
const perfil = 'aciona.demo.role'
const base = 'aciona.demo.data'

export function entrar(papel) {
  versao++
  sessionStorage.setItem(perfil, papel)
}

export function papelAtual() {
  return sessionStorage.getItem(perfil)
}

export const lerToken = async () => papelAtual()
export const supabase = { auth: { signOut: async () => sessionStorage.removeItem(perfil) } }

export function reiniciar() {
  versao++
  sessionStorage.removeItem(base)
  sessionStorage.removeItem(perfil)
}

export function lerDados() {
  return JSON.parse(sessionStorage.getItem(base))
}

export function gravarDados(estado) {
  sessionStorage.setItem(base, JSON.stringify(estado))
}
