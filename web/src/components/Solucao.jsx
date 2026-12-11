import { TEXTOS, linhasDoHistorico } from '../encaminhamento/textos'

// A solução e o histórico de uma ocorrência resolvida. `titulo` recebe o foco depois de concluir.
// As resolvidas antes do ORB-133 não têm solução registrada.
function Solucao({ fim, local, titulo }) {
    return (
        <>
            <div className="encaminhamento__solucao">
                <h2 ref={titulo} tabIndex={-1}>
                    {TEXTOS.solucao}
                </h2>
                <p className="encaminhamento__nota">{fim.conclusao?.nota ?? TEXTOS.semSolucao}</p>
            </div>

            <div>
                <h3>{TEXTOS.historico}</h3>
                <ol className="encaminhamento__historico">
                    {linhasDoHistorico(fim.historico, local).map((linha, indice) => (
                        <li key={indice}>
                            <span>{linha.titulo}</span>
                            <span className="encaminhamento__dica">{linha.detalhe}</span>
                            {linha.justificativa && <p className="encaminhamento__nota">{linha.justificativa}</p>}
                        </li>
                    ))}
                </ol>
            </div>
        </>
    )
}

export default Solucao
