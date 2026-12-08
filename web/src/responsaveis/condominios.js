// A leitura dos condomínios da tela de responsáveis. Na nova tentativa a resposta com falha continua,
// para o botão não sair da tela com o foco.
export const ACAO = {
  RESPONDEU: 'respondeu',
  TENTAR_DE_NOVO: 'tentar_de_novo',
}

export function estadoInicial() {
  // `falhaId`: a tentativa que respondeu por último.
  return { resposta: null, tentativa: 0, tentando: false, falhaId: 0 }
}

export function reducer(estado, acao) {
  if (acao.tipo === ACAO.TENTAR_DE_NOVO) {
    if (estado.tentando) return estado
    return { ...estado, tentativa: estado.tentativa + 1, tentando: true }
  }
  return { ...estado, resposta: acao.resposta, tentando: false, falhaId: estado.tentativa }
}
