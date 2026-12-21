import { t } from '../i18n/idioma.js'
import { useEffect, useReducer, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import Button from '../components/Button'
import Carregando from '../components/Carregando'
import CondominiumCard from '../components/CondominiumCard'
import CondominioIndisponivel from '../components/CondominioIndisponivel'
import FeedbackMessage from '../components/FeedbackMessage'
import Input from '../components/Input'
import PageHeader from '../components/PageHeader'
import Textarea from '../components/Textarea'
import PerguntasComplementares from '../components/PerguntasComplementares'
import { lerToken, supabase } from '../lib/supabase'
import { LIMITE_DESCRICAO, LIMITE_LOCAL } from '../ocorrencias/perguntas'
import { PAPEIS_DE_OCORRENCIA } from '../ocorrencias/papeis'
import { ACAO, ETAPA, derivar, estadoInicial, reducer } from '../ocorrencias/fluxo'
import {
    TEXTOS_ACESSO_CONDOMINIO,
    resolverCondominioDoLink,
} from '../condominios/acesso-link'
import {
    buscarMeusCondominios,
    criarOcorrencia,
    sugerirCategoria,
    sugerirPerguntas,
} from '../services/api'
import './NovaOcorrencia.css'

function gerarIdSolicitacao() {
    if (typeof globalThis.crypto?.randomUUID === 'function') {
        return globalThis.crypto.randomUUID()
    }

    const bytes = new Uint8Array(16)
    globalThis.crypto.getRandomValues(bytes)
    bytes[6] = (bytes[6] & 0x0f) | 0x40
    bytes[8] = (bytes[8] & 0x3f) | 0x80
    const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

function focarPrimeiroCampoInvalido(form, errosCampos) {
    const primeiraRespostaInvalida = Object.keys(errosCampos?.respostas ?? {})[0]
    const primeiroCampo = errosCampos?.local
        ? 'local'
        : errosCampos?.descricao
            ? 'descricao'
            : primeiraRespostaInvalida
                ? `resposta-${primeiraRespostaInvalida}`
                : null

    if (primeiroCampo) {
        form?.elements?.[primeiroCampo]?.focus()
    }
}

function NovaOcorrencia() {
    const navigate = useNavigate()
    const [searchParams, setSearchParams] = useSearchParams()
    const condominioParam = searchParams.get('condominio')

    const [tentativaCondominio, setTentativaCondominio] = useState(0)
    const [escolhaParaParam, setEscolhaParaParam] = useState(null)
    const [estadoCondominio, setEstadoCondominio] = useState(() => ({
        param: condominioParam,
        carregando: true,
        condominios: null,
        erro: '',
        podeTentarNovamente: false,
    }))

    const [estado, dispatch] = useReducer(reducer, undefined, estadoInicial)
    const vista = derivar(estado)

    const tituloRef = useRef(null)
    const focarTituloAposEscolhaRef = useRef(false)
    const formRef = useRef(null)
    const perguntasTituloRef = useRef(null)
    const confirmacaoTituloRef = useRef(null)
    const etapaAnteriorRef = useRef(estado.etapa)
    const [focoErro, setFocoErro] = useState(null)
    const avaliandoRef = useRef(false)
    const enviandoRef = useRef(false)
    const avaliacaoAbortRef = useRef(null)
    const avaliacaoSeqRef = useRef(0)
    const envioSeqRef = useRef(0)
    const montadoRef = useRef(true)

    useEffect(() => {
        const entrouNasPerguntas =
            etapaAnteriorRef.current === ETAPA.AVALIANDO &&
            estado.etapa === ETAPA.PERGUNTAS

        if (entrouNasPerguntas && vista.mostrandoPerguntas) {
            perguntasTituloRef.current?.focus()
        }

        etapaAnteriorRef.current = estado.etapa
    }, [estado.etapa, vista.mostrandoPerguntas])

    useEffect(() => {
        if (focoErro) {
            focarPrimeiroCampoInvalido(formRef.current, focoErro.errosCampos)
        }
    }, [focoErro])

    useEffect(() => {
        if (estado.numeroConfirmado) {
            confirmacaoTituloRef.current?.focus()
        }
    }, [estado.numeroConfirmado])

    useEffect(() => {
        montadoRef.current = true
        return () => {
            montadoRef.current = false
            avaliacaoSeqRef.current += 1
            avaliacaoAbortRef.current?.abort()
            avaliacaoAbortRef.current = null
            avaliandoRef.current = false
            envioSeqRef.current += 1
            enviandoRef.current = false
        }
    }, [])

    useEffect(() => {
        avaliacaoSeqRef.current += 1
        avaliacaoAbortRef.current?.abort()
        avaliacaoAbortRef.current = null
        avaliandoRef.current = false
        envioSeqRef.current += 1
        enviandoRef.current = false
        dispatch({ tipo: ACAO.TROCAR_CONDOMINIO })
    }, [condominioParam])

    useEffect(() => {
        let ativo = true

        async function carregarCondominio() {
            const token = await lerToken()
            if (!ativo) return

            if (!token) {
                navigate('/login', { replace: true })
                return
            }

            const resposta = await buscarMeusCondominios(token, {
                papel: PAPEIS_DE_OCORRENCIA.join(','),
                porPagina: 100,
            })
            if (!ativo) return

            if (resposta.status === 401) {
                await supabase.auth.signOut({ scope: 'local' })
                if (!ativo) return
                navigate('/login', { replace: true })
                return
            }

            const condominios = resposta.dados?.condominios
            if (!resposta.ok || !Array.isArray(condominios)) {
                setEstadoCondominio({
                    param: condominioParam,
                    carregando: false,
                    condominios: null,
                    erro: t('Não foi possível carregar o seu condomínio. Tente novamente.'),
                    podeTentarNovamente: true,
                })
                return
            }

            if (condominios.length === 0 && condominioParam === null) {
                await supabase.auth.signOut({ scope: 'local' })
                if (!ativo) return
                navigate('/login', { replace: true, state: { aviso: 'sem_acesso' } })
                return
            }

            setEstadoCondominio({
                param: condominioParam,
                carregando: false,
                condominios,
                erro: '',
                podeTentarNovamente: false,
            })
        }

        carregarCondominio()

        return () => {
            ativo = false
        }
    }, [condominioParam, navigate, tentativaCondominio])

    const carregandoCondominio = estadoCondominio.carregando || estadoCondominio.param !== condominioParam
    const acessoCondominio = !carregandoCondominio && Array.isArray(estadoCondominio.condominios)
        ? resolverCondominioDoLink({
            condominios: estadoCondominio.condominios,
            parametroUrl: condominioParam,
        })
        : null
    const condominioAtivo = acessoCondominio && acessoCondominio.tipo !== 'indisponivel'
        ? acessoCondominio.condominio
        : null
    const condominioIndisponivel = acessoCondominio?.tipo === 'indisponivel'
        ? acessoCondominio
        : null
    const escolhendoCondominio = Boolean(
        condominioIndisponivel?.recuperacao === 'escolher' &&
        escolhaParaParam === (condominioParam ?? ''),
    )
    const erroCondominio = carregandoCondominio ? '' : estadoCondominio.erro
    const podeTentarNovamenteCondominio = carregandoCondominio ? false : estadoCondominio.podeTentarNovamente
    const userRole = condominioAtivo?.papel === 'sindico' ? t('Síndico') : t('Morador')

    useEffect(() => {
        if (escolhendoCondominio) {
            tituloRef.current?.focus()
        }
    }, [escolhendoCondominio])

    useEffect(() => {
        if (condominioAtivo && focarTituloAposEscolhaRef.current) {
            focarTituloAposEscolhaRef.current = false
            tituloRef.current?.focus()
        }
    }, [condominioAtivo])

    function selecionarCondominioDisponivel(id) {
        focarTituloAposEscolhaRef.current = true
        setEscolhaParaParam(null)
        setSearchParams({ condominio: id })
    }

    async function voltarParaEntradaSemAcesso() {
        await supabase.auth.signOut({ scope: 'local' })
        navigate('/login', { replace: true, state: { aviso: 'sem_acesso' } })
    }

    function recarregarCondominio() {
        setEstadoCondominio({
            param: condominioParam,
            carregando: true,
            condominios: null,
            erro: '',
            podeTentarNovamente: false,
        })
        setTentativaCondominio((atual) => atual + 1)
    }

    async function irParaLogin() {
        await supabase.auth.signOut({ scope: 'local' })
        navigate('/login', { replace: true })
    }

    function cancelarAvaliacaoEmAndamento() {
        avaliacaoSeqRef.current += 1
        avaliacaoAbortRef.current?.abort()
        avaliacaoAbortRef.current = null
        avaliandoRef.current = false
    }

    function iniciarNovoRegistro() {
        cancelarAvaliacaoEmAndamento()
        envioSeqRef.current += 1
        enviandoRef.current = false
        dispatch({ tipo: ACAO.INICIAR_NOVO })
    }

    function atualizarCampoTexto(tipo, valor) {
        const acao = { tipo, valor }
        const proximo = reducer(estado, acao)
        if (proximo.avaliacaoSeq !== estado.avaliacaoSeq) {
            cancelarAvaliacaoEmAndamento()
        }
        dispatch(acao)
    }

    function atualizarRespostaComplementar(idPergunta, valor) {
        dispatch({ tipo: ACAO.ATUALIZAR_RESPOSTA, idPergunta, valor })
    }

    async function executarEnvio(condominioId, pedido) {
        const seq = ++envioSeqRef.current
        enviandoRef.current = true

        try {
            const token = await lerToken()
            if (!montadoRef.current || envioSeqRef.current !== seq) return

            if (!token) {
                dispatch({
                    tipo: ACAO.ENVIO_RESULTADO,
                    envioId: pedido.id,
                    resposta: { ok: false, status: 401, dados: null },
                })
                return
            }

            const resposta = await criarOcorrencia(token, {
                condominio_id: condominioId,
                local: pedido.local,
                descricao: pedido.descricao,
                id_solicitacao: pedido.idSolicitacao,
                complementos: pedido.complementos,
            })
            if (!montadoRef.current || envioSeqRef.current !== seq) return

            const numero = typeof resposta.dados?.numero === 'string'
                ? resposta.dados.numero.trim()
                : ''

            if (resposta.ok && numero) {
                // ORB-89: pede a sugestão de categoria sem esperar a resposta. Falha não aparece para o morador:
                // a ocorrência fica "a classificar" e o síndico escolhe. Vale também para o reenvio (ja_existia),
                // porque a primeira resposta pode ter se perdido antes deste pedido.
                sugerirCategoria(token, numero)
            }

            dispatch({
                tipo: ACAO.ENVIO_RESULTADO,
                envioId: pedido.id,
                resposta,
            })

            if (resposta.status === 400 && resposta.dados?.campos) {
                setFocoErro({ errosCampos: resposta.dados.campos })
            }
        } catch {
            if (!montadoRef.current || envioSeqRef.current !== seq) return
            dispatch({
                tipo: ACAO.ENVIO_RESULTADO,
                envioId: pedido.id,
                resposta: { ok: false, status: 0, dados: null },
            })
        } finally {
            if (envioSeqRef.current === seq) {
                enviandoRef.current = false
            }
        }
    }

    async function executarAvaliacao(condominioId, estadoAposSubmeter) {
        const pedido = estadoAposSubmeter.pedidoAvaliacao
        if (!pedido) return

        avaliacaoAbortRef.current?.abort()
        const controller = new AbortController()
        avaliacaoAbortRef.current = controller
        const seq = ++avaliacaoSeqRef.current
        avaliandoRef.current = true

        let resposta
        try {
            const token = await lerToken()
            if (!montadoRef.current || controller.signal.aborted || avaliacaoSeqRef.current !== seq) {
                return
            }

            resposta = token
                ? await sugerirPerguntas(
                    token,
                    {
                        condominio_id: condominioId,
                        local: pedido.local,
                        descricao: pedido.descricao,
                    },
                    { signal: controller.signal },
                )
                : { ok: false, status: 401, dados: null }
        } catch {
            resposta = { ok: false, status: 0, dados: null }
        } finally {
            if (avaliacaoAbortRef.current === controller) {
                avaliacaoAbortRef.current = null
            }
            if (avaliacaoSeqRef.current === seq) {
                avaliandoRef.current = false
            }
        }

        // chamarApi converte AbortError em status 0; aborto/edição/troca descarta a resposta.
        if (!montadoRef.current || controller.signal.aborted || avaliacaoSeqRef.current !== seq) {
            return
        }

        const acaoResultado = {
            tipo: ACAO.AVALIACAO_RESULTADO,
            avaliacaoId: pedido.id,
            idSolicitacao: gerarIdSolicitacao(),
            resposta,
        }
        const proximo = reducer(estadoAposSubmeter, acaoResultado)
        dispatch(acaoResultado)

        if (resposta.status === 400 && proximo.errosCampos) {
            setFocoErro({ errosCampos: proximo.errosCampos })
        }

        if (proximo.pedidoEnvio) {
            await executarEnvio(condominioId, proximo.pedidoEnvio)
        }
    }

    const handleSubmit = async (event) => {
        event.preventDefault()

        if (avaliandoRef.current || enviandoRef.current || !condominioAtivo) {
            return
        }

        const acao = {
            tipo: ACAO.SUBMETER,
            idSolicitacao: gerarIdSolicitacao(),
        }
        const proximo = reducer(estado, acao)
        if (proximo === estado) return

        dispatch(acao)

        if (!proximo.pedidoAvaliacao && !proximo.pedidoEnvio) {
            setFocoErro({ errosCampos: proximo.errosCampos })
            return
        }

        if (proximo.pedidoAvaliacao) {
            await executarAvaliacao(condominioAtivo.id, proximo)
            return
        }

        if (proximo.pedidoEnvio) {
            await executarEnvio(condominioAtivo.id, proximo.pedidoEnvio)
        }
    }

    return (
        <main className="occurrence-page">
            <PageHeader userRole={userRole} />

            <section className="occurrence-content">
                <h2 ref={tituloRef} tabIndex={-1}>
                    {escolhendoCondominio
                        ? TEXTOS_ACESSO_CONDOMINIO.tituloEscolha
                        : t('Registrar ocorrência')}
                </h2>

                <p>
                    {escolhendoCondominio
                        ? TEXTOS_ACESSO_CONDOMINIO.subtituloEscolha.formulario
                        : vista.mostrandoPerguntas
                            ? t('Você pode editar o relato antes de enviar.')
                            : t('Conte o que aconteceu para a administração do condomínio.')}
                </p>

                {condominioAtivo?.papel === 'morador' && (
                    <div className="occurrence-shortcut">
                        <Link
                            className="button button--secondary occurrence-shortcut__link"
                            to={`/ocorrencias/minhas?condominio=${condominioAtivo.id}`}
                        >
                            {t('Minhas ocorrências')}
                        </Link>
                    </div>
                )}

                {carregandoCondominio ? (
                    <Carregando
                        className="occurrence-status"
                        texto={t('Carregando seu condomínio…')}
                    />
                ) : erroCondominio ? (
                    <FeedbackMessage
                        variant="error"
                        title={t('Não foi possível abrir o formulário')}
                    >
                        <p>{erroCondominio}</p>

                        {podeTentarNovamenteCondominio && (
                            <div className="occurrence-feedback-actions">
                                <Button
                                    type="button"
                                    variant="secondary"
                                    onClick={recarregarCondominio}
                                >
                                    {t('Tentar novamente')}
                                </Button>
                            </div>
                        )}
                    </FeedbackMessage>
                ) : condominioIndisponivel ? (
                    <CondominioIndisponivel
                        key={condominioParam ?? 'sem-param'}
                        estado={condominioIndisponivel}
                        escolhendo={escolhendoCondominio}
                        onIniciarEscolha={() => setEscolhaParaParam(condominioParam ?? '')}
                        onSelecionar={selecionarCondominioDisponivel}
                        acaoSemOpcoes={{
                            rotulo: TEXTOS_ACESSO_CONDOMINIO.botaoIrParaEntrada,
                            onClick: voltarParaEntradaSemAcesso,
                        }}
                    />
                ) : estado.numeroConfirmado ? (
                    <FeedbackMessage
                        variant="success"
                        title={t('Ocorrência registrada')}
                        titleRef={confirmacaoTituloRef}
                    >
                        <p>
                            {t('Seu relato para o Condomínio')}{' '}
                            <strong>{condominioAtivo.nome}</strong> {t('foi recebido.')}
                        </p>

                        <p className="occurrence-number">
                            {t('Número do registro:')} <strong>{estado.numeroConfirmado}</strong>
                        </p>

                        <div className="occurrence-feedback-actions">
                            <Button
                                type="button"
                                variant="secondary"
                                onClick={iniciarNovoRegistro}
                            >
                                {t('Registrar outra ocorrência')}
                            </Button>
                        </div>
                    </FeedbackMessage>
                ) : (
                    <form
                        ref={formRef}
                        className="occurrence-form"
                        onSubmit={handleSubmit}
                        aria-busy={vista.ocupado}
                        noValidate
                    >
                        <CondominiumCard name={condominioAtivo.nome} />

                        <Input
                            label={t('Local')}
                            id="local"
                            name="local"
                            placeholder={t('Ex.: hall do bloco A')}
                            value={estado.local}
                            onChange={(event) =>
                                atualizarCampoTexto(ACAO.ATUALIZAR_LOCAL, event.target.value)
                            }
                            maxLength={LIMITE_LOCAL}
                            readOnly={vista.camposTravados}
                            required
                            error={estado.errosCampos.local}
                        />

                        <Textarea
                            label={t('Descrição')}
                            id="descricao"
                            name="descricao"
                            placeholder={t('Descreva o que aconteceu...')}
                            rows={4}
                            value={estado.descricao}
                            onChange={(event) =>
                                atualizarCampoTexto(ACAO.ATUALIZAR_DESCRICAO, event.target.value)
                            }
                            maxLength={LIMITE_DESCRICAO}
                            readOnly={vista.camposTravados}
                            required
                            error={estado.errosCampos.descricao}
                        />

                        {vista.avaliando && (
                            <div
                                className="occurrence-evaluating"
                                role="status"
                                aria-live="polite"
                            >
                                {t('Verificando se alguma informação extra pode ajudar…')}
                            </div>
                        )}

                        {vista.mostrandoPerguntas && (
                            <PerguntasComplementares
                                perguntas={estado.perguntas}
                                respostas={estado.respostas}
                                erros={estado.errosCampos.respostas}
                                erroGeral={estado.errosCampos.complementosGeral}
                                readOnly={vista.camposTravados}
                                titleRef={perguntasTituloRef}
                                onRespostaChange={atualizarRespostaComplementar}
                            />
                        )}

                        {estado.erroGeral && (
                            <FeedbackMessage
                                variant="error"
                                title={t('Não foi possível enviar a ocorrência')}
                            >
                                <p>{estado.erroGeral.mensagem}</p>

                                {estado.erroGeral.sessaoExpirada && (
                                    <div className="occurrence-feedback-actions">
                                        <Button
                                            type="button"
                                            variant="secondary"
                                            onClick={irParaLogin}
                                        >
                                            {t('Ir para o login')}
                                        </Button>
                                    </div>
                                )}
                            </FeedbackMessage>
                        )}

                        <div className="occurrence-actions">
                            <Button type="submit" aria-disabled={vista.botaoPrincipalDesabilitado || undefined}>
                                {vista.textoBotaoPrincipal}
                            </Button>
                        </div>
                    </form>
                )}
            </section>
        </main>
    )
}

export default NovaOcorrencia
