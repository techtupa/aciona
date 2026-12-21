import { t } from '../i18n/idioma.js'
import { useState } from 'react'
import './CategoriaEditor.css'

const ERRO = t('Não foi possível salvar a categoria. Tente novamente.')

// Escolha e gravação da categoria de uma ocorrência. `onSalvar(slug)` devolve { ok }.
// Os textos padrão são os da fila.
function CategoriaEditor({
    id,
    categorias,
    inicial,
    onSalvar,
    rotulo = t('Escolha a categoria'),
    textoDoBotao = t('Salvar categoria'),
    rotuloDaOpcao = (categoria) => `${categoria.areaNome} — ${categoria.nome}`,
    className = '',
    avisarSemCategorias = true,
}) {
    const [selecionada, setSelecionada] = useState(inicial)
    const [salvando, setSalvando] = useState(false)
    const [erro, setErro] = useState('')

    async function salvar() {
        if (!selecionada || salvando) return

        setSalvando(true)
        setErro('')

        try {
            const resultado = await onSalvar(selecionada)
            if (!resultado?.ok) setErro(ERRO)
        } catch {
            setErro(ERRO)
        } finally {
            setSalvando(false)
        }
    }

    return (
        <div className={`categoria-editor ${className}`}>
            <label htmlFor={id}>{rotulo}</label>

            <select
                id={id}
                value={selecionada}
                onChange={(event) => {
                    setSelecionada(event.target.value)
                    setErro('')
                }}
                disabled={salvando || categorias.length === 0}
            >
                <option value="">{t('Selecione uma categoria')}</option>

                {categorias.map((categoria) => (
                    <option key={categoria.slug} value={categoria.slug}>
                        {rotuloDaOpcao(categoria)}
                    </option>
                ))}
            </select>

            <button
                type="button"
                onClick={salvar}
                aria-disabled={salvando || !selecionada || undefined}
            >
                {salvando ? t('Salvando…') : textoDoBotao}
            </button>

            {erro && <p role="alert">{erro}</p>}

            {avisarSemCategorias && categorias.length === 0 && (
                <p role="status">{t('Não foi possível carregar as categorias.')}</p>
            )}
        </div>
    )
}

export default CategoriaEditor
