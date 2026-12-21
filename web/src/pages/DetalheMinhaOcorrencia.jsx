import { t } from '../i18n/idioma.js'
import { useEffect, useReducer, useRef } from 'react'
import { Link, Navigate, useParams } from 'react-router-dom'
import { ChevronLeft } from 'lucide-react'
import PageHeader from '../components/PageHeader'
import StatusBadge from '../components/StatusBadge'
import FeedbackMessage from '../components/FeedbackMessage'
import Button from '../components/Button'
import Carregando from '../components/Carregando'
import { lerToken } from '../lib/supabase'
import { buscarDetalheDaOcorrencia } from '../services/api'
import {
  ACAO,
  FALHA_AO_CARREGAR,
  acaoDaCarga,
  estadoInicial,
  reducer,
} from '../ocorrencias/detalhe-morador'
import { dataEHora } from '../ocorrencias/data'
import { STATUS } from '../ocorrencias/status'
import './DetalheMinhaOcorrencia.css'

async function carregar(numero, cargaId) {
  try {
    const token = await lerToken()
    return acaoDaCarga(cargaId, await buscarDetalheDaOcorrencia(token, numero))
  } catch {
    return acaoDaCarga(cargaId, { ok: false, status: 0, dados: null })
  }
}

function OcorrenciaDoMorador({ numero }) {
  const [estado, dispatch] = useReducer(reducer, undefined, estadoInicial)
  const { carga, cargaId, ocorrencia, tentando, falhaId } = estado
  const titulo = useRef(null)
  const tentar = useRef(null)

  useEffect(() => {
    let ativo = true
    carregar(numero, cargaId).then((acao) => {
      if (ativo) dispatch(acao)
    })
    return () => {
      ativo = false
    }
  }, [numero, cargaId])

  useEffect(() => {
    titulo.current?.focus()
  }, [carga])

  useEffect(() => {
    if (falhaId && document.activeElement === document.body) {
      tentar.current?.focus()
    }
  }, [falhaId])

  if (carga === 'sem_sessao') {
    return <Navigate to="/login" replace />
  }

  if (carga === 'redirecionar_sindico') {
    return <Navigate to={`/ocorrencias/${numero}`} replace />
  }

  function renderConteudo() {
    if (carga === 'carregando') {
      return (
        <div role="status">
          <Carregando
            className="detalhe-minha-ocorrencia__carregando"
            texto={t('Carregando a ocorrência…')}
          />
        </div>
      )
    }

    if (carga === 'falha') {
      return (
        <FeedbackMessage key={falhaId} variant="error" title={FALHA_AO_CARREGAR}>
          <div className="detalhe-minha-ocorrencia__acao">
            <Button
              ref={tentar}
              variant="secondary"
              onClick={() => dispatch({ tipo: ACAO.TENTAR_DE_NOVO })}
              aria-disabled={tentando || undefined}
            >
              {t('Tentar novamente')}
            </Button>
          </div>
        </FeedbackMessage>
      )
    }

    if (carga === 'nao_encontrada') {
      return (
        <h1 ref={titulo} tabIndex={-1} className="detalhe-minha-ocorrencia__nao-encontrada">
          {t('Ocorrência não encontrada.')}
        </h1>
      )
    }

    const status = STATUS[ocorrencia.status]

    return (
      <div className="detalhe-minha-ocorrencia__cards">
        <article className="detalhe-minha-ocorrencia__card">
          <p className="detalhe-minha-ocorrencia__numero">{ocorrencia.numero}</p>

          <h1 ref={titulo} tabIndex={-1}>
            {ocorrencia.resumo}
          </h1>

          <div className="detalhe-minha-ocorrencia__status">
            <StatusBadge status={status?.variante}>{status?.rotulo}</StatusBadge>
          </div>

          <p className="detalhe-minha-ocorrencia__atualizacao">
            {t('Última atualização:')}{' '}
            <time dateTime={ocorrencia.ultima_atualizacao}>
              {dataEHora(ocorrencia.ultima_atualizacao)}
            </time>
          </p>
        </article>

        {ocorrencia.conclusao && (
          <section
            className="detalhe-minha-ocorrencia__card detalhe-minha-ocorrencia__solucao"
            aria-labelledby="solucao-registrada-titulo"
          >
            <h2 id="solucao-registrada-titulo">{t('Solução registrada')}</h2>

            <p className="detalhe-minha-ocorrencia__concluida">
              {t('Concluída:')}{' '}
              <time dateTime={ocorrencia.conclusao.criado_em}>
                {dataEHora(ocorrencia.conclusao.criado_em)}
              </time>
            </p>

            <p className="detalhe-minha-ocorrencia__nota">{ocorrencia.conclusao.nota}</p>
          </section>
        )}
      </div>
    )
  }

  const volta = ocorrencia
    ? `/ocorrencias/minhas?condominio=${ocorrencia.condominio_id}`
    : '/ocorrencias/minhas'

  return (
    <div className="detalhe-minha-ocorrencia">
      <PageHeader userRole={t('Morador')} />

      <main className="detalhe-minha-ocorrencia__main">
        <Link className="detalhe-minha-ocorrencia__voltar" to={volta}>
          <ChevronLeft size={20} aria-hidden="true" />
          {t('Voltar para Minhas ocorrências')}
        </Link>

        {renderConteudo()}
      </main>
    </div>
  )
}

function DetalheMinhaOcorrencia() {
  const { numero } = useParams()
  return <OcorrenciaDoMorador key={numero} numero={numero} />
}

export default DetalheMinhaOcorrencia
