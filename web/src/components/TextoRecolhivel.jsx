import { useId, useLayoutEffect, useRef, useState } from 'react'
import { textoRecolhido } from '../ocorrencias/texto-recolhido'
import './TextoRecolhivel.css'

// "normal" no line-height vira cerca de 1.2 × o tamanho da fonte.
const LINHA_NORMAL = 1.2

// O texto inteiro passa de 2 linhas? O scrollHeight é a altura do texto inteiro, com ou sem o corte; a
// folga de 1 px evita o botão num texto de exatamente 2 linhas.
function passaDeDuasLinhas(elemento) {
    const estilo = getComputedStyle(elemento)
    const linha = parseFloat(estilo.lineHeight) || parseFloat(estilo.fontSize) * LINHA_NORMAL
    return elemento.scrollHeight > 2 * linha + 1
}

// ORB-94: texto em até 2 linhas, com "Ver mais"/"Ver menos" quando passa disso. Genérico: recebe o texto
// e a classe do parágrafo (fonte e cor ficam com quem usa). O texto inteiro fica sempre no DOM, para o
// leitor de tela, e sem title. A medida se refaz quando a largura ou o texto mudam. `cortadoInicial` e
// `expandidoInicial` só valem para o primeiro render (no servidor não há medida nem clique).
function TextoRecolhivel({ texto, className, cortadoInicial = false, expandidoInicial = false }) {
    const id = useId()
    const paragrafo = useRef(null)
    const [cortado, setCortado] = useState(cortadoInicial)
    const [expandido, setExpandido] = useState(expandidoInicial)
    const tela = textoRecolhido({ cortado, expandido })

    useLayoutEffect(() => {
        const elemento = paragrafo.current
        const medir = () => setCortado(passaDeDuasLinhas(elemento))
        medir()
        if (typeof ResizeObserver === 'undefined') return undefined
        const observador = new ResizeObserver(medir)
        observador.observe(elemento)
        return () => observador.disconnect()
    }, [texto])

    const classe = tela.recolhido ? `${className} texto-recolhivel--recolhido` : className

    return (
        <>
            <p id={id} ref={paragrafo} className={classe}>{texto}</p>

            {tela.mostrarBotao && (
                <button
                    type="button"
                    className="texto-recolhivel__botao"
                    aria-expanded={expandido}
                    aria-controls={id}
                    onClick={() => setExpandido(!expandido)}
                >
                    {tela.textoBotao}
                </button>
            )}
        </>
    )
}

export default TextoRecolhivel
