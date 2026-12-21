import { t } from '../i18n/idioma.js'
// Status como a API devolve → texto na tela (DESIGN.md) e variante do StatusBadge.
export const STATUS = {
  registrada: { variante: 'registered', rotulo: t('Registrada') },
  em_andamento: { variante: 'progress', rotulo: t('Em atendimento') },
  resolvida: { variante: 'resolved', rotulo: t('Resolvida') },
}
