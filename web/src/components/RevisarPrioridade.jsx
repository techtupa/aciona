import { t } from '../i18n/idioma.js'
import { useLayoutEffect, useRef } from 'react'
import { niveis } from '../prioridade/revisao'
import Button from './Button'
import FeedbackMessage from './FeedbackMessage'
import Textarea from './Textarea'
import './RevisarPrioridade.css'

function RevisarPrioridade({ ocorrencia, atual, estado, dispatch, onSalvar }) {
    const janela = useRef(null)
    const aviso = useRef(null)
    const salvando = estado.fase === 'salvando'
    const { campos } = estado
    const erro = Object.values(campos ?? {}).join(' ') || estado.mensagem

    useLayoutEffect(() => {
        const dialog = janela.current
        dialog.showModal()
        return () => dialog.close()
    }, [])

    useLayoutEffect(() => {
        if (!erro) return
        const destino = janela.current.querySelector('[aria-invalid="true"]') ?? aviso.current
        destino?.focus()
    }, [estado, erro])

    const cancelar = () => dispatch({ tipo: 'cancelar' })
    const editar = (campo, valor) => dispatch({ tipo: 'editar', campo, valor })
    return (
        <dialog
            className="revisar-prioridade"
            ref={janela}
            aria-labelledby="revisar-titulo"
            onCancel={(event) => {
                event.preventDefault()
                cancelar()
            }}
        >
            <form
                noValidate
                onSubmit={(event) => {
                    event.preventDefault()
                    onSalvar()
                }}
            >
                <header>
                    <h2 id="revisar-titulo">{t('Revisar prioridade')}</h2>
                    <p>
                        {ocorrencia.numero} · {ocorrencia.resumo}
                    </p>
                </header>
                <p>{t('Prioridade atual ·')} {atual}</p>
                {erro && (
                    <FeedbackMessage id="revisar-aviso" variant="error" title={erro} titleRef={aviso} />
                )}
                <fieldset disabled={salvando}>
                    <legend>{t('Nova prioridade')}</legend>
                    <div className="revisar-prioridade__niveis">
                        {Object.entries(niveis).map(([nivel, nome]) => (
                            <label key={nivel}>
                                <input
                                    type="radio"
                                    name="nivel"
                                    value={nivel}
                                    required
                                    checked={estado.nivel === nivel}
                                    aria-invalid={campos?.nivel ? true : undefined}
                                    aria-describedby={campos?.nivel && 'revisar-aviso'}
                                    onChange={() => editar('nivel', nivel)}
                                />{' '}
                                {nome}
                            </label>
                        ))}
                    </div>
                </fieldset>
                <Textarea
                    id="revisar-justificativa"
                    label={t('Justificativa (obrigatória)')}
                    required
                    maxLength={1000}
                    readOnly={salvando}
                    value={estado.justificativa}
                    onChange={(event) => editar('justificativa', event.target.value)}
                    aria-invalid={Boolean(campos?.justificativa)}
                    aria-describedby={campos?.justificativa && 'revisar-aviso'}
                />
                <footer>
                    <Button variant="secondary" aria-disabled={salvando || undefined} onClick={cancelar}>
                        {t('Cancelar')}
                    </Button>
                    <Button type="submit" aria-disabled={salvando || undefined}>
                        {t('Salvar prioridade')}
                    </Button>
                </footer>
            </form>
        </dialog>
    )
}

export default RevisarPrioridade
