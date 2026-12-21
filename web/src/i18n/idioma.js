import { ingles } from './en.js'

export const demonstracao = import.meta.env?.MODE === 'demo'
const chave = demonstracao ? 'aciona.demo.lang' : 'aciona.lang'

export function idiomaInicial(preferencia) {
  if (['pt-BR', 'en'].includes(preferencia)) return preferencia
  return 'en'
}

export function traduzir(lang, chave, ...args) {
  const texto = lang === 'en' && Object.hasOwn(ingles, chave) ? ingles[chave] : chave
  let i = 0
  return args.length ? texto.replace(/\{\}/g, () => String(args[i++])) : texto
}

function preferencia() {
  if (typeof window === 'undefined') return
  try {
    return (demonstracao ? sessionStorage : localStorage).getItem(chave)
  } catch {
    return null
  }
}

// Os módulos puros em Node preservam o idioma de origem. O navegador abre em inglês.
export const idioma = typeof window === 'undefined' ? 'pt-BR' : idiomaInicial(preferencia())
export const t = (chave, ...args) => traduzir(idioma, chave, ...args)

export function escolherIdioma(valor) {
  if (valor === idioma) return
  const editando = [...document.querySelectorAll('textarea, input, select')].some(el =>
    el.tagName === 'SELECT' ? el.selectedIndex > 0 :
      ['radio', 'checkbox'].includes(el.type) ? el.checked !== el.defaultChecked : el.value !== el.defaultValue)
  if (editando && !window.confirm(idioma === 'en'
    ? 'Changing the language will discard unsaved changes. Continue?'
    : 'Trocar de idioma descarta alterações não salvas. Continuar?')) return
  try {
    const storage = demonstracao ? sessionStorage : localStorage
    storage.setItem(chave, valor)
    window.location.reload()
  } catch {
    window.alert(idioma === 'en' ? 'Enable browser storage.' : 'Habilite o armazenamento do navegador.')
  }
}
