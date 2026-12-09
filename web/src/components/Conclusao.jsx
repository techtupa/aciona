import Button from './Button'
import Textarea from './Textarea'
import { TEXTOS } from '../encaminhamento/textos'

// "O que foi feito?" e a conclusão numa ação só. Durante o envio o botão segue focável.
function Conclusao({ nota, erro, falha, concluindo, indisponivel, onEscrever, onConcluir }) {
    function enviar(event) {
        event.preventDefault()
        onConcluir()
    }

    return (
        <form className="encaminhamento__conclusao" onSubmit={enviar} noValidate>
            <h2>{TEXTOS.solucao}</h2>
            <Textarea
                id="encaminhamento-nota"
                label={TEXTOS.nota}
                value={nota}
                onChange={(event) => onEscrever(event.target.value)}
                readOnly={concluindo}
                required
                maxLength={1000}
                error={erro}
            />
            {falha && (
                <p className="encaminhamento__falha" role="alert">
                    {falha}
                </p>
            )}
            <Button type="submit" aria-disabled={indisponivel || undefined}>
                {concluindo ? TEXTOS.concluindo : TEXTOS.concluir}
            </Button>
        </form>
    )
}

export default Conclusao
