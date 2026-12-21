import { t, idioma } from '../i18n/idioma.js'
// Data e hora no horário de Brasília, não no fuso do aparelho: "Hoje, 18:42", "Ontem, 14:06" ou
// "04/12/2026, 21:55".
const FUSO = 'America/Sao_Paulo'
const DIA = new Intl.DateTimeFormat(idioma, {
  timeZone: FUSO,
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
})
const HORA = new Intl.DateTimeFormat(idioma, {
  timeZone: FUSO,
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})
// Brasília não tem horário de verão: o dia anterior está sempre 24 horas antes.
const UM_DIA = 24 * 60 * 60 * 1000

export function dataEHora(iso, agora = new Date()) {
  const data = new Date(iso)
  let dia = DIA.format(data)
  if (dia === DIA.format(agora)) dia = t('Hoje')
  else if (dia === DIA.format(new Date(agora.getTime() - UM_DIA))) dia = t('Ontem')
  return `${dia}, ${HORA.format(data)}`
}
