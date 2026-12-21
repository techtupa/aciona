import { estadoInicial, simular } from './simulador.js'
import { lerDados, gravarDados, papelAtual } from './sessao.js'

export async function chamarApi(caminho, papel, opcoes) {
  if (!papel || papel !== papelAtual()) return { ok: false, status: 401, dados: null }
  try {
    const estado = lerDados() ?? estadoInicial()
    const resultado = simular(estado, caminho, papel, opcoes)
    if (resultado.ok) gravarDados(estado)
    return resultado
  } catch {
    return { ok: false, status: 0, dados: null }
  }
}
