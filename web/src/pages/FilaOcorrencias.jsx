import { useEffect, useRef, useState } from 'react'
import { Link, Navigate, useSearchParams } from 'react-router-dom'
import PageHeader from '../components/PageHeader'
import CondominiumSelector from '../components/CondominiumSelector'
import OccurrenceItem from '../components/OccurrenceItem'
import Button from '../components/Button'
import { lerToken } from '../lib/supabase'
import {
    buscarMeusCondominios,
    buscarOcorrencias,
    buscarAreas,
    classificarOcorrencia,
} from '../services/api'
import { categoriasDasAreas } from '../ocorrencias/categorias'
import { focoDepoisDeMostrarMais } from '../ocorrencias/fila'
import './FilaOcorrencias.css'

function toOccurrence(item) {
    return {
        id: item.numero,
        number: item.numero,
        summary: item.resumo,
        location: item.local,
        status: item.status,
        createdAt: item.criado_em,
        classification: item.classificacao,
        responsible: item.responsavel,
        priority: item.prioridade,
    }
}

const loadingMessage = (
    <p className="occurrence-queue__empty" role="status">
        Carregando a fila…
    </p>
)

const errorMessage = (
    <p className="occurrence-queue__empty" role="alert">
        Não foi possível carregar a fila. Tente de novo.
    </p>
)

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
function CondominiumQueue({ condominium, categories }) {
    const [queue, setQueue] = useState(null)
    const [failure, setFailure] = useState(null)
    const [loadingMore, setLoadingMore] = useState(false)
    const [focusId, setFocusId] = useState(null)
    const list = useRef(null)

    // O botão "Mostrar mais ocorrências" saiu com o foco: ele vai para o link da ocorrência indicada.
    useEffect(() => {
        if (focusId && document.activeElement === document.body) {
            list.current.querySelector(`a[href="/ocorrencias/${focusId}"]`)?.focus()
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
            if (result.items) setQueue({ ...result, page: 1 })
            else setFailure(result)
        })
        return () => {
            active = false
        }
    }, [condominium.id])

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

    if (failure?.status === 401) {
        return <Navigate to="/login" replace />
    }

    function renderOccurrences() {
        if (!queue) return failure ? errorMessage : loadingMessage

        if (queue.items.length === 0) {
            return (
                <p className="occurrence-queue__empty">
                    Nenhuma ocorrência registrada
                    <br />
                    Os novos relatos deste condomínio vão aparecer aqui.
                </p>
            )
        }

        return queue.items.map((occurrence) => (
            <OccurrenceItem
                key={occurrence.id}
                occurrence={occurrence}
                categories={categories}
                onClassify={handleClassify}
            />
        ))
    }

    return (
        <>
            <div className="occurrence-queue__active">
                <span>Condomínio ativo:</span>
                <strong>{condominium.name}</strong>
                <span className="occurrence-queue__count" role="status">
                    {queue && (queue.total === 1 ? '1 ocorrência' : `${queue.total} ocorrências`)}
                </span>
                <Link
                    className="button button--secondary occurrence-queue__action"
                    to={`/responsaveis?condominio=${condominium.id}`}
                >
                    Responsáveis
                </Link>
            </div>

            <div className="occurrence-queue__list" ref={list}>
                {renderOccurrences()}
            </div>

            {queue && failure && errorMessage}

            {queue && queue.page * queue.perPage < queue.total && (
                <Button variant="secondary" onClick={loadMore} aria-disabled={loadingMore || undefined}>
                    {loadingMore ? 'Carregando…' : 'Mostrar mais ocorrências'}
                </Button>
            )}
        </>
    )
}

function FilaOcorrencias() {
    const [searchParams, setSearchParams] = useSearchParams()
    const [areasResponse, setAreasResponse] = useState(null)
    const [condominiumsResponse, setCondominiumsResponse] = useState(null)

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
                    setCondominiumsResponse(response)
                }
            } catch {
                if (active) {
                    setCondominiumsResponse({
                        ok: false,
                        status: 0,
                        dados: null,
                    })
                }
            }
        }

        loadCondominiums()

        return () => {
            active = false
        }
    }, [])

    useEffect(() => {
        let active = true

        async function loadAreas() {
            try {
                const token = await lerToken()
                const response = await buscarAreas(token)

                if (active) {
                    setAreasResponse(response)
                }
            } catch {
                if (active) {
                    setAreasResponse({
                        ok: false,
                        status: 0,
                        dados: null,
                    })
                }
            }
        }

        loadAreas()

        return () => {
            active = false
        }
    }, [])
    const list = condominiumsResponse?.dados?.condominios
    const condominiums =
        condominiumsResponse?.ok && Array.isArray(list)
            ? list.map((condominium) => ({
                id: String(condominium.id),
                name: condominium.nome,
            }))
            : null

    const categories = areasResponse?.ok
        ? categoriasDasAreas(areasResponse.dados?.areas)
        : []
    const requestedId = searchParams.get('condominio')
    const selectedCondominium =
        condominiums?.find((condominium) => condominium.id === requestedId) ??
        condominiums?.[0]
    const selectedId = selectedCondominium?.id

    useEffect(() => {
        if (selectedId && selectedId !== requestedId) {
            setSearchParams({ condominio: selectedId }, { replace: true })
        }
    }, [selectedId, requestedId, setSearchParams])

    if (condominiumsResponse?.status === 401) {
        return <Navigate to="/login" replace />
    }
    if (condominiums?.length === 0) {
        return <Navigate to="/ocorrencias/nova" replace />
    }

    return (
        <div className="occurrence-queue">
            <PageHeader userRole="Síndico" />

            <main className="occurrence-queue__main">
                <header className="occurrence-queue__heading">
                    <h1>Fila de ocorrências</h1>
                    <p>
                        Acompanhe as ocorrências dos seus condomínios.
                    </p>
                </header>

                <section className="occurrence-queue__section">
                    {condominiums ? (
                        <>
                            <CondominiumSelector
                                condominiums={condominiums}
                                selectedCondominiumId={selectedId}
                                onChange={(id) => setSearchParams({ condominio: id })}
                            />

                            <CondominiumQueue
                                key={selectedId}
                                condominium={selectedCondominium}
                                categories={categories}
                            />
                        </>
                    ) : (
                        condominiumsResponse ? errorMessage : loadingMessage
                    )}
                </section>
            </main>
        </div>
    )
}

export default FilaOcorrencias
