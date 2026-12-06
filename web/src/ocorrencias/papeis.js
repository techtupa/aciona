// Papéis que abrem o registro e a fila de ocorrências: os mesmos que o banco aceita (prestador e papel
// desconhecido ficam de fora).
export const PAPEIS_DE_OCORRENCIA = ['morador', 'sindico']

// Condomínios em que a pessoa pode registrar ocorrência.
export function condominiosDeOcorrencia(condominios) {
  return condominios.filter((condominio) => PAPEIS_DE_OCORRENCIA.includes(condominio.papel))
}
