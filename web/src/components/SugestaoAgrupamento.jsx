import Button from './Button'
import { CONFIRMAR, REJEITAR, TEXTOS } from '../agrupamento/estado'
import { dataEHora } from '../ocorrencias/data'
import { STATUS } from '../ocorrencias/status'
import './Agrupamento.css'

// Uma sugestão pendente: o motivo, os protocolos e a decisão. No desktop, "Rejeitar" vem antes, como no
// protótipo; a ordem muda no HTML, para o teclado seguir o que se vê.
function SugestaoAgrupamento({ sugestao, larga, enviando, falha, onDecidir }) {
    const aqui = enviando?.id === sugestao.id ? enviando.decisao : null
    const botao = (decisao, variant, texto, textoDoEnvio) => (
        <Button
            variant={variant}
            onClick={() => onDecidir(sugestao, decisao)}
            aria-disabled={Boolean(enviando) || undefined}
        >
            {aqui === decisao ? textoDoEnvio : texto}
        </Button>
    )
    const confirmar = botao(CONFIRMAR, 'primary', TEXTOS.confirmar, TEXTOS.confirmando)
    const rejeitar = botao(REJEITAR, 'secondary', TEXTOS.rejeitar, TEXTOS.rejeitando)

    return (
        <article className="agrupamento__cartao">
            <p className="agrupamento__selo">{TEXTOS.selo}</p>
            <h2 className="agrupamento__titulo">{sugestao.titulo}</h2>
            <p className="agrupamento__apoio">
                {TEXTOS.daIa}: {sugestao.motivo}
            </p>

            <ul className="agrupamento__relatos">
                {sugestao.relatos.map((relato) => (
                    <li key={relato.numero} className="agrupamento__relato">
                        <span className="agrupamento__numero">{relato.numero}</span>
                        <span className="agrupamento__resumo">{relato.resumo}</span>
                        <span className="agrupamento__apoio">
                            {relato.local} · {dataEHora(relato.criado_em)}
                            {relato.status === 'resolvida' && ` · ${STATUS.resolvida.rotulo}`}
                        </span>
                    </li>
                ))}
            </ul>

            {falha && (
                <p key={falha.vez} className="agrupamento__falha" role="alert">
                    {TEXTOS.falhaAoDecidir}
                </p>
            )}

            <div className="agrupamento__acoes">
                {larga ? <>{rejeitar}{confirmar}</> : <>{confirmar}{rejeitar}</>}
            </div>
        </article>
    )
}

export default SugestaoAgrupamento
