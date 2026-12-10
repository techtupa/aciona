// Para onde a pessoa vai depois de entrar. Os papéis são consultados nesta ordem, e o primeiro que trouxer um
// condomínio decide: síndico vai à fila dele; morador, ao formulário; prestador fica no login com o aviso.
const DESTINOS = [
  { papel: 'sindico', destino: (condominioId) => ({ tipo: 'fila', condominioId }) },
  { papel: 'morador', destino: (condominioId) => ({ tipo: 'formulario', condominioId }) },
  { papel: 'prestador', destino: () => ({ tipo: 'aviso-prestador' }) },
]

// `consultar(papel)` busca os condomínios da pessoa naquele papel e devolve { ok, status, dados }.
// Nada em nenhum papel é acesso indisponível; consulta que não deu certo é falha.
export async function destinoDaEntrada(consultar) {
  for (const { papel, destino } of DESTINOS) {
    const resposta = await consultar(papel)
    const condominios = resposta.dados?.condominios
    if (!resposta.ok || !Array.isArray(condominios)) return { tipo: 'falha' }
    if (condominios.length > 0) return destino(condominios[0].id)
  }
  return { tipo: 'sem-acesso' }
}
