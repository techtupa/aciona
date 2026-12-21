import { t } from '../i18n/idioma.js'
import { Link, useLocation } from 'react-router-dom'
import StatusBadge from './StatusBadge'
import CategoriaNaFila from './CategoriaNaFila'
import TextoRecolhivel from './TextoRecolhivel'
import './OccurrenceItem.css'
import { ChevronRight, MapPin } from 'lucide-react'
import { STATUS } from '../ocorrencias/status'
import { textoDoResponsavelNaFila } from '../encaminhamento/textos'
import { prioridadeVigenteNaFila } from '../ocorrencias/prioridade'

// O cartão da fila no mobile (abaixo de 1024 px), como no protótipo do ORB-94. No desktop, a fila é
// a OccurrenceTable.
function OccurrenceItem({
    occurrence,
    categories = [],
    onClassify,
}) {
    const { search } = useLocation()
    const status = STATUS[occurrence.status]
    const priority = prioridadeVigenteNaFila(occurrence)
    const priorityClass = priority.urgente
        ? 'occurrence-item__priority occurrence-item__priority--urgent'
        : 'occurrence-item__priority'

    const motivo = priority.texto && <TextoRecolhivel texto={priority.texto} className="occurrence-item__reason" />

    return (
        <article className="occurrence-item">
            <div className="occurrence-item__content">
                <div className="occurrence-item__top">
                    <span className="occurrence-item__number">
                        {occurrence.number}
                    </span>

                    <StatusBadge status={status?.variante}>
                        {status?.rotulo}
                    </StatusBadge>
                </div>

                <h2 className="occurrence-item__summary">
                    {occurrence.summary}
                </h2>

                <div className="occurrence-item__location">
                    <MapPin size={16} aria-hidden="true" />
                    <span>{occurrence.location}</span>
                </div>

                {!priority.estadoDaAnalise && motivo}

                <CategoriaNaFila
                    id={`category-${occurrence.id}`}
                    classificacao={occurrence.classification}
                    categorias={categories}
                    onSalvar={(slug) => onClassify(occurrence.number, slug)}
                    complemento={textoDoResponsavelNaFila(occurrence.responsible)}
                />

                <div className="occurrence-item__footer">
                    <span className={priorityClass}><strong>{priority.titulo}</strong>{priority.origem && ` ${priority.origem}`}</span>

                    <time dateTime={occurrence.createdAt}>
                        {occurrence.date}
                    </time>
                </div>
                {priority.estadoDaAnalise && (
                    <div>
                        <span className="occurrence-item__reason">{priority.estadoDaAnalise}</span>
                        {motivo}
                    </div>
                )}
            </div>

            <Link
                className="occurrence-item__open"
                to={`/ocorrencias/${occurrence.number}`}
                state={{ filtrosDaFila: search }}
                aria-label={t('Abrir ocorrência {}', occurrence.number)}
            >
                <ChevronRight size={20} aria-hidden="true" />
            </Link>
        </article>
    )
}

export default OccurrenceItem
