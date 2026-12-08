import { useEffect, useState } from 'react'

// ORB-94: a fila vira tabela a partir de 1024 px (64rem) e fica em cartões abaixo disso. Só uma das
// duas existe na página, para não haver um editor de categoria duplicado e escondido.
const TELA_LARGA = '(min-width: 64rem)'

export function useTelaLarga() {
    const [larga, setLarga] = useState(() => window.matchMedia(TELA_LARGA).matches)

    useEffect(() => {
        const consulta = window.matchMedia(TELA_LARGA)
        const mudar = (evento) => setLarga(evento.matches)
        consulta.addEventListener('change', mudar)
        return () => consulta.removeEventListener('change', mudar)
    }, [])

    return larga
}
