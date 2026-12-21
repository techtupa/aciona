import { t, idioma } from '../i18n/idioma.js'
import { useEffect, useReducer, useRef, useState } from 'react'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom'
import PageHeader from '../components/PageHeader'
import CondominiumSelector from '../components/CondominiumSelector'
import CondominioIndisponivel from '../components/CondominioIndisponivel'
import OccurrenceItem from '../components/OccurrenceItem'
import OccurrenceTable from '../components/OccurrenceTable'
import Agrupamento from '../components/Agrupamento'
import { TEXTOS as AGRUPAMENTO } from '../agrupamento/estado'
import { useTelaLarga } from '../hooks/useTelaLarga'
import Button from '../components/Button'
import Carregando from '../components/Carregando'
import { lerToken } from '../lib/supabase'
import {
    buscarMeusCondominios,
    buscarOcorrencias,
    buscarAreas,
    classificarOcorrencia,
} from '../services/api'
import { categoriasDasAreas } from '../ocorrencias/categorias'
import { FALHA_AO_CARREGAR_A_FILA, focoDepoisDeMostrarMais } from '../ocorrencias/fila'
import { ACAO_DA_LEITURA, leituraInicial, reducerDaLeitura } from '../leitura/estado'
import {
    TEXTOS_ACESSO_CONDOMINIO,
    resolverCondominioDoLink,
} from '../condominios/acesso-link'
import './FilaOcorrencias.css'

// A fila mostra só a data (dd/mm/aaaa), no horário de Brasília. O dataEHora é do detalhe.
const DATA_NA_FILA = new Intl.DateTimeFormat(idioma, {
    timeZone: 'America/Sao_Paulo',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
})

function toOccurrence(item) {
    return {
        id: item.numero,
        number: item.numero,
        summary: item.resumo,
        location: item.local,
        status: item.status,
        createdAt: item.criado_em,
        date: DATA_NA_FILA.format(new Date(item.criado_em)),
        classification: item.classificacao,
        responsible: item.responsavel,
        priority: item.prioridade,
        prioridade_vigente: item.prioridade_vigente,
    }
}

const loadingMessage = <Carregando className="occurrence-queue__empty" texto={t('Carregando a fila…')} />

const errorMessage = (
    <p className="occurrence-queue__empty" role="alert">
        {FALHA_AO_CARREGAR_A_FILA}
    </p>
)

// Falha de uma leitura, com a nova tentativa. A `key` recria só o alerta, para a nova falha ser anunciada
// sem tirar o foco do botão.
function renderFalha(texto, { falhaId, tentando }, dispatch) {
    return (
        <>
            <p key={falhaId} className="occurrence-queue__empty" role="alert">
                {texto}
            </p>
            <Button
                variant="secondary"
                onClick={() => dispatch({ tipo: ACAO_DA_LEITURA.TENTAR_DE_NOVO })}
                aria-disabled={tentando || undefined}
            >
                {t('Tentar novamente')}
            </Button>
        </>
    )
}

// Quando a nova tentativa dá certo, o botão sai: o foco vai para o título. Se a página trocou de rota
// (<Navigate>), o título não existe mais e não há o que focar.
function useFocoNoTitulo(titulo, recuperou) {
    useEffect(() => {
        if (recuperou && document.activeElement === document.body) titulo.current?.focus()
    }, [titulo, recuperou])
}

// Devolve { items, total, perPage } quando a página chega, ou só { status } quando a busca falha.
async function fetchPage(condominiumId, page) {
    try {
        const token = await lerToken()
        const response = await buscarOcorrencias(token, condominiumId, page)

        const items = response.dados?.ocorrencias
        const total = response.dados?.total
        const perPage = response.dados?.por_pagina

        if (
            !response.ok ||
            !Array.isArray(items) ||
            !Number.isInteger(total) ||
            !Number.isInteger(perPage)
        ) {
            return { status: response.status }
        }

        return { items: items.map(toOccurrence), total, perPage }
    } catch {
        return { status: 0 }
    }
}

// Fila de um condomínio. Quem usa passa o id como key: ao trocar de condomínio, a fila
// recomeça da primeira página e as respostas do anterior são descartadas.
function CondominiumQueue({ condominium, categories, titulo }) {
    const [queue, setQueue] = useState(null)
    const [firstPage, dispatchFirstPage] = useReducer(reducerDaLeitura, undefined, leituraInicial)
    const [failure, setFailure] = useState(null)
    const [loadingMore, setLoadingMore] = useState(false)
    const [focusId, setFocusId] = useState(null)
    const list = useRef(null)
    const wide = useTelaLarga()
    // Os relatos agrupados saem da fila: ela é relida quando o agrupamento avisa.
    const [version, setVersion] = useState(0)
    const [grouped, setGrouped] = useState(false)

    // O botão "Mostrar mais ocorrências" saiu com o foco: ele vai para o link da ocorrência indicada.
    useEffect(() => {
        if (focusId && document.activeElement === document.body) {
            list.current.querySelector(`a[href$="/ocorrencias/${focusId}"]`)?.focus()
        }
    }, [focusId])

    async function handleClassify(numero, categoriaSlug) {
        try {
            const token = await lerToken()
            const response = await classificarOcorrencia(
                token,
                numero,
                categoriaSlug,
            )

            if (!response.ok || !response.dados?.classificacao) {
                return {
                    ok: false,
                    status: response.status,
                }
            }

            setQueue((currentQueue) => {
                if (!currentQueue) return currentQueue

                return {
                    ...currentQueue,
                    items: currentQueue.items.map((occurrence) =>
                        occurrence.number === numero
                            ? {
                                ...occurrence,
                                classification: response.dados.classificacao,
                            }
                            : occurrence,
                    ),
                }
            })

            return { ok: true }
        } catch {
            return { ok: false, status: 0 }
        }
    }

    useEffect(() => {
        let active = true
        fetchPage(condominium.id, 1).then((result) => {
            if (!active) return
            if (result.items) {
                setQueue({ ...result, page: 1 })
                setFailure(null)
            } else setFailure(result)
            dispatchFirstPage({ tipo: ACAO_DA_LEITURA.RESPONDEU, resposta: result })
        })
        return () => {
            active = false
        }
    }, [condominium.id, firstPage.tentativa, version])

    useFocoNoTitulo(titulo, firstPage.falhaId > 0 && Boolean(queue))

    async function loadMore() {
        if (loadingMore) return

        setLoadingMore(true)
        setFailure(null)
        const page = queue.page + 1
        const result = await fetchPage(condominium.id, page)
        setLoadingMore(false)
        if (!result.items) {
            setFailure(result)
            return
        }
        // Um relato novo empurra os antigos para a página seguinte: não repete os já carregados.
        const loadedIds = new Set(queue.items.map((occurrence) => occurrence.id))
        const newItems = result.items.filter((occurrence) => !loadedIds.has(occurrence.id))
        setQueue({ ...result, items: [...queue.items, ...newItems], page })
        const haMais = page * result.perPage < result.total
        setFocusId(focoDepoisDeMostrarMais({ anteriores: queue.items, novas: newItems, haMais }))
    }

    if (firstPage.resposta?.status === 401 || failure?.status === 401) {
        return <Navigate to="/login" replace />
    }

    function renderOccurrences() {
        if (!queue) {
            return (
                <div className="occurrence-queue__list">
                    {firstPage.resposta
                        ? renderFalha(FALHA_AO_CARREGAR_A_FILA, firstPage, dispatchFirstPage)
                        : loadingMessage}
                </div>
            )
        }

        if (queue.items.length === 0) {
            return (
                <div className="occurrence-queue__list">
                    <p className="occurrence-queue__empty">
                        {grouped ? AGRUPAMENTO.semOutrosRelatos : t('Nenhuma ocorrência registrada')}
                        <br />
                        {t('Os novos relatos deste condomínio vão aparecer aqui.')}
                    </p>
                </div>
            )
        }

        if (wide) {
            return (
                <OccurrenceTable
                    condominiumName={condominium.name}
                    total={queue.total}
                    occurrences={queue.items}
                    categories={categories}
                    onClassify={handleClassify}
                />
            )
        }

        return (
            <div className="occurrence-queue__list">
                {queue.items.map((occurrence) => (
                    <OccurrenceItem
                        key={occurrence.id}
                        occurrence={occurrence}
                        categories={categories}
                        onClassify={handleClassify}
                    />
                ))}
            </div>
        )
    }

    // Na tabela, o condomínio e o total ficam na legenda; a barra de cima fica só com "Responsáveis".
    const showTableCaption = wide && queue?.items.length > 0

    return (
        <>
            <div className={showTableCaption ? 'occurrence-queue__active occurrence-queue__active--table' : 'occurrence-queue__active'}>
                {!showTableCaption && (
                    <>
                        <span>{t('Condomínio ativo:')}</span>
                        <strong>{condominium.name}</strong>
                        <span className="occurrence-queue__count" role="status">
                            {queue && (queue.total === 1 ? t('1 ocorrência') : t('{} ocorrências', queue.total))}
                        </span>
                    </>
                )}
                <Link
                    className="button button--secondary occurrence-queue__action"
                    to={`/responsaveis?condominio=${condominium.id}`}
                >
                    {t('Responsáveis')}
                </Link>
            </div>

            <Agrupamento
                condominio={condominium}
                filaCarregada={Boolean(queue)}
                onFilaMudou={setVersion}
                onTemGrupos={setGrouped}
            />

            <div ref={list}>{renderOccurrences()}</div>

            {queue && failure && errorMessage}

            {queue && queue.page * queue.perPage < queue.total && (
                <Button variant="secondary" onClick={loadMore} aria-disabled={loadingMore || undefined}>
                    {loadingMore ? t('Carregando…') : t('Mostrar mais ocorrências')}
                </Button>
            )}
        </>
    )
}

function FilaOcorrencias() {
    const navigate = useNavigate()
    const [searchParams, setSearchParams] = useSearchParams()
    const [escolhaParaParam, setEscolhaParaParam] = useState(null)
    const [areasReading, dispatchAreas] = useReducer(reducerDaLeitura, undefined, leituraInicial)
    const [condominiumsReading, dispatchCondominiums] = useReducer(
        reducerDaLeitura,
        undefined,
        leituraInicial,
    )
    const areasResponse = areasReading.resposta
    const condominiumsResponse = condominiumsReading.resposta
    const titulo = useRef(null)
    const focarTituloAposEscolha = useRef(false)

    useEffect(() => {
        let active = true

        async function loadCondominiums() {
            try {
                const token = await lerToken()
                const response = await buscarMeusCondominios(token, {
                    papel: 'sindico',
                    porPagina: 100,
                })

                if (active) {
                    dispatchCondominiums({ tipo: ACAO_DA_LEITURA.RESPONDEU, resposta: response })
                }
            } catch {
                if (active) {
                    dispatchCondominiums({
                        tipo: ACAO_DA_LEITURA.RESPONDEU,
                        resposta: { ok: false, status: 0, dados: null },
                    })
                }
            }
        }

        loadCondominiums()

        return () => {
            active = false
        }
    }, [condominiumsReading.tentativa])

    useEffect(() => {
        let active = true

        async function loadAreas() {
            try {
                const token = await lerToken()
                const response = await buscarAreas(token)

                if (active) {
                    dispatchAreas({ tipo: ACAO_DA_LEITURA.RESPONDEU, resposta: response })
                }
            } catch {
                if (active) {
                    dispatchAreas({
                        tipo: ACAO_DA_LEITURA.RESPONDEU,
                        resposta: { ok: false, status: 0, dados: null },
                    })
                }
            }
        }

        loadAreas()

        return () => {
            active = false
        }
    }, [areasReading.tentativa])
    const list = condominiumsResponse?.dados?.condominios
    const condominiums =
        condominiumsResponse?.ok && Array.isArray(list)
            ? list.map((condominium) => ({
                id: String(condominium.id),
                name: condominium.nome,
            }))
            : null

    const areas = areasResponse?.ok ? areasResponse.dados?.areas : null
    const categories = Array.isArray(areas) ? categoriasDasAreas(areas) : []
    const requestedId = searchParams.get('condominio')
    const acesso = condominiums !== null
        ? resolverCondominioDoLink({ condominios: condominiums, parametroUrl: requestedId })
        : null
    const selectedCondominium = acesso && acesso.tipo !== 'indisponivel'
        ? acesso.condominio
        : null
    const selectedId = selectedCondominium?.id
    const condominioIndisponivel = acesso?.tipo === 'indisponivel' ? acesso : null
    const escolhendoCondominio = Boolean(
        condominioIndisponivel?.recuperacao === 'escolher' &&
        escolhaParaParam === (requestedId ?? ''),
    )
    const areasFailed = Boolean(areasResponse) && !Array.isArray(areas)

    useFocoNoTitulo(titulo, condominiumsReading.falhaId > 0 && condominiums?.length > 0)
    useFocoNoTitulo(titulo, areasReading.falhaId > 0 && Array.isArray(areas))

    useEffect(() => {
        if (escolhendoCondominio) {
            titulo.current?.focus()
        }
    }, [escolhendoCondominio])

    useEffect(() => {
        if (selectedId && focarTituloAposEscolha.current) {
            focarTituloAposEscolha.current = false
            titulo.current?.focus()
        }
    }, [selectedId])

    useEffect(() => {
        if (requestedId === null && selectedId) {
            setSearchParams({ condominio: selectedId }, { replace: true })
        }
    }, [requestedId, selectedId, setSearchParams])

    function selecionarCondominioDisponivel(id) {
        focarTituloAposEscolha.current = true
        setEscolhaParaParam(null)
        setSearchParams({ condominio: id })
    }

    if (condominiumsResponse?.status === 401) {
        return <Navigate to="/login" replace />
    }
    if (acesso?.tipo === 'sem_parametro' && !selectedCondominium) {
        return <Navigate to="/ocorrencias/nova" replace />
    }

    return (
        <div className="occurrence-queue">
            <PageHeader userRole={t('Síndico')} />

            <main className="occurrence-queue__main">
                <header className="occurrence-queue__heading">
                    <h1 ref={titulo} tabIndex={-1}>
                        {escolhendoCondominio
                            ? TEXTOS_ACESSO_CONDOMINIO.tituloEscolha
                            : t('Fila de ocorrências')}
                    </h1>
                    <p>
                        {escolhendoCondominio
                            ? TEXTOS_ACESSO_CONDOMINIO.subtituloEscolha.fila
                            : t('Acompanhe as ocorrências dos seus condomínios.')}
                    </p>
                </header>

                <section className="occurrence-queue__section">
                    {condominioIndisponivel ? (
                        <CondominioIndisponivel
                            key={requestedId ?? 'sem-param'}
                            estado={condominioIndisponivel}
                            escolhendo={escolhendoCondominio}
                            onIniciarEscolha={() => setEscolhaParaParam(requestedId ?? '')}
                            onSelecionar={selecionarCondominioDisponivel}
                            acaoSemOpcoes={{
                                rotulo: TEXTOS_ACESSO_CONDOMINIO.botaoIrParaFormulario,
                                onClick: () => navigate('/ocorrencias/nova'),
                            }}
                        />
                    ) : selectedCondominium ? (
                        <>
                            <CondominiumSelector
                                condominiums={condominiums}
                                selectedCondominiumId={selectedId}
                                onChange={(id) => setSearchParams({ condominio: id })}
                            />

                            {areasFailed &&
                                renderFalha(
                                    t('Não foi possível carregar as categorias.'),
                                    areasReading,
                                    dispatchAreas,
                                )}

                            <CondominiumQueue
                                key={selectedId}
                                condominium={selectedCondominium}
                                categories={categories}
                                titulo={titulo}
                            />
                        </>
                    ) : condominiumsResponse ? (
                        renderFalha(FALHA_AO_CARREGAR_A_FILA, condominiumsReading, dispatchCondominiums)
                    ) : (
                        loadingMessage
                    )}
                </section>
            </main>
        </div>
    )
}

export default FilaOcorrencias
