import { t } from '../i18n/idioma.js'
import { useLayoutEffect, useReducer, useRef } from 'react'
import { cardDaPrioridade, podeRevisar } from '../ocorrencias/prioridade'
import { fechada, reducer } from '../prioridade/revisao'
import Button from './Button'
import RevisarPrioridade from './RevisarPrioridade'
import './PrioridadeAtual.css'

function PrioridadeAtual(props) {
    return props.ocorrencia.papel === 'sindico' ? <CardDoSindico {...props} /> : null
}

function CardDoSindico({ ocorrencia, onRevisar }) {
    const [estado, dispatch] = useReducer(reducer, fechada)
    const titulo = useRef(null)
    const card = cardDaPrioridade(ocorrencia.prioridade, ocorrencia.historico)
    const aberta = !['fechada', 'concluida'].includes(estado.fase)

    useLayoutEffect(() => {
        if (estado.fase === 'concluida') titulo.current.focus()
    }, [estado.fase])

    async function salvar() {
        const acao = { tipo: 'salvar' }
        const proximo = reducer(estado, acao)
        if (proximo === estado) return
        dispatch(acao)
        if (proximo.fase !== 'salvando') return
        const { nivel, justificativa, versao } = proximo
        dispatch(await onRevisar({ nivel, justificativa: justificativa.trim(), versao }))
    }

    return (
        <section
            className="detalhe-ocorrencia__card prioridade-atual"
            aria-labelledby="prioridade-titulo"
        >
            <h2 ref={titulo} tabIndex={-1} id="prioridade-titulo">
                {card.titulo}
            </h2>
            <strong>{card.linha}</strong>
            <p>{card.texto}</p>
            {card.entradas.length > 0 && (
                <>
                    <h3>{t('Histórico de prioridade')}</h3>
                    <ol>
                        {card.entradas.map(({ linha, justificativa }, i) => (
                            <li key={i}>
                                <strong>{linha}</strong>
                                <p>{justificativa}</p>
                            </li>
                        ))}
                    </ol>
                </>
            )}
            <div role="status">{estado.fase === 'concluida' && estado.mensagem}</div>
            {podeRevisar(ocorrencia) && (
                <Button
                    variant="secondary"
                    onClick={() => dispatch({ tipo: 'abrir', prioridade: ocorrencia.prioridade })}
                >
                    {t('Revisar prioridade')}
                </Button>
            )}
            {aberta && (
                <RevisarPrioridade
                    ocorrencia={ocorrencia}
                    atual={card.atual}
                    estado={estado}
                    dispatch={dispatch}
                    onSalvar={salvar}
                />
            )}
        </section>
    )
}

export default PrioridadeAtual
