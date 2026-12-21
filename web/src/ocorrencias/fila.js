import { t } from '../i18n/idioma.js'
export const FALHA_AO_CARREGAR_A_FILA = t('Não foi possível carregar a fila.')

// Para onde vai o foco quando "Mostrar mais ocorrências" sai da tela. Com mais páginas o botão continua,
// e o resultado é null; na última, é a primeira ocorrência que entrou ou, sem nenhuma, a última de antes.
export function focoDepoisDeMostrarMais({ anteriores, novas, haMais }) {
  if (haMais) return null
  return (novas[0] ?? anteriores.at(-1))?.id ?? null
}
