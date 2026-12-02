import StatusBadge from './StatusBadge'
import './OccurrenceItem.css'
import { MapPin } from 'lucide-react'

function OccurrenceItem({ occurrence }) {
    const statusLabels = {
        registered: 'Registrada',
        progress: 'Em atendimento',
        resolved: 'Resolvida',
    }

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
                    <strong>A classificar</strong>
                </div>
            )
        }

        if (classification?.estado === 'sugerida' && classification.sugestao) {
            return (
                <div className="occurrence-item__classification">
                    <span>Categoria sugerida pela IA</span>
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
                    <span>
                        {classification.estado === 'confirmada'
                            ? 'Categoria confirmada'
                            : 'Categoria corrigida pelo síndico'}
                    </span>
                    <strong>{classification.categoria.nome}</strong>
                </div>
            )
        }

        return (
            <div className="occurrence-item__classification">
                <span>Classificação indisponível</span>
            </div>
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
                    <span>{occurrence.location}</span>
                </div>

                {renderClassification()}
            </div>

            <div className="occurrence-item__details">
                <StatusBadge status={occurrence.status}>
                    {statusLabels[occurrence.status]}
                </StatusBadge>

                <time dateTime={occurrence.createdAt}>
                    {formattedDate}
                </time>
            </div>
        </article>
    )
}

export default OccurrenceItem
