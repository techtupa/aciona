
import { Link } from 'react-router-dom'
import StatusBadge from './StatusBadge'
import CategoriaEditor from './CategoriaEditor'
import './OccurrenceItem.css'
import { ChevronRight, MapPin } from 'lucide-react'
import { STATUS } from '../ocorrencias/status'
import { textoDoResponsavelNaFila } from '../encaminhamento/textos'
import { categoriaVigente, rotuloDaClassificacao } from '../ocorrencias/categorias'
import { prioridadeNaFila } from '../ocorrencias/prioridade'

function OccurrenceItem({
    occurrence,
    categories = [],
    onClassify,
}) {
    const status = STATUS[occurrence.status]

    const classification = occurrence.classification

    const formattedDate = new Intl.DateTimeFormat('pt-BR', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
    }).format(new Date(occurrence.createdAt))

    function renderClassification() {
        if (classification?.estado === 'a_classificar') {
            return (
                <div className="occurrence-item__classification">
                    <strong>{rotuloDaClassificacao(classification.estado)}</strong>
                </div>
            )
        }

        if (
            classification?.estado === 'sugerida' &&
            classification.sugestao
        ) {
            return (
                <div className="occurrence-item__classification">
                    <span>{rotuloDaClassificacao(classification.estado)}</span>
                    <strong>{classification.sugestao.nome}</strong>
                    {classification.sugestao.motivo && (
                        <p>{classification.sugestao.motivo}</p>
                    )}
                </div>
            )
        }

        if (
            ['confirmada', 'corrigida'].includes(classification?.estado) &&
            classification.categoria
        ) {
            return (
                <div className="occurrence-item__classification">
                    <span>{rotuloDaClassificacao(classification.estado)}</span>
                    <strong>{classification.categoria.nome}</strong>
                </div>
            )
        }

        return (
            <div className="occurrence-item__classification">
                <span>{rotuloDaClassificacao()}</span>
            </div>
        )
    }

    function renderPriority() {
        const priority = prioridadeNaFila(occurrence.priority)
        const className = priority.urgente
            ? 'occurrence-item__priority occurrence-item__priority--urgent'
            : 'occurrence-item__priority'

        return (
            <div className={className}>
                <span>{priority.rotulo}</span>
                <strong>{priority.titulo}</strong>
                {priority.texto && <p>{priority.texto}</p>}
            </div>
        )
    }

    function renderClassificationActions() {
        if (
            classification?.estado === 'confirmada' ||
            classification?.estado === 'corrigida'
        ) {
            return null
        }

        return (
            <CategoriaEditor
                id={`category-${occurrence.id}`}
                categorias={categories}
                inicial={categoriaVigente(classification)?.slug ?? ''}
                onSalvar={(slug) => onClassify(occurrence.number, slug)}
                // Quem avisa que as categorias não vieram é a fila, uma vez, com "Tentar novamente".
                avisarSemCategorias={false}
            />
        )
    }

    return (
        <article className="occurrence-item">
            <div className="occurrence-item__content">
                <span className="occurrence-item__number">
                    {occurrence.number}
                </span>

                <h2 className="occurrence-item__summary">
                    {occurrence.summary}
                </h2>

                <div className="occurrence-item__location">
                    <MapPin size={16} aria-hidden="true" />
                    <span>
                        {[occurrence.location, textoDoResponsavelNaFila(occurrence.responsible)]
                            .filter(Boolean)
                            .join(' · ')}
                    </span>
                </div>

                {renderPriority()}
                {renderClassification()}
                {renderClassificationActions()}
            </div>

            <div className="occurrence-item__details">
                <StatusBadge status={status?.variante}>
                    {status?.rotulo}
                </StatusBadge>

                <time dateTime={occurrence.createdAt}>
                    {formattedDate}
                </time>
            </div>

            <Link
                className="occurrence-item__open"
                to={`/ocorrencias/${occurrence.number}`}
                aria-label={`Abrir ocorrência ${occurrence.number}`}
            >
                <ChevronRight size={20} aria-hidden="true" />
            </Link>
        </article>
    )
}

export default OccurrenceItem
