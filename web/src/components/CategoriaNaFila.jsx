import { useRef, useState } from 'react'
import CategoriaEditor from './CategoriaEditor'
import { categoriaNaFila, categoriaVigente } from '../ocorrencias/categorias'
import './CategoriaNaFila.css'

// ORB-94: a categoria compacta da fila, na tabela e no cartão. O chip mostra a categoria em texto, e o
// motivo da sugestão da IA vem abaixo dele;
// o botão ("Classificar categoria" ou "Revisar categoria") abre o CategoriaEditor. Ao salvar, o editor fecha e o foco volta para o chip.
function CategoriaNaFila({ id, classificacao, categorias, onSalvar, complemento }) {
    const [aberto, setAberto] = useState(false)
    const chip = useRef(null)
    const tela = categoriaNaFila(classificacao)

    async function salvar(slug) {
        const resultado = await onSalvar(slug)
        if (resultado?.ok) {
            setAberto(false)
            chip.current?.focus()
        }
        return resultado
    }

    const classeDoChip = tela.aClassificar
        ? 'categoria-na-fila__chip categoria-na-fila__chip--a-classificar'
        : 'categoria-na-fila__chip'

    return (
        <div className="categoria-na-fila">
            <div className="categoria-na-fila__linha">
                <span ref={chip} tabIndex={-1} className={classeDoChip}>{tela.texto}</span>

                {complemento && <span className="categoria-na-fila__complemento">{complemento}</span>}

                {tela.revisavel && (
                    <button
                        type="button"
                        className="categoria-na-fila__revisar"
                        aria-expanded={aberto}
                        aria-controls={aberto ? id : undefined}
                        onClick={() => setAberto(!aberto)}
                    >
                        {tela.acao}
                    </button>
                )}
            </div>

            {tela.motivo && <p className="categoria-na-fila__motivo">{tela.motivo}</p>}

            {tela.revisavel && aberto && (
                <CategoriaEditor
                    id={id}
                    categorias={categorias}
                    inicial={categoriaVigente(classificacao)?.slug ?? ''}
                    onSalvar={salvar}
                />
            )}
        </div>
    )
}

export default CategoriaNaFila
