import { useEffect, useReducer, useRef } from 'react'
import { Navigate } from 'react-router-dom'
import Button from './Button'
import Incidente from './Incidente'
import SugestaoAgrupamento from './SugestaoAgrupamento'
import { ACAO, TEXTOS, estadoInicial, reducer } from '../agrupamento/estado'
import { useTelaLarga } from '../hooks/useTelaLarga'
import { lerToken } from '../lib/supabase'
import {
    analisarAgrupamento,
    buscarIncidentes,
    buscarSugestoesDeAgrupamento,
    decidirAgrupamento,
} from '../services/api'
import './Agrupamento.css'

const SEM_RESPOSTA = { ok: false, status: 0, dados: null }

async function pedir(chamada) {
    try {
        return await chamada(await lerToken())
    } catch {
        return SEM_RESPOSTA
    }
}

// Sugestões e incidentes de um condomínio, acima da fila. Quem usa passa o id como key.
// `onFilaMudou` avisa que relatos podem ter saído da fila; `onTemGrupos`, que há algo acima dela.
function Agrupamento({ condominio, filaCarregada, onFilaMudou, onTemGrupos }) {
    const [estado, dispatch] = useReducer(reducer, undefined, estadoInicial)
    const { versao, versaoDaFila, sugestoes, incidentes, enviando, aviso, falhaDaDecisao } = estado
    const larga = useTelaLarga()
    const analisou = useRef(false)
    const avisoNaTela = useRef(null)
    const temGrupos = Boolean(sugestoes?.length || incidentes.length)

    useEffect(() => {
        let active = true
        Promise.all([
            pedir((token) => buscarSugestoesDeAgrupamento(token, condominio.id)),
            pedir((token) => buscarIncidentes(token, condominio.id)),
        ]).then(([lidas, ativos]) => {
            if (active) dispatch({ tipo: ACAO.CARREGOU, versao, sugestoes: lidas, incidentes: ativos })
        })
        return () => {
            active = false
        }
    }, [condominio.id, versao])

    // Uma vez por abertura, depois da fila e das pendentes, para não atrasar nenhuma das duas.
    const podeAnalisar = filaCarregada && sugestoes !== null
    useEffect(() => {
        if (!podeAnalisar || analisou.current) return
        analisou.current = true
        pedir((token) => analisarAgrupamento(token, condominio.id)).then((resposta) =>
            dispatch({ tipo: ACAO.ANALISOU, versao, resposta }),
        )
    }, [podeAnalisar, condominio.id, versao])

    useEffect(() => {
        if (versaoDaFila) onFilaMudou(versaoDaFila)
    }, [versaoDaFila, onFilaMudou])

    useEffect(() => {
        onTemGrupos(temGrupos)
    }, [temGrupos, onTemGrupos])

    // Os botões saem com a sugestão decidida ou com a falha resolvida: o foco vai para o aviso.
    useEffect(() => {
        if (aviso) avisoNaTela.current.focus()
    }, [aviso])

    // O pedido sai daqui, e não de um efeito, para não ir duas vezes no StrictMode.
    async function decidir(sugestao, decisao) {
        if (enviando) return
        dispatch({ tipo: ACAO.DECIDIR, sugestao, decisao })
        const resposta = await pedir((token) =>
            decidirAgrupamento(token, condominio.id, sugestao.id, decisao, sugestao.base),
        )
        dispatch({ tipo: ACAO.DECIDIU, resposta })
    }

    if (estado.semSessao) return <Navigate to="/login" replace />

    return (
        <>
            {/* A região viva fica sempre na página, para o aviso ser anunciado quando chegar. */}
            <p
                ref={avisoNaTela}
                tabIndex={-1}
                role="status"
                className={aviso?.erro ? 'agrupamento__aviso agrupamento__aviso--erro' : 'agrupamento__aviso'}
            >
                {aviso?.texto}
            </p>

            {estado.falhaNaCarga && (
                <>
                    <p className="agrupamento__aviso agrupamento__aviso--erro" role="alert">
                        {TEXTOS.falhaNaCarga}
                    </p>
                    <Button variant="secondary" onClick={() => dispatch({ tipo: ACAO.TENTAR_DE_NOVO })}>
                        {TEXTOS.tentarNovamente}
                    </Button>
                </>
            )}

            {sugestoes?.map((sugestao) => (
                <SugestaoAgrupamento
                    key={sugestao.id}
                    sugestao={sugestao}
                    larga={larga}
                    enviando={enviando}
                    falha={falhaDaDecisao?.id === sugestao.id ? falhaDaDecisao : null}
                    onDecidir={decidir}
                />
            ))}

            {incidentes.map((incidente) => (
                <Incidente key={incidente.id} incidente={incidente} condominio={condominio.name} larga={larga} />
            ))}

            {temGrupos && <h2 className="agrupamento__outros">{TEXTOS.outrosRelatos}</h2>}
        </>
    )
}

export default Agrupamento
