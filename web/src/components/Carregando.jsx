import { useId } from 'react'
import './Carregando.css'

// O carregando de um bloco. Não é região viva: o progresso, rotulado pelo texto, diz o que está acontecendo.
// `className` é a caixa que o bloco já tem na tela.
function Carregando({ texto, className }) {
    const id = useId()

    return (
        <div className={className}>
            <div className="carregando">
                <span id={id}>{texto}</span>
                <progress aria-labelledby={id} />
            </div>
        </div>
    )
}

export default Carregando
