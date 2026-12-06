// Papéis que abrem o registro e a fila de ocorrências: os mesmos que o banco aceita (prestador e papel
// desconhecido ficam de fora).
const PAPEIS_DE_OCORRENCIA = ['morador', 'sindico']

// Condomínios em que a pessoa pode registrar ocorrência.
export function condominiosDeOcorrencia(condominios) {
  return condominios.filter((condominio) => PAPEIS_DE_OCORRENCIA.includes(condominio.papel))
}

// Para onde a pessoa vai depois de entrar, pelos papéis que os vínculos trazem: síndico vai à fila do
// condomínio dele; senão, morador vai ao formulário de um condomínio em que é morador; só prestador fica
// no login com o aviso; sem nenhum vínculo que abra ocorrência, o acesso está indisponível.
export function destinoDaEntrada(condominios) {
  const doSindico = condominios.find((condominio) => condominio.papel === 'sindico')
  if (doSindico) return { tipo: 'fila', condominioId: doSindico.id }

  const doMorador = condominiosDeOcorrencia(condominios)[0]
  if (doMorador) return { tipo: 'formulario', condominioId: doMorador.id }

  if (condominios.some((condominio) => condominio.papel === 'prestador')) {
    return { tipo: 'aviso-prestador' }
  }
  return { tipo: 'sem-acesso' }
}
