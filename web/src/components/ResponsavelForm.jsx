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
    const contato = useRef(null)

    // Quando o botão com o foco sai, o foco vai para a lista; vazia, a caixa fica desabilitada, e ele vai
    // para a linha abaixo dela. Se a pessoa já foi para outro ponto, fica onde está.
    useEffect(() => {
        if (!vista.focarLista || document.activeElement !== document.body) return
        const destino = pessoa.current.disabled ? contato.current : pessoa.current
        destino.focus()
    }, [vista.focarLista])

    function enviar(event) {
        event.preventDefault()
        onSalvar()
    }

    return (
        <form className="responsavel-form" onSubmit={enviar}>
            <h2>Responsável por área</h2>

            <label htmlFor="responsavel-area">Área de atendimento</label>
            <select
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

            <label htmlFor="responsavel-pessoa">Responsável</label>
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

            <p
                ref={contato}
                tabIndex={-1}
                id="responsavel-contato"
                className="responsavel-form__contato"
                aria-live="polite"
            >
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
                    {vista.buscandoDeNovo ? TEXTOS.carregando : TEXTOS.tentarDeNovo}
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
                <Button type="submit" disabled={vista.salvarDesabilitado}>
                    Salvar responsável
                </Button>
                <Button variant="secondary" onClick={onRemover} disabled={vista.removerDesabilitado}>
                    Remover associação
                </Button>
            </div>
        </form>
    )
}

export default ResponsavelForm
