import { t } from '../i18n/idioma.js'
import { Link } from 'react-router-dom'
import { ChevronRight } from 'lucide-react'
import StatusBadge from './StatusBadge'
import { STATUS } from '../ocorrencias/status'
import './MinhaOcorrenciaTabela.css'

// Tabela somente leitura das ocorrências do morador no desktop (a partir de 1024 px).
function MinhaOcorrenciaTabela({ condominioNome, total, ocorrencias }) {
  return (
    <div className="minha-ocorrencia-tabela">
      <table className="minha-ocorrencia-tabela__tabela">
        <caption className="minha-ocorrencia-tabela__legenda-oculta">
          {t('Minhas ocorrências do condomínio')} {condominioNome} ({total === 1 ? t('1 ocorrência') : t('{} ocorrências', total)})
        </caption>

        <colgroup>
          <col className="minha-ocorrencia-tabela__col-ocorrencia" />
          <col className="minha-ocorrencia-tabela__col-estado" />
          <col className="minha-ocorrencia-tabela__col-atualizacao" />
          <col className="minha-ocorrencia-tabela__col-abrir" />
        </colgroup>

        <thead>
          <tr>
            <th scope="col">{t('Ocorrência')}</th>
            <th scope="col">{t('Estado')}</th>
            <th scope="col">{t('Última atualização')}</th>
            <th scope="col">
              <span className="minha-ocorrencia-tabela__legenda-oculta">{t('Abrir')}</span>
            </th>
          </tr>
        </thead>

        <tbody>
          {ocorrencias.map((item) => {
            const status = STATUS[item.status]
            return (
              <tr key={item.id} className="minha-ocorrencia-tabela__linha">
                <td>
                  <div className="minha-ocorrencia-tabela__ocorrencia">
                    <span className="minha-ocorrencia-tabela__resumo">{item.resumo}</span>
                    <span className="minha-ocorrencia-tabela__numero">{item.numero}</span>
                  </div>
                </td>

                <td>
                  <StatusBadge status={status?.variante}>{status?.rotulo}</StatusBadge>
                </td>

                <td className="minha-ocorrencia-tabela__atualizacao">
                  <time dateTime={item.ultimaAtualizacao}>{item.ultimaAtualizacaoTexto}</time>
                </td>

                <td>
                  <Link
                    className="minha-ocorrencia-tabela__abrir"
                    to={`/ocorrencias/minhas/${item.numero}`}
                    aria-label={t('Abrir ocorrência {}', item.numero)}
                  >
                    <ChevronRight size={20} aria-hidden="true" />
                  </Link>
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

export default MinhaOcorrenciaTabela
