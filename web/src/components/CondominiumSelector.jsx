import { t } from '../i18n/idioma.js'
import './CondominiumSelector.css'

function CondominiumSelector({
    condominiums,
    selectedCondominiumId,
    onChange,
}) {
    return (
        <div className="condominium-selector">
            <label htmlFor="condominium-select">
                {t('Condomínio ativo')}
            </label>

            <select
                id="condominium-select"
                value={selectedCondominiumId}
                onChange={(event) => onChange(event.target.value)}
            >
                {condominiums.map((condominium) => (
                    <option
                        key={condominium.id}
                        value={condominium.id}
                    >
                        {condominium.name}
                    </option>
                ))}
            </select>
        </div>
    )
}

export default CondominiumSelector
