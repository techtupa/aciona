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
                        {total === 1 ? '1 ocorrência' : `${total} ocorrências`}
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
                    <th scope="col">Ocorrência</th>
                    <th scope="col">Prioridade sugerida pela IA</th>
                    <th scope="col">Protocolo</th>
                    <th scope="col">Data</th>
                    <th scope="col">Status</th>
                    <th scope="col"><span className="occurrence-table__hidden">Abrir</span></th>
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
