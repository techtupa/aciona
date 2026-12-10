import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronDown, ChevronRight } from 'lucide-react'
import {
    TEXTOS,
    estaAberto,
    lembrarAberto,
    localDoIncidente,
    textoDaContagem,
} from '../agrupamento/estado'
import { dataEHora } from '../ocorrencias/data'
import { STATUS } from '../ocorrencias/status'
import './Agrupamento.css'

// Um incidente confirmado. No desktop a lista fica à mostra; no mobile ele começa recolhido. O botão
// fica dentro do título e se estende sobre o cabeçalho, para o cartão inteiro abrir e recolher.
function Incidente({ incidente, condominio, larga }) {
    const [aberto, setAberto] = useState(() => estaAberto(incidente.id))
    const idDaLista = `incidente-${incidente.id}`

    function alternar() {
        lembrarAberto(incidente.id, !aberto)
        setAberto(!aberto)
    }

    const lista = (
        <>
            <h3 className="agrupamento__subtitulo">{TEXTOS.relatosVinculados}</h3>
            <ul className="agrupamento__relatos">
                {incidente.relatos.map((relato) => (
                    <li key={relato.numero}>
                        <Link className="agrupamento__relato agrupamento__link" to={`/ocorrencias/${relato.numero}`}>
                            <span className="agrupamento__numero">{relato.numero}</span>
                            <span className="agrupamento__resumo">{relato.resumo}</span>
                            <span className="agrupamento__apoio">
                                {relato.local} · {dataEHora(relato.criado_em)}
                                {relato.status === 'resolvida' && ` · ${STATUS.resolvida.rotulo}`}
                            </span>
                            <ChevronRight className="agrupamento__seta" size={16} aria-hidden="true" />
                        </Link>
                    </li>
                ))}
            </ul>
        </>
    )

    return (
        <article className="agrupamento__cartao">
            <div className="agrupamento__cabecalho">
                <p className="agrupamento__contagem">{textoDaContagem(incidente.relatos.length)}</p>
                <h2 className="agrupamento__titulo">
                    {larga ? (
                        incidente.titulo
                    ) : (
                        <button
                            type="button"
                            className="agrupamento__alternar"
                            aria-expanded={aberto}
                            aria-controls={aberto ? idDaLista : undefined}
                            onClick={alternar}
                        >
                            {incidente.titulo}
                            <ChevronDown className="agrupamento__indicador" size={24} aria-hidden="true" />
                        </button>
                    )}
                </h2>
                <p className="agrupamento__apoio">{localDoIncidente(incidente.relatos, condominio)}</p>
            </div>

            {(larga || aberto) && <div id={idDaLista}>{lista}</div>}
        </article>
    )
}

export default Incidente
