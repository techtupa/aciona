import { t } from '../i18n/idioma.js'
import { useEffect, useReducer, useRef } from 'react'
import { Navigate } from 'react-router-dom'
import Button from './Button'
import Carregando from './Carregando'
import CategoriaEditor from './CategoriaEditor'
import Conclusao from './Conclusao'
import Solucao from './Solucao'
import FeedbackMessage from './FeedbackMessage'
import { lerToken } from '../lib/supabase'
import {
    buscarAreas,
    buscarDetalheDaOcorrencia,
    buscarEncaminhamento,
    buscarMeuPerfil,
    buscarPessoasElegiveis,
    buscarResponsaveis,
    classificarOcorrencia,
    concluirOcorrencia,
    encaminharOcorrencia,
} from '../services/api'
import { ACAO, derivar, estadoInicial, reducer } from '../encaminhamento/estado'
import { acaoDaCarga, acaoDaConclusao, acaoDoEnvio } from '../encaminhamento/resultado'
import { TEXTOS, textoDoRegistro } from '../encaminhamento/textos'
import { FALHA_AO_CARREGAR } from '../ocorrencias/detalhe'
import { acaoDasPessoas } from '../responsaveis/resultado'
import './Encaminhamento.css'

const SEM_RESPOSTA = { ok: false, status: 0, dados: null }

// Lê o encaminhamento e o que a sugestão precisa, e devolve a ação para o reducer.
// Numa resolvida, a solução e o histórico vêm do detalhe; se a página já o leu concluída, usa o dela.
async function carregar(numero, condominioId, cargaId, lido) {
    try {
        const token = await lerToken()
        const [encaminhamento, areas, responsaveis, perfil] = await Promise.all([
            buscarEncaminhamento(token, numero),
            buscarAreas(token),
            buscarResponsaveis(token, condominioId),
            buscarMeuPerfil(token),
        ])
        let detalhe = null
        if (encaminhamento.dados?.status === 'resolvida') {
            detalhe = lido.conclusao
                ? { ok: true, status: 200, dados: lido }
                : await buscarDetalheDaOcorrencia(token, numero)
        }
        return acaoDaCarga(cargaId, { encaminhamento, areas, responsaveis, perfil, detalhe })
    } catch {
        return { tipo: ACAO.CARREGAR_FALHA, cargaId, status: 0 }
    }
}

// Lê a página pedida das pessoas do condomínio, com quem atende a área primeiro.
async function carregarPessoas(condominioId, pedido) {
    try {
        const token = await lerToken()
        const resposta = await buscarPessoasElegiveis(token, condominioId, {
            areaPrimeiro: pedido.areaId ?? undefined,
            pagina: pedido.pagina,
            porPagina: 100,
        })
        return acaoDasPessoas(pedido, resposta)
    } catch {
        return acaoDasPessoas(pedido, SEM_RESPOSTA)
    }
}

// Envia o encaminhamento ou a conclusão, conforme o pedido.
async function executar(numero, pedido) {
    const [chamar, traduzir] = pedido.conclusao
        ? [concluirOcorrencia, acaoDaConclusao]
        : [encaminharOcorrencia, acaoDoEnvio]
    try {
        const token = await lerToken()
        return traduzir(pedido, await chamar(token, numero, pedido.corpo))
    } catch {
        return traduzir(pedido, SEM_RESPOSTA)
    }
}

// Categoria e Próxima ação do detalhe. `ocorrencia` é a que a página carregou: o condomínio vem dela.
// A página remonta ao trocar de número. `onStatus` recebe o status mais recente.
function Encaminhamento({ ocorrencia, onStatus, onNaoEncontrada }) {
    const { numero, condominio, condominio_id: condominioId, conclusao } = ocorrencia
    // Só a solução usa este histórico. Revisar um relato aberto não reinicia o encaminhamento.
    const historico = conclusao ? ocorrencia.historico : null
    const [estado, dispatch] = useReducer(reducer, undefined, estadoInicial)
    const vista = derivar(estado, { condominio })
    const resultado = useRef(null)
    const pessoa = useRef(null)
    const semNinguem = useRef(null)
    const tentar = useRef(null)
    const status = estado.dados?.status

    useEffect(() => {
        let active = true
        carregar(numero, condominioId, estado.cargaId, { conclusao, historico }).then((acao) => {
            if (active) dispatch(acao)
        })
        return () => {
            active = false
        }
    }, [numero, condominioId, estado.cargaId, conclusao, historico])

    useEffect(() => {
        if (!estado.pedidoDaLista) return undefined
        let active = true
        carregarPessoas(condominioId, estado.pedidoDaLista).then((acao) => {
            if (active) dispatch(acao)
        })
        return () => {
            active = false
        }
    }, [condominioId, estado.pedidoDaLista])

    useEffect(() => {
        if (status) onStatus(status)
    }, [status, onStatus])

    useEffect(() => {
        if (vista.naoEncontrada) onNaoEncontrada()
    }, [vista.naoEncontrada, onNaoEncontrada])

    // Quando o botão com o foco sai da tela, o foco vai para o conteúdo que entrou no lugar, a não ser
    // que a pessoa já tenha ido para outro ponto. Nas falhas ele fica no botão, e o aviso é anunciado
    // pelo role="alert".
    useEffect(() => {
        if (estado.focarResultado && document.activeElement === document.body) resultado.current?.focus()
    }, [estado.focarResultado])

    // A caixa de uma nova falha é outra: o foco volta ao botão dela.
    useEffect(() => {
        if (estado.falhaId && document.activeElement === document.body) tentar.current?.focus()
    }, [estado.falhaId])

    useEffect(() => {
        if (estado.focarLista && document.activeElement === document.body) {
            const destino = semNinguem.current ?? pessoa.current
            destino?.focus()
        }
    }, [estado.focarLista])

    // O pedido sai daqui, e não de um efeito, para não ir duas vezes no StrictMode.
    function salvar(tipo = ACAO.ENVIAR) {
        const acao = { tipo }
        const proximo = reducer(estado, acao)
        if (proximo === estado) return
        dispatch(acao)
        if (proximo.pedido) executar(numero, proximo.pedido).then(dispatch)
    }

    async function salvarCategoria(slug) {
        const token = await lerToken()
        const resposta = await classificarOcorrencia(token, numero, slug)
        if (resposta.status === 401) {
            dispatch({ tipo: ACAO.CARREGAR_FALHA, cargaId: estado.cargaId, status: 401 })
        }
        const classificacao = resposta.ok && resposta.dados?.classificacao
        if (!classificacao) return { ok: false }
        dispatch({ tipo: ACAO.CATEGORIA_SALVA, classificacao })
        return { ok: true }
    }

    if (vista.semSessao) return <Navigate to="/login" replace />

    function renderCategoria() {
        return (
            <div className="encaminhamento__categoria">
                <p className="encaminhamento__marca">{vista.rotuloDaClassificacao}</p>

                {vista.podeEncaminhar ? (
                    <CategoriaEditor
                        id="encaminhamento-categoria"
                        className="encaminhamento__editor"
                        rotulo={TEXTOS.categoria}
                        textoDoBotao={TEXTOS.confirmarCategoria}
                        rotuloDaOpcao={(categoria) => t(categoria.nome)}
                        categorias={vista.categorias}
                        inicial={vista.categoria?.slug ?? ''}
                        onSalvar={salvarCategoria}
                    />
                ) : (
                    vista.categoria && <p>{t(vista.categoria.nome)}</p>
                )}
            </div>
        )
    }

    // Durante o envio o botão segue focável; quem impede o segundo envio é o reducer.
    function renderSalvar(rotulo) {
        return (
            <Button
                onClick={() => salvar()}
                disabled={vista.salvarDesabilitado}
                aria-disabled={vista.salvarIndisponivel || undefined}
            >
                {vista.salvando ? TEXTOS.salvando : rotulo}
            </Button>
        )
    }

    function renderDelegar() {
        return (
            <>
                <label htmlFor="encaminhamento-pessoa">{TEXTOS.responsavel}</label>
                <select
                    ref={pessoa}
                    id="encaminhamento-pessoa"
                    value={vista.pessoaId}
                    disabled={vista.pessoaDesabilitada}
                    aria-invalid={vista.pessoaInvalida || undefined}
                    aria-describedby={
                        vista.pessoaInvalida ? 'encaminhamento-aviso encaminhamento-dica' : 'encaminhamento-dica'
                    }
                    onChange={(event) =>
                        dispatch({ tipo: ACAO.SELECIONAR_PESSOA, pessoaId: event.target.value })
                    }
                >
                    <option value="">{vista.opcaoVazia}</option>
                    {vista.opcoes.map((opcao) => (
                        <option key={opcao.id} value={opcao.id}>
                            {opcao.texto}
                        </option>
                    ))}
                </select>

                <p id="encaminhamento-dica" className="encaminhamento__dica" aria-live="polite">
                    {vista.dica}
                </p>

                {vista.falhaDaLista && <p role="alert">{TEXTOS.falhaNaLista}</p>}
                {vista.tentarDaLista && (
                    <Button
                        variant="secondary"
                        onClick={() => dispatch({ tipo: ACAO.PEDIR_PESSOAS })}
                        aria-disabled={vista.buscandoDeNovo || undefined}
                    >
                        {vista.buscandoDeNovo ? TEXTOS.carregando : TEXTOS.tentarNovamente}
                    </Button>
                )}
                {vista.temMais && (
                    <Button
                        variant="secondary"
                        onClick={() => dispatch({ tipo: ACAO.PEDIR_PESSOAS })}
                        aria-disabled={vista.maisDesabilitado || undefined}
                    >
                        {vista.buscandoMais ? TEXTOS.carregando : TEXTOS.mostrarMaisPessoas}
                    </Button>
                )}

                {renderSalvar(TEXTOS.salvar)}
            </>
        )
    }

    function renderAssumir() {
        return (
            <>
                <h3>{TEXTOS.voceSeraOResponsavel}</h3>
                <p className="encaminhamento__dica">{vista.quemAssume}</p>
                <p className="encaminhamento__dica">{TEXTOS.avisoAoAssumir}</p>

                {renderSalvar(TEXTOS.assumirOcorrencia)}
            </>
        )
    }

    function renderAcao(acao, rotulo, desabilitada) {
        return (
            <Button
                variant={vista.acao === acao ? 'primary' : 'secondary'}
                aria-pressed={vista.acao === acao}
                disabled={desabilitada || vista.acoesDesabilitadas}
                onClick={() => dispatch({ tipo: ACAO.ESCOLHER_ACAO, acao })}
            >
                {rotulo}
            </Button>
        )
    }

    // Os dois painéis ocupam o mesmo lugar, e só o escolhido aparece: a altura não muda ao alternar,
    // e a rolagem fica onde está.
    function renderProximaAcao() {
        const painel = (acao) =>
            `encaminhamento__painel${vista.acao === acao ? '' : ' encaminhamento__painel--oculto'}`

        return (
            <>
                <h2>{TEXTOS.proximaAcao}</h2>

                <div className="encaminhamento__acoes">
                    {renderAcao('delegar', TEXTOS.delegar, vista.delegarDesabilitado)}
                    {renderAcao('assumir', TEXTOS.assumir, false)}
                </div>

                {vista.delegarDesabilitado && (
                    <p ref={semNinguem} tabIndex={-1} className="encaminhamento__dica">
                        {vista.dica}
                    </p>
                )}

                <div className="encaminhamento__paineis">
                    <div className={painel('delegar')}>{renderDelegar()}</div>
                    <div className={painel('assumir')}>{renderAssumir()}</div>
                </div>
            </>
        )
    }

    function renderConteudo() {
        if (vista.carregando) {
            return <Carregando className="encaminhamento__dica" texto={TEXTOS.carregando} />
        }

        if (vista.falha) {
            // O texto do botão não muda: ele está no alerta, que seria lido inteiro de novo. A `key` recria
            // o alerta a cada nova falha, para ela ser anunciada.
            return (
                <FeedbackMessage key={vista.falhaId} variant="error" title={FALHA_AO_CARREGAR}>
                    <Button
                        ref={tentar}
                        variant="secondary"
                        onClick={() => dispatch({ tipo: ACAO.TENTAR_DE_NOVO })}
                        aria-disabled={vista.tentando || undefined}
                    >
                        {TEXTOS.tentarNovamente}
                    </Button>
                </FeedbackMessage>
            )
        }

        if (vista.naoEncontrada) return null

        return (
            <>
                {vista.aviso && (
                    <div id="encaminhamento-aviso" className="encaminhamento__aviso">
                        <FeedbackMessage variant="error" title={vista.aviso.texto} />
                    </div>
                )}

                {estado.fim && (
                    <Solucao fim={estado.fim} local={ocorrencia.local} titulo={resultado} />
                )}

                {!estado.fim && vista.encaminhamento && (
                    <div className="encaminhamento__resultado">
                        <h2 ref={resultado} tabIndex={-1} aria-describedby="encaminhamento-autoria">
                            {vista.encaminhamento.titulo ?? vista.responsavelAtual}
                        </h2>
                        <p id="encaminhamento-autoria" className="encaminhamento__dica">
                            {vista.encaminhamento.autoria}
                        </p>
                    </div>
                )}

                <dl
                    ref={estado.fim || vista.encaminhamento ? undefined : resultado}
                    tabIndex={-1}
                    className="encaminhamento__dados"
                >
                    <dt>{TEXTOS.responsavelAtual}</dt>
                    <dd>{vista.responsavelAtual}</dd>
                    {!estado.fim && (
                        <>
                            <dt>{TEXTOS.registro}</dt>
                            <dd>{textoDoRegistro(ocorrencia)}</dd>
                        </>
                    )}
                </dl>

                {renderCategoria()}

                {vista.podeEncaminhar && renderProximaAcao()}

                {vista.podeConcluir && (
                    <Conclusao
                        nota={estado.nota}
                        erro={vista.erroDaNota}
                        falha={vista.falhaDaConclusao}
                        concluindo={vista.concluindo}
                        indisponivel={vista.concluirIndisponivel}
                        onEscrever={(nota) => dispatch({ tipo: ACAO.ESCREVER_NOTA, nota })}
                        onConcluir={() => salvar(ACAO.CONCLUIR)}
                    />
                )}
            </>
        )
    }

    return <section className="detalhe-ocorrencia__card encaminhamento">{renderConteudo()}</section>
}

export default Encaminhamento
