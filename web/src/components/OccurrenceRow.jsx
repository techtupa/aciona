import { t } from '../i18n/idioma.js'
import { Link, useLocation } from 'react-router-dom'
import { ChevronRight, MapPin } from 'lucide-react'
import StatusBadge from './StatusBadge'
import CategoriaNaFila from './CategoriaNaFila'
import TextoRecolhivel from './TextoRecolhivel'
import { STATUS } from '../ocorrencias/status'
import { prioridadeVigenteNaFila } from '../ocorrencias/prioridade'
import { textoDoResponsavelNaFila } from '../encaminhamento/textos'
import './OccurrenceRow.css'

// ORB-94: uma linha da fila em tabela. A categoria e o responsável ficam abaixo do título.
function OccurrenceRow({ occurrence, categories, onClassify }) {
    const { search } = useLocation()
    const status = STATUS[occurrence.status]
    const priority = prioridadeVigenteNaFila(occurrence)
    const priorityClass = priority.urgente
        ? 'occurrence-row__priority occurrence-row__priority--urgent'
        : 'occurrence-row__priority'

    return (
        <tr className="occurrence-row">
            <td>
                <div className="occurrence-row__occurrence">
                    <span className="occurrence-row__summary">{occurrence.summary}</span>

                    <span className="occurrence-row__location">
                        <MapPin size={14} aria-hidden="true" />
                        {occurrence.location}
                    </span>

                    <CategoriaNaFila
                        id={`category-${occurrence.id}`}
                        classificacao={occurrence.classification}
                        categorias={categories}
                        onSalvar={(slug) => onClassify(occurrence.number, slug)}
                        complemento={textoDoResponsavelNaFila(occurrence.responsible)}
                    />
                </div>
            </td>

            <td>
                <div className={priorityClass}>
                    <strong>{priority.titulo}</strong>
                    {priority.origem && <span className="occurrence-row__origin">{priority.origem}</span>}
                    {priority.estadoDaAnalise && <span className="occurrence-row__origin">{priority.estadoDaAnalise}</span>}
                    {priority.texto && <TextoRecolhivel texto={priority.texto} className="occurrence-row__reason" />}
                </div>
            </td>

            <td className="occurrence-row__muted">{occurrence.number}</td>

            <td className="occurrence-row__muted">
                <time dateTime={occurrence.createdAt}>{occurrence.date}</time>
            </td>

            <td>
                <StatusBadge status={status?.variante}>{status?.rotulo}</StatusBadge>
            </td>

            <td>
                <Link
                    className="occurrence-row__open"
                    to={`/ocorrencias/${occurrence.number}`}
                    state={{ filtrosDaFila: search }}
                    aria-label={t('Abrir ocorrência {}', occurrence.number)}
                >
                    <ChevronRight size={20} aria-hidden="true" />
                </Link>
            </td>
        </tr>
    )
}

export default OccurrenceRow
