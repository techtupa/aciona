import { useRef, useState } from 'react'
import CategoriaEditor from './CategoriaEditor'
import { categoriaNaFila, categoriaVigente } from '../ocorrencias/categorias'
import './CategoriaNaFila.css'

// ORB-94: a categoria compacta da fila, na tabela e no cartão. O chip mostra a categoria em texto, e o
// motivo da sugestão da IA vem logo abaixo dele; depois, o responsável e o botão ("Classificar categoria"
// ou "Revisar categoria"), que abre o CategoriaEditor. Ao salvar, o editor fecha e o foco volta para o chip.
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
            <span ref={chip} tabIndex={-1} className={classeDoChip}>{tela.texto}</span>

            {tela.motivo && <p className="categoria-na-fila__motivo">{tela.motivo}</p>}

            {(complemento || tela.revisavel) && (
                <div className="categoria-na-fila__linha">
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
            )}

            {tela.revisavel && aberto && (
                <CategoriaEditor
                    id={id}
                    categorias={categorias}
                    inicial={categoriaVigente(classificacao)?.slug ?? ''}
                    onSalvar={salvar}
                    // Quem avisa que as categorias não vieram é a fila, uma vez, com "Tentar novamente".
                    avisarSemCategorias={false}
                />
            )}
        </div>
    )
}

export default CategoriaNaFila
