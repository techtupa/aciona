import { t } from '../i18n/idioma.js'
import OccurrenceRow from './OccurrenceRow'
import './OccurrenceTable.css'

// ORB-94: a fila em tabela no desktop, como no protótipo. A ordem é a que a API devolve.
function OccurrenceTable({ condominiumName, total, occurrences, categories, onClassify }) {
    return (
        <div className="occurrence-table">
        <table className="occurrence-table__table">
            <caption>
                <div className="occurrence-table__caption">
                    <span className="occurrence-table__condominium">{condominiumName}</span>
                    <span className="occurrence-table__total" role="status">
                        {total === 1 ? t('1 ocorrência') : t('{} ocorrências', total)}
                    </span>
                </div>
            </caption>

            <colgroup>
                <col className="occurrence-table__col-occurrence" />
                <col className="occurrence-table__col-priority" />
                <col className="occurrence-table__col-number" />
                <col className="occurrence-table__col-date" />
                <col className="occurrence-table__col-status" />
                <col className="occurrence-table__col-open" />
            </colgroup>

            <thead>
                <tr>
                    <th scope="col">{t('Ocorrência')}</th>
                    <th scope="col">{t('Prioridade')}</th>
                    <th scope="col">{t('Protocolo')}</th>
                    <th scope="col">{t('Data')}</th>
                    <th scope="col">Status</th>
                    <th scope="col"><span className="occurrence-table__hidden">{t('Abrir')}</span></th>
                </tr>
            </thead>

            <tbody>
                {occurrences.map((occurrence) => (
                    <OccurrenceRow
                        key={occurrence.id}
                        occurrence={occurrence}
                        categories={categories}
                        onClassify={onClassify}
                    />
                ))}
            </tbody>
        </table>
        </div>
    )
}

export default OccurrenceTable
