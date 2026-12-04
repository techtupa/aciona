import './ResponsaveisLista.css'

// "Configuração atual": cada área ativa e quem responde por ela. Só nome, sem telefone.
function ResponsaveisLista({ linhas }) {
    return (
        <section className="responsaveis-lista">
            <h2>Configuração atual</h2>

            {linhas.length === 0 ? (
                <p className="responsaveis-lista__vazia">Nenhuma área de atendimento ativa.</p>
            ) : (
                <ul>
                    {linhas.map((linha) => (
                        <li key={linha.areaId}>
                            <strong>{linha.nome}</strong>
                            <span>{linha.responsavel}</span>
                        </li>
                    ))}
                </ul>
            )}

            <p className="responsaveis-lista__nota">
                Alterações valem para novos encaminhamentos deste condomínio.
            </p>
        </section>
    )
}

export default ResponsaveisLista
