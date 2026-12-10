import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import { destinoDaEntrada } from '../src/login/entrada.js'

const vista = (papel) => ({ id: 1, nome: 'Vista', papel })
const aurora = (papel) => ({ id: 2, nome: 'Aurora', papel })

// Faz o papel da API com os vínculos dados: filtra pelo papel pedido, devolve um por página e anota o que
// foi pedido. `falhas` troca a resposta de um papel.
function api(vinculos, falhas = {}) {
  const pedidos = []
  const consultar = async (papel) => {
    pedidos.push(papel)
    if (falhas[papel]) return falhas[papel]
    const doPapel = vinculos.filter((vinculo) => vinculo.papel === papel)
    return { ok: true, status: 200, dados: { total: doPapel.length, condominios: doPapel.slice(0, 1) } }
  }
  return { consultar, pedidos }
}

async function entrar(vinculos, falhas) {
  const { consultar, pedidos } = api(vinculos, falhas)
  return { destino: await destinoDaEntrada(consultar), pedidos }
}

describe('destino depois do login', () => {
  test('síndico vai à fila do condomínio em que é síndico, e a busca para aí', async () => {
    const { destino, pedidos } = await entrar([vista('morador'), aurora('sindico')])
    assert.deepEqual(destino, { tipo: 'fila', condominioId: 2 })
    assert.deepEqual(pedidos, ['sindico'])
  })

  test('síndico e prestador: fila do condomínio do síndico', async () => {
    const { destino } = await entrar([vista('prestador'), aurora('sindico')])
    assert.deepEqual(destino, { tipo: 'fila', condominioId: 2 })
  })

  test('morador vai ao formulário do condomínio em que é morador', async () => {
    const { destino, pedidos } = await entrar([vista('morador')])
    assert.deepEqual(destino, { tipo: 'formulario', condominioId: 1 })
    assert.deepEqual(pedidos, ['sindico', 'morador'])
  })

  test('prestadora no Vista e moradora no Aurora entra pelo formulário do Aurora', async () => {
    const { destino } = await entrar([vista('prestador'), aurora('morador')])
    assert.deepEqual(destino, { tipo: 'formulario', condominioId: 2 })
  })

  test('só prestador fica no login com o aviso, depois das três consultas', async () => {
    const { destino, pedidos } = await entrar([vista('prestador'), aurora('prestador')])
    assert.deepEqual(destino, { tipo: 'aviso-prestador' })
    assert.deepEqual(pedidos, ['sindico', 'morador', 'prestador'])
  })

  // A conta bloqueada com sessão aberta e a conta sem vínculo recebem da API a mesma resposta: total 0.
  test('sem nada nas três consultas é acesso indisponível', async () => {
    const { destino, pedidos } = await entrar([])
    assert.deepEqual(destino, { tipo: 'sem-acesso' })
    assert.deepEqual(pedidos, ['sindico', 'morador', 'prestador'])
  })

  for (const [posicao, papel] of ['sindico', 'morador', 'prestador'].entries()) {
    test(`falha na consulta de ${papel} é falha temporária, sem seguir adiante`, async () => {
      const falhas = { [papel]: { ok: false, status: 503, dados: null } }
      const { destino, pedidos } = await entrar([], falhas)
      assert.deepEqual(destino, { tipo: 'falha' })
      assert.equal(pedidos.length, posicao + 1)
    })
  }

  test('200 sem a lista de condomínios também é falha', async () => {
    const { destino } = await entrar([], { sindico: { ok: true, status: 200, dados: {} } })
    assert.deepEqual(destino, { tipo: 'falha' })
  })
})
