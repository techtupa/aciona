import { t } from '../i18n/idioma.js'
import { useEffect, useRef } from 'react'
import Button from './Button'
import { TEXTOS } from '../responsaveis/textos'
import './ResponsavelForm.css'

// Formulário "Responsável por área". Não decide nada: recebe o que mostrar de `derivar` e avisa o que a pessoa fez.
function ResponsavelForm({ vista, onArea, onPessoa, onPedirPessoas, onSalvar, onRemover }) {
    const { aviso } = vista
    const mensagem = aviso && aviso.tipo !== 'erro' ? aviso.texto : ''
    const erro = aviso?.tipo === 'erro' ? aviso.texto : ''
    const pessoa = useRef(null)
    const area = useRef(null)

    // Quando o botão com o foco sai, o foco vai para o destino que o estado indica. Se a pessoa já foi
    // para outro ponto, fica onde está.
    useEffect(() => {
        if (!vista.focarLista || document.activeElement !== document.body) return
        const destino = vista.focarLista.destino === 'area' ? area : pessoa
        destino.current.focus()
    }, [vista.focarLista])

    function enviar(event) {
        event.preventDefault()
        onSalvar()
    }

    return (
        <form className="responsavel-form" onSubmit={enviar}>
            <h2>{t('Responsável por área')}</h2>

            <label htmlFor="responsavel-area">{t('Área de atendimento')}</label>
            <select
                ref={area}
                id="responsavel-area"
                value={vista.areaId ?? ''}
                disabled={vista.areaDesabilitada}
                onChange={(event) => onArea(event.target.value)}
            >
                {vista.linhas.map((linha) => (
                    <option key={linha.areaId} value={linha.areaId}>
                        {linha.nome}
                    </option>
                ))}
            </select>

            <label htmlFor="responsavel-pessoa">{t('Responsável')}</label>
            <select
                ref={pessoa}
                id="responsavel-pessoa"
                value={vista.pessoaId}
                disabled={vista.pessoaDesabilitada}
                aria-describedby="responsavel-contato"
                onChange={(event) => onPessoa(event.target.value)}
            >
                <option value="">{vista.opcaoVazia}</option>
                {vista.opcoes.map((opcao) => (
                    <option key={opcao.id} value={opcao.id}>
                        {opcao.nome}
                    </option>
                ))}
            </select>

            <p id="responsavel-contato" className="responsavel-form__contato" aria-live="polite">
                {vista.contato}
            </p>

            {vista.falhaDaLista && (
                <p className="responsavel-form__erro" role="alert">
                    {TEXTOS.falhaConsulta}
                </p>
            )}
            {vista.tentarDaLista && (
                <Button
                    variant="secondary"
                    onClick={onPedirPessoas}
                    aria-disabled={vista.buscandoDeNovo || undefined}
                >
                    {vista.buscandoDeNovo ? TEXTOS.carregando : TEXTOS.tentarNovamente}
                </Button>
            )}
            {vista.temMais && (
                <Button
                    variant="secondary"
                    onClick={onPedirPessoas}
                    aria-disabled={vista.maisDesabilitado || undefined}
                >
                    {vista.buscandoMais ? TEXTOS.carregando : TEXTOS.mostrarMaisPessoas}
                </Button>
            )}

            <div className="responsavel-form__aviso" role="status" aria-live="polite">
                {mensagem}
            </div>
            {erro && (
                <p className="responsavel-form__erro" role="alert">
                    {erro}
                </p>
            )}

            <div className="responsavel-form__acoes">
                {/* Os dois seguem focáveis quando indisponíveis; quem impede o envio é o reducer. */}
                <Button type="submit" aria-disabled={vista.salvarDesabilitado || undefined}>
                    {t('Salvar responsável')}
                </Button>
                <Button
                    variant="secondary"
                    onClick={onRemover}
                    aria-disabled={vista.removerDesabilitado || undefined}
                >
                    {t('Remover associação')}
                </Button>
            </div>
        </form>
    )
}

export default ResponsavelForm
