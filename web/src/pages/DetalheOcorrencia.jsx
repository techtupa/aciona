import { useCallback, useEffect, useReducer, useRef } from 'react'
import { Link, Navigate, useLocation, useParams } from 'react-router-dom'
import { ArrowLeft, MapPin } from 'lucide-react'
import PageHeader from '../components/PageHeader'
import StatusBadge from '../components/StatusBadge'
import FeedbackMessage from '../components/FeedbackMessage'
import Button from '../components/Button'
import Carregando from '../components/Carregando'
import PrioridadeAtual from '../components/PrioridadeAtual'
import { podeRevisar } from '../ocorrencias/prioridade'
import Encaminhamento from '../components/Encaminhamento'
import { lerToken } from '../lib/supabase'
import { buscarDetalheDaOcorrencia, revisarPrioridade } from '../services/api'
import { ACAO, FALHA_AO_CARREGAR, acaoDaCarga, estadoInicial, reducer, retornoParaFila } from '../ocorrencias/detalhe'
import { dataEHora } from '../ocorrencias/data'
import { STATUS } from '../ocorrencias/status'
import './DetalheOcorrencia.css'

// Lê a ocorrência e devolve a ação para o reducer.
async function carregar(numero, cargaId) {
    try {
        const token = await lerToken()
        return acaoDaCarga(cargaId, await buscarDetalheDaOcorrencia(token, numero))
    } catch {
        return acaoDaCarga(cargaId, { ok: false, status: 0, dados: null })
    }
}

// Uma ocorrência. Quem usa passa o número como key: ao abrir outra, o estado recomeça e a
// resposta da anterior é descartada.
function Ocorrencia({ numero }) {
    const { state: navegacao } = useLocation()
    const [estado, dispatch] = useReducer(reducer, undefined, estadoInicial)
    const { carga, cargaId, ocorrencia, tentando, falhaId } = estado
    const titulo = useRef(null)
    const tentar = useRef(null)
    const atualizarStatus = useCallback(
        (status) => dispatch({ tipo: ACAO.ATUALIZAR_STATUS, status }),
        [],
    )
    const naoEncontrada = useCallback(() => dispatch({ tipo: ACAO.NAO_ENCONTRADA }), [])

    useEffect(() => {
        carregar(numero, cargaId).then(dispatch)
    }, [numero, cargaId])

    // Ao abrir, o foco vai para o título.
    useEffect(() => {
        titulo.current?.focus()
    }, [carga])

    // A caixa de uma nova falha é outra: o foco volta ao botão dela, se a pessoa não saiu dali.
    useEffect(() => {
        if (falhaId && document.activeElement === document.body) tentar.current?.focus()
    }, [falhaId])

    if (carga === 'sem_sessao') {
        return <Navigate to="/login" replace />
    }

    async function revisar(corpo) {
        try {
            const token = await lerToken()
            const { ok, status, dados } = await revisarPrioridade(token, numero, corpo)
            if (ok) {
                dispatch({ tipo: ACAO.PRIORIDADE_SALVA, prioridade: dados.prioridade, historico: dados.historico })
                return { tipo: 'resultado', dados }
            }
            if ([401, 403, 404].includes(status)) dispatch({ tipo: ACAO.CARREGAR_FALHA, cargaId, status })
            if (status === 409) {
                const carga = await carregar(numero, cargaId)
                const encerrada = dados.error === 'prioridade_nao_revisavel'
                if (carga.ocorrencia || encerrada || [401, 403, 404].includes(carga.status)) dispatch(carga)
                if (encerrada || (carga.ocorrencia && !podeRevisar(carga.ocorrencia))) return { tipo: 'nao_revisavel' }
                if (carga.ocorrencia) return { tipo: 'desatualizada', prioridade: carga.ocorrencia.prioridade }
                return { tipo: 'erro', mensagem: FALHA_AO_CARREGAR }
            }
            return { tipo: 'erro', campos: dados?.campos, mensagem: dados?.mensagem }
        } catch {
            return { tipo: 'erro' }
        }
    }

    function renderConteudo() {
        if (carga === 'carregando') {
            return (
                <Carregando
                    className="detalhe-ocorrencia__carregando"
                    texto="Carregando a ocorrência…"
                />
            )
        }

        if (carga === 'falha') {
            // O texto do botão não muda: ele está no alerta, que seria lido inteiro de novo. A `key` recria
            // o alerta a cada nova falha, para ela ser anunciada.
            return (
                <FeedbackMessage key={falhaId} variant="error" title={FALHA_AO_CARREGAR}>
                    <div className="detalhe-ocorrencia__acao">
                        <Button
                            ref={tentar}
                            variant="secondary"
                            onClick={() => dispatch({ tipo: ACAO.TENTAR_DE_NOVO })}
                            aria-disabled={tentando || undefined}
                        >
                            Tentar novamente
                        </Button>
                    </div>
                </FeedbackMessage>
            )
        }

        if (carga === 'nao_encontrada') {
            return (
                <h1 ref={titulo} tabIndex={-1}>
                    Ocorrência não encontrada.
                </h1>
            )
        }

        const status = STATUS[ocorrencia.status]

        return (
            <>
                <header className="detalhe-ocorrencia__cabecalho">
                    <p className="detalhe-ocorrencia__condominio">{ocorrencia.condominio}</p>

                    <div className="detalhe-ocorrencia__identificacao">
                        <span className="detalhe-ocorrencia__numero">{ocorrencia.numero}</span>
                        <StatusBadge status={status?.variante}>{status?.rotulo}</StatusBadge>
                    </div>

                    <h1 ref={titulo} tabIndex={-1}>
                        {ocorrencia.resumo}
                    </h1>

                    <p className="detalhe-ocorrencia__registro">
                        <span className="detalhe-ocorrencia__local">
                            <MapPin size={16} aria-hidden="true" />
                            {ocorrencia.local}
                        </span>
                        <span className="detalhe-ocorrencia__separador" aria-hidden="true">·</span>
                        <time dateTime={ocorrencia.criado_em}>
                            {dataEHora(ocorrencia.criado_em)}
                        </time>
                    </p>
                </header>

                <div className="detalhe-ocorrencia__colunas">
                    <div className="detalhe-ocorrencia__leitura">
                        <section className="detalhe-ocorrencia__card">
                            <h2>Relato original</h2>
                            <p className="detalhe-ocorrencia__relato">{ocorrencia.descricao}</p>
                        </section>

                        {ocorrencia.complementos.length > 0 && (
                            <section className="detalhe-ocorrencia__card">
                                <h2>Informações complementares</h2>
                                <p className="detalhe-ocorrencia__origem">
                                    <span>Perguntas sugeridas por IA</span>
                                    <span className="detalhe-ocorrencia__separador" aria-hidden="true">·</span>
                                    <span>Respostas de quem registrou</span>
                                </p>

                                <dl className="detalhe-ocorrencia__complementos">
                                    {ocorrencia.complementos.map((complemento) => (
                                        <div key={complemento.ordem}>
                                            <dt>{complemento.pergunta}</dt>
                                            <dd>{complemento.resposta}</dd>
                                        </div>
                                    ))}
                                </dl>
                            </section>
                        )}
                    </div>

                    <div className="detalhe-ocorrencia__leitura">
                        {ocorrencia.prioridade && <PrioridadeAtual ocorrencia={ocorrencia} onRevisar={revisar} />}
                        <Encaminhamento
                            ocorrencia={ocorrencia}
                            onStatus={atualizarStatus}
                            onNaoEncontrada={naoEncontrada}
                        />
                    </div>
                </div>
            </>
        )
    }

    // O condomínio vem da ocorrência, nunca da URL.
    const fila = retornoParaFila(ocorrencia?.condominio_id, navegacao?.filtrosDaFila)

    return (
        <div className="detalhe-ocorrencia">
            <PageHeader userRole="Síndico" />

            <main className="detalhe-ocorrencia__main">
                <Link className="detalhe-ocorrencia__voltar" to={fila}>
                    <ArrowLeft size={20} aria-hidden="true" />
                    Voltar para a fila
                </Link>

                {renderConteudo()}
            </main>
        </div>
    )
}

function DetalheOcorrencia() {
    const { numero } = useParams()
    return <Ocorrencia key={numero} numero={numero} />
}

export default DetalheOcorrencia
