// A versão local não tem o marcador inserido no empacotamento do site.
export const online = typeof document !== 'undefined' &&
  location.origin === 'https://aciona.techtupa.com.br' &&
  Boolean(document.querySelector('meta[name="aciona-live"]'))

let modo = online ? 'online' : 'simulada'
const eventos = new EventTarget()
export const modoAtual = () => modo
export function acompanhar(aviso) {
  eventos.addEventListener('modo', aviso)
  return () => eventos.removeEventListener('modo', aviso)
}
export function informar(valor) {
  modo = valor
  eventos.dispatchEvent(new Event('modo'))
}

export async function consultarDemo(etapa, dados, idioma, enviar = fetch, signal) {
  const { local, descricao, complementos, id_solicitacao } = dados
  const id = etapa === 'triagem' ? id_solicitacao : crypto.randomUUID()
  const pedido = { id, etapa, local, descricao }
  if (etapa === 'triagem') pedido.complementos = complementos
  try {
    const prazo = AbortSignal.timeout(12500)
    const resposta = await enviar('https://api-aciona.techtupa.com.br/demo/ia', {
      method: 'POST', credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer',
      signal: signal ? AbortSignal.any([signal, prazo]) : prazo,
      headers: { 'Content-Type': 'application/json', 'Accept-Language': idioma },
      body: JSON.stringify(pedido),
    })
    if (resposta.ok) return { modo: 'real', dados: await resposta.json() }
    if (resposta.status === 429) return { modo: 'cota' }
  } catch {
    // Uma queda de rede não impede o registro fictício.
  }
  return { modo: 'simulada' }
}
