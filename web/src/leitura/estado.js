// Uma leitura com "Tentar novamente", de qualquer tela. Na nova tentativa a resposta com falha continua,
// para o botão não sair da tela com o foco. Quem usa lê de novo quando `tentativa` muda, e `falhaId` é a
// tentativa que respondeu por último.
export const ACAO_DA_LEITURA = {
  RESPONDEU: 'respondeu',
  TENTAR_DE_NOVO: 'tentar_de_novo',
}

export function leituraInicial() {
  return { resposta: null, tentativa: 0, tentando: false, falhaId: 0 }
}

export function reducerDaLeitura(estado, acao) {
  if (acao.tipo === ACAO_DA_LEITURA.TENTAR_DE_NOVO) {
    if (estado.tentando) return estado
    return { ...estado, tentativa: estado.tentativa + 1, tentando: true }
  }
  return { ...estado, resposta: acao.resposta, tentando: false, falhaId: estado.tentativa }
}
