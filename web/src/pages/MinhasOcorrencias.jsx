import { t } from '../i18n/idioma.js'
import { useEffect, useReducer, useRef, useState } from 'react'
import { Link, Navigate, useSearchParams } from 'react-router-dom'
import PageHeader from '../components/PageHeader'
import CondominiumSelector from '../components/CondominiumSelector'
import MinhaOcorrenciaTabela from '../components/MinhaOcorrenciaTabela'
import MinhaOcorrenciaCartao from '../components/MinhaOcorrenciaCartao'
import Button from '../components/Button'
import Carregando from '../components/Carregando'
import FeedbackMessage from '../components/FeedbackMessage'
import { useTelaLarga } from '../hooks/useTelaLarga'
import { lerToken } from '../lib/supabase'
import { buscarMeusCondominios, buscarOcorrencias } from '../services/api'
import { focoDepoisDeMostrarMais } from '../ocorrencias/fila'
import {
  FALHA_AO_CARREGAR,
  SEM_ACESSO_CONDOMINIO,
  decidirCondominio,
  extrairPagina,
  mesclarPaginas,
} from '../ocorrencias/minhas'
import { ACAO_DA_LEITURA, leituraInicial, reducerDaLeitura } from '../leitura/estado'
import './MinhasOcorrencias.css'

function renderFalha(texto, { falhaId, tentando }, dispatch) {
  return (
    <FeedbackMessage key={falhaId} variant="error" title={texto}>
      <div className="minhas-ocorrencias__acao-falha">
        <Button
          variant="secondary"
          onClick={() => dispatch({ tipo: ACAO_DA_LEITURA.TENTAR_DE_NOVO })}
          aria-disabled={tentando || undefined}
        >
          {t('Tentar novamente')}
        </Button>
      </div>
    </FeedbackMessage>
  )
}

function useFocoNoTitulo(titulo, recuperou) {
  useEffect(() => {
    if (recuperou && document.activeElement === document.body) titulo.current?.focus()
  }, [titulo, recuperou])
}

async function buscarPagina(condominioId, pagina) {
  try {
    const token = await lerToken()
    const resposta = await buscarOcorrencias(token, condominioId, pagina)
    return extrairPagina(resposta)
  } catch {
    return { ok: false, status: 0 }
  }
}

function ListaDoCondominio({ condominio, titulo }) {
  const [lista, setLista] = useState(null)
  const [primeiraPagina, dispatchPrimeiraPagina] = useReducer(
    reducerDaLeitura,
    undefined,
    leituraInicial,
  )
  const [falhaMais, setFalhaMais] = useState(null)
  const [carregandoMais, setCarregandoMais] = useState(false)
  const [focoId, setFocoId] = useState(null)
  const containerLista = useRef(null)
  const telaLarga = useTelaLarga()

  useEffect(() => {
    if (focoId && document.activeElement === document.body) {
      containerLista.current?.querySelector(`a[href$="/ocorrencias/minhas/${focoId}"]`)?.focus()
    }
  }, [focoId])

  useEffect(() => {
    let ativo = true
    buscarPagina(condominio.id, 1).then((resultado) => {
      if (!ativo) return
      if (resultado.ok) {
        setLista({ ...resultado, pagina: 1 })
        setFalhaMais(null)
      }
      dispatchPrimeiraPagina({ tipo: ACAO_DA_LEITURA.RESPONDEU, resposta: resultado })
    })
    return () => {
      ativo = false
    }
  }, [condominio.id, primeiraPagina.tentativa])

  useFocoNoTitulo(titulo, primeiraPagina.falhaId > 0 && Boolean(lista))

  async function carregarMais() {
    if (carregandoMais || !lista) return

    setCarregandoMais(true)
    setFalhaMais(null)
    const proximaPagina = lista.pagina + 1
    const resultado = await buscarPagina(condominio.id, proximaPagina)
    setCarregandoMais(false)

    if (!resultado.ok) {
      setFalhaMais(resultado)
      return
    }

    const { itens, adicionadas } = mesclarPaginas(lista.itens, resultado.itens)
    setLista({ ...resultado, itens, pagina: proximaPagina })
    const haMais = proximaPagina * resultado.porPagina < resultado.total
    setFocoId(focoDepoisDeMostrarMais({ anteriores: lista.itens, novas: adicionadas, haMais }))
  }

  if (primeiraPagina.resposta?.status === 401 || falhaMais?.status === 401) {
    return <Navigate to="/login" replace />
  }

  function renderConteudo() {
    if (!lista) {
      if (primeiraPagina.resposta) {
        return renderFalha(FALHA_AO_CARREGAR, primeiraPagina, dispatchPrimeiraPagina)
      }
      return (
        <div role="status">
          <Carregando
            className="minhas-ocorrencias__estado"
            texto={t('Carregando suas ocorrências…')}
          />
        </div>
      )
    }

    if (lista.itens.length === 0) {
      return (
        <div className="minhas-ocorrencias__vazio" role="status">
          <p className="minhas-ocorrencias__vazio-titulo">{t('Nenhuma ocorrência registrada')}</p>
          <p>{t('Os relatos que você registrar neste condomínio vão aparecer aqui.')}</p>
        </div>
      )
    }

    if (telaLarga) {
      return (
        <MinhaOcorrenciaTabela
          condominioNome={condominio.name}
          total={lista.total}
          ocorrencias={lista.itens}
        />
      )
    }

    return (
      <div className="minhas-ocorrencias__cartoes">
        {lista.itens.map((item) => (
          <MinhaOcorrenciaCartao key={item.id} ocorrencia={item} />
        ))}
      </div>
    )
  }

  return (
    <>
      <div className="minhas-ocorrencias__contexto">
        <div className="minhas-ocorrencias__resumo-condominio">
          <span>{t('Condomínio ativo:')}</span>
          <strong>{condominio.name}</strong>
          <span className="minhas-ocorrencias__contagem" role="status">
            {lista && (lista.total === 1 ? t('1 ocorrência') : t('{} ocorrências', lista.total))}
          </span>
        </div>

        <Link
          className="button button--secondary minhas-ocorrencias__acao"
          to={`/ocorrencias/nova?condominio=${condominio.id}`}
        >
          {t('Registrar ocorrência')}
        </Link>
      </div>

      <div ref={containerLista}>{renderConteudo()}</div>

      {lista && falhaMais && (
        <FeedbackMessage variant="error" title={FALHA_AO_CARREGAR} />
      )}

      {lista && lista.pagina * lista.porPagina < lista.total && (
        <div className="minhas-ocorrencias__mais">
          <Button
            variant="secondary"
            onClick={carregarMais}
            aria-disabled={carregandoMais || undefined}
          >
            {carregandoMais ? t('Carregando…') : t('Mostrar mais ocorrências')}
          </Button>
        </div>
      )}
    </>
  )
}

function MinhasOcorrencias() {
  const [searchParams, setSearchParams] = useSearchParams()
  const [leituraCondominios, dispatchCondominios] = useReducer(
    reducerDaLeitura,
    undefined,
    leituraInicial,
  )
  const titulo = useRef(null)
  const respostaCondominios = leituraCondominios.resposta

  useEffect(() => {
    titulo.current?.focus()
  }, [])

  useEffect(() => {
    let ativo = true

    async function carregarCondominios() {
      try {
        const token = await lerToken()
        const resposta = await buscarMeusCondominios(token, {
          papel: 'morador',
          porPagina: 100,
        })
        if (ativo) {
          dispatchCondominios({ tipo: ACAO_DA_LEITURA.RESPONDEU, resposta })
        }
      } catch {
        if (ativo) {
          dispatchCondominios({
            tipo: ACAO_DA_LEITURA.RESPONDEU,
            resposta: { ok: false, status: 0, dados: null },
          })
        }
      }
    }

    carregarCondominios()

    return () => {
      ativo = false
    }
  }, [leituraCondominios.tentativa])

  const listaBruta = respostaCondominios?.dados?.condominios
  const condominios =
    respostaCondominios?.ok && Array.isArray(listaBruta)
      ? listaBruta.map((item) => ({ id: String(item.id), name: item.nome }))
      : null

  const condominioParam = searchParams.get('condominio')
  const decisao = condominios ? decidirCondominio(condominios, condominioParam) : null
  const condominioAtivo = decisao?.condominio ?? null

  useFocoNoTitulo(titulo, leituraCondominios.falhaId > 0 && Boolean(condominios?.length))

  useEffect(() => {
    if (condominioParam === null && condominioAtivo) {
      setSearchParams({ condominio: condominioAtivo.id }, { replace: true })
    }
  }, [condominioParam, condominioAtivo, setSearchParams])

  if (respostaCondominios?.status === 401) {
    return <Navigate to="/login" replace />
  }

  if (decisao?.estado === 'sem_vinculo_morador') {
    return <Navigate to="/ocorrencias/fila" replace />
  }

  return (
    <div className="minhas-ocorrencias">
      <PageHeader userRole={t('Morador')} />

      <main className="minhas-ocorrencias__main">
        <header className="minhas-ocorrencias__cabecalho">
          <h1 ref={titulo} tabIndex={-1}>
            {t('Minhas ocorrências')}
          </h1>
          <p>{t('Consulte o andamento dos seus relatos.')}</p>
        </header>

        <section className="minhas-ocorrencias__secao">
          {!condominios ? (
            respostaCondominios ? (
              renderFalha(FALHA_AO_CARREGAR, leituraCondominios, dispatchCondominios)
            ) : (
              <div role="status">
                <Carregando
                  className="minhas-ocorrencias__estado"
                  texto={t('Carregando suas ocorrências…')}
                />
              </div>
            )
          ) : decisao.estado === 'sem_acesso' ? (
            <FeedbackMessage
              variant="error"
              title={t('Não foi possível abrir suas ocorrências')}
            >
              <p>{SEM_ACESSO_CONDOMINIO}</p>
              <nav
                className="minhas-ocorrencias__opcoes-sem-acesso"
                aria-label={t('Escolha um condomínio')}
              >
                {condominios.map((item) => (
                  <Link
                    key={item.id}
                    className="button button--secondary minhas-ocorrencias__acao"
                    to={`/ocorrencias/minhas?condominio=${item.id}`}
                  >
                    {t('Ver Minhas ocorrências de')} {item.name}
                  </Link>
                ))}
              </nav>
            </FeedbackMessage>
          ) : (
            <>
              <CondominiumSelector
                condominiums={condominios}
                selectedCondominiumId={condominioAtivo.id}
                onChange={(id) => setSearchParams({ condominio: id })}
              />

              <ListaDoCondominio
                key={condominioAtivo.id}
                condominio={condominioAtivo}
                titulo={titulo}
              />
            </>
          )}
        </section>
      </main>
    </div>
  )
}

export default MinhasOcorrencias
