
import { useState } from 'react'
import { Link } from 'react-router-dom'
import StatusBadge from './StatusBadge'
import './OccurrenceItem.css'
import { ChevronRight, MapPin } from 'lucide-react'
import { STATUS } from '../ocorrencias/status'

function OccurrenceItem({
    occurrence,
    categories = [],
    onClassify,
}) {
    const status = STATUS[occurrence.status]

    const classification = occurrence.classification

    const [selectedCategory, setSelectedCategory] = useState(
        classification?.categoria?.slug ??
        classification?.sugestao?.slug ??
        '',
    )
    const [saving, setSaving] = useState(false)
    const [classificationError, setClassificationError] = useState('')

    const formattedDate = new Intl.DateTimeFormat('pt-BR', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
    }).format(new Date(occurrence.createdAt))

    async function handleClassification() {
        if (!selectedCategory || saving) return

        setSaving(true)
        setClassificationError('')

        try {
            const result = await onClassify(
                occurrence.number,
                selectedCategory,
            )

            if (!result?.ok) {
                setClassificationError(
                    'Não foi possível salvar a categoria. Tente novamente.',
                )
            }
        } catch {
            setClassificationError(
                'Não foi possível salvar a categoria. Tente novamente.',
            )
        } finally {
            setSaving(false)
        }
    }

    function renderCategoryEditor() {
        return (
            <div className="occurrence-item__category-editor">
                <label htmlFor={`category-${occurrence.id}`}>
                    Escolha a categoria
                </label>

                <select
                    id={`category-${occurrence.id}`}
                    value={selectedCategory}
                    onChange={(event) => {
                        setSelectedCategory(event.target.value)
                        setClassificationError('')
                    }}
                    disabled={saving || categories.length === 0}
                >
                    <option value="">Selecione uma categoria</option>

                    {categories.map((category) => (
                        <option key={category.slug} value={category.slug}>
                            {category.areaNome} — {category.nome}
                        </option>
                    ))}
                </select>

                <button
                    type="button"
                    onClick={handleClassification}
                    disabled={saving || !selectedCategory}
                >
                    {saving ? 'Salvando…' : 'Salvar categoria'}
                </button>

                {classificationError && (
                    <p role="alert">{classificationError}</p>
                )}

                {categories.length === 0 && (
                    <p role="status">
                        Não foi possível carregar as categorias.
                    </p>
                )}
            </div>
        )
    }

    function renderClassification() {
        if (classification?.estado === 'a_classificar') {
            return (
                <div className="occurrence-item__classification">
                    <strong>A classificar</strong>
                </div>
            )
        }

        if (
            classification?.estado === 'sugerida' &&
            classification.sugestao
        ) {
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

    function renderClassificationActions() {
        if (
            classification?.estado === 'confirmada' ||
            classification?.estado === 'corrigida'
        ) {
            return null
        }

        return renderCategoryEditor()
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
