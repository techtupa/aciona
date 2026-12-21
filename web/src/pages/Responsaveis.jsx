import { t } from '../i18n/idioma.js'
import { useEffect, useReducer, useRef, useState } from 'react'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom'
import PageHeader from '../components/PageHeader'
import CondominiumSelector from '../components/CondominiumSelector'
import CondominioIndisponivel from '../components/CondominioIndisponivel'
import ResponsavelForm from '../components/ResponsavelForm'
import ResponsaveisLista from '../components/ResponsaveisLista'
import Button from '../components/Button'
import Carregando from '../components/Carregando'
import { lerToken } from '../lib/supabase'
import {
    buscarMeusCondominios,
    buscarPessoasElegiveis,
    buscarResponsaveis,
    definirResponsavel,
    removerResponsavel,
} from '../services/api'
import {
    ACAO,
    derivar,
    estadoInicial,
    reducer,
} from '../responsaveis/estado'
import { ACAO_DA_LEITURA, leituraInicial, reducerDaLeitura } from '../leitura/estado'
import { acaoDaCarga, acaoDasPessoas, acaoDoEnvio } from '../responsaveis/resultado'
import { TEXTOS } from '../responsaveis/textos'
import {
    TEXTOS_ACESSO_CONDOMINIO,
    resolverCondominioDoLink,
} from '../condominios/acesso-link'
import './Responsaveis.css'

// Lê os responsáveis e o total de pessoas elegíveis do condomínio e devolve a ação para o reducer.
async function carregar(condominioId, cargaId) {
    try {
        const token = await lerToken()
        const [responsaveis, elegiveis] = await Promise.all([
            buscarResponsaveis(token, condominioId),
            buscarPessoasElegiveis(token, condominioId, { porPagina: 1 }),
        ])
        return acaoDaCarga(cargaId, responsaveis, elegiveis)
    } catch {
        return { tipo: ACAO.CARREGAR_FALHA, cargaId, status: 0 }
    }
}

// Lê a página pedida das pessoas que atendem a área e devolve a ação para o reducer.
async function carregarPessoas(condominioId, pedido) {
    try {
        const token = await lerToken()
        const resposta = await buscarPessoasElegiveis(token, condominioId, {
            areaId: pedido.areaId,
            pagina: pedido.pagina,
            porPagina: 100,
        })
        return acaoDasPessoas(pedido, resposta)
    } catch {
        return acaoDasPessoas(pedido, { ok: false, status: 0, dados: null })
    }
}

// Faz o envio do pedido (salvar ou remover) e devolve a ação com o resultado.
async function executar(pedido) {
    try {
        const token = await lerToken()
        const resposta =
            pedido.envio === 'salvar'
                ? await definirResponsavel(token, pedido.condominioId, pedido.areaId, {
                    usuario_id: pedido.usuarioId,
                    designacao_atual_id: pedido.designacaoAtualId,
                })
                : await removerResponsavel(
                    token,
                    pedido.condominioId,
                    pedido.areaId,
                    pedido.designacaoId,
                )
        return acaoDoEnvio(pedido, resposta)
    } catch {
        return acaoDoEnvio(pedido, { ok: false, status: 0, dados: null })
    }
}

// Responsáveis de um condomínio. Quem usa passa o id como key: ao trocar de condomínio,
// o estado recomeça e as respostas do anterior são descartadas.
function ResponsaveisDoCondominio({ condominium }) {
    const [estado, dispatch] = useReducer(reducer, condominium.id, estadoInicial)
    const vista = derivar(estado)
    const tentar = useRef(null)

    // O formulário que tinha o foco saiu com a falha da releitura: o foco vai para o botão.
    useEffect(() => {
        if (vista.falhaId && document.activeElement === document.body) tentar.current?.focus()
    }, [vista.falhaId])

    useEffect(() => {
        let active = true
        carregar(condominium.id, estado.cargaId).then((acao) => {
            if (active) dispatch(acao)
        })
        return () => {
            active = false
        }
    }, [condominium.id, estado.cargaId])

    useEffect(() => {
        if (!estado.pedidoDaLista) return undefined
        let active = true
        carregarPessoas(condominium.id, estado.pedidoDaLista).then((acao) => {
            if (active) dispatch(acao)
        })
        return () => {
            active = false
        }
    }, [condominium.id, estado.pedidoDaLista])

    // O pedido sai daqui, e não de um efeito, para não ir duas vezes no StrictMode.
    function enviar(envio) {
        const acao = { tipo: ACAO.ENVIAR, envio }
        const proximo = reducer(estado, acao)
        if (proximo === estado) return
        dispatch(acao)
        executar(proximo.pedido).then(dispatch)
    }

    if (vista.semSessao) return <Navigate to="/login" replace />

    return (
        <>
            <div className="responsaveis__active">
                <span>{t('Condomínio ativo:')}</span>
                <strong>{condominium.name}</strong>
            </div>

            {vista.carregando && (
                <Carregando className="responsaveis__estado" texto={TEXTOS.carregando} />
            )}

            {vista.falha && (
                <div className="responsaveis__estado">
                    {/* A `key` recria só o alerta, para a nova falha ser anunciada sem tirar o foco. */}
                    <p key={vista.falhaId} role="alert">{TEXTOS.falhaConsulta}</p>
                    <Button
                        ref={tentar}
                        variant="secondary"
                        onClick={() => dispatch({ tipo: ACAO.TENTAR_DE_NOVO })}
                        aria-disabled={vista.tentando || undefined}
                    >
                        {TEXTOS.tentarNovamente}
                    </Button>
                </div>
            )}

            {estado.carga === 'pronta' && (
                <div className="responsaveis__grid">
                    <ResponsavelForm
                        vista={vista}
                        onArea={(areaId) => dispatch({ tipo: ACAO.SELECIONAR_AREA, areaId })}
                        onPessoa={(pessoaId) =>
                            dispatch({ tipo: ACAO.SELECIONAR_PESSOA, pessoaId })
                        }
                        onPedirPessoas={() => dispatch({ tipo: ACAO.PEDIR_PESSOAS })}
                        onSalvar={() => enviar('salvar')}
                        onRemover={() => enviar('remover')}
                    />
                    <ResponsaveisLista linhas={vista.linhas} />
                </div>
            )}
        </>
    )
}

function Responsaveis() {
    const navigate = useNavigate()
    const [searchParams, setSearchParams] = useSearchParams()
    const [escolhaParaParam, setEscolhaParaParam] = useState(null)
    const [leitura, dispatch] = useReducer(reducerDaLeitura, undefined, leituraInicial)
    const { resposta: condominiumsResponse, tentativa, tentando, falhaId } = leitura
    const titulo = useRef(null)
    const focarTituloAposEscolha = useRef(false)

    useEffect(() => {
        let active = true
        lerToken()
            .then((token) => buscarMeusCondominios(token, { papel: 'sindico', porPagina: 100 }))
            .catch(() => ({ ok: false, status: 0, dados: null }))
            .then((resposta) => {
                if (active) dispatch({ tipo: ACAO_DA_LEITURA.RESPONDEU, resposta })
            })
        return () => {
            active = false
        }
    }, [tentativa])

    const list = condominiumsResponse?.dados?.condominios
    const condominiums =
        condominiumsResponse?.ok && Array.isArray(list)
            ? list.map((condominium) => ({
                id: String(condominium.id),
                name: condominium.nome,
            }))
            : null

    // O botão da nova tentativa sai quando ela dá certo: o foco vai para o título. Com a lista vazia, a página
    // troca de rota (<Navigate>) e o título não existe mais.
    const saiuOBotao = falhaId > 0 && condominiums?.length > 0
    useEffect(() => {
        if (saiuOBotao && document.activeElement === document.body) titulo.current?.focus()
    }, [saiuOBotao])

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

    let conteudo = <Carregando className="responsaveis__estado" texto={TEXTOS.carregando} />
    if (condominioIndisponivel) {
        conteudo = (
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
        )
    } else if (selectedCondominium) {
        conteudo = (
            <>
                <CondominiumSelector
                    condominiums={condominiums}
                    selectedCondominiumId={selectedId}
                    onChange={(id) => setSearchParams({ condominio: id })}
                />
                <ResponsaveisDoCondominio
                    key={selectedId}
                    condominium={selectedCondominium}
                />
            </>
        )
    } else if (condominiumsResponse) {
        conteudo = (
            <div className="responsaveis__estado">
                <p key={falhaId} role="alert">{TEXTOS.falhaConsulta}</p>
                <Button
                    variant="secondary"
                    onClick={() => dispatch({ tipo: ACAO_DA_LEITURA.TENTAR_DE_NOVO })}
                    aria-disabled={tentando || undefined}
                >
                    {TEXTOS.tentarNovamente}
                </Button>
            </div>
        )
    }

    const mostrarVoltarFila = condominioIndisponivel?.recuperacao !== 'sem_opcoes'

    return (
        <div className="responsaveis">
            <PageHeader userRole={t('Síndico')} />

            <main className="responsaveis__main">
                {mostrarVoltarFila && (
                    <Link
                        className="button button--secondary responsaveis__voltar"
                        to={selectedId ? `/ocorrencias/fila?condominio=${selectedId}` : '/ocorrencias/fila'}
                    >
                        {t('Voltar à fila')}
                    </Link>
                )}

                <header className="responsaveis__heading">
                    <h1 ref={titulo} tabIndex={-1}>
                        {escolhendoCondominio
                            ? TEXTOS_ACESSO_CONDOMINIO.tituloEscolha
                            : t('Responsáveis do condomínio')}
                    </h1>
                    <p>
                        {escolhendoCondominio
                            ? TEXTOS_ACESSO_CONDOMINIO.subtituloEscolha.responsaveis
                            : t('Configure quem pode atender cada área no condomínio ativo.')}
                    </p>
                </header>

                <section className="responsaveis__section">{conteudo}</section>
            </main>
        </div>
    )
}

export default Responsaveis
