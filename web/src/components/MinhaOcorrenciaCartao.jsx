import { t } from '../i18n/idioma.js'
import { Link } from 'react-router-dom'
import { ChevronRight } from 'lucide-react'
import StatusBadge from './StatusBadge'
import { STATUS } from '../ocorrencias/status'
import './MinhaOcorrenciaCartao.css'

// Cartão somente leitura de uma ocorrência do morador no celular.
function MinhaOcorrenciaCartao({ ocorrencia }) {
  const status = STATUS[ocorrencia.status]

  return (
    <Link
      className="minha-ocorrencia-cartao"
      to={`/ocorrencias/minhas/${ocorrencia.numero}`}
    >
      <div className="minha-ocorrencia-cartao__conteudo">
        <span className="minha-ocorrencia-cartao__resumo">{ocorrencia.resumo}</span>
        <span className="minha-ocorrencia-cartao__numero">{ocorrencia.numero}</span>
        <div className="minha-ocorrencia-cartao__status">
          <StatusBadge status={status?.variante}>{status?.rotulo}</StatusBadge>
        </div>
        <span className="minha-ocorrencia-cartao__atualizacao">
          {t('Última atualização:')}{' '}
          <time dateTime={ocorrencia.ultimaAtualizacao}>
            {ocorrencia.ultimaAtualizacaoTexto}
          </time>
        </span>
      </div>

      <ChevronRight className="minha-ocorrencia-cartao__icone" size={20} aria-hidden="true" />
    </Link>
  )
}

export default MinhaOcorrenciaCartao
