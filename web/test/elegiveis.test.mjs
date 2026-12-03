import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import { buscarTodasElegiveis, elegiveisDaArea } from '../src/responsaveis/elegiveis.js'
import * as elegiveis from '../src/responsaveis/elegiveis.js'

const ELETRICA = { id: 1, nome: 'Elétrica' }
const HIDRAULICA = { id: 2, nome: 'Hidráulica' }

function pessoa(n, areas) {
  return { usuario_id: `u-${n}`, nome_completo: `Pessoa ${n}`, papel: 'prestador', areas }
}

// Falsifica a busca de páginas: devolve o que foi combinado para cada número de página.
function paginas(porPagina, total, listas) {
  const pedidas = []
  const buscar = async (pagina) => {
    pedidas.push(pagina)
    const pessoas = listas[pagina - 1] ?? []
    return { ok: true, status: 200, dados: { pagina, por_pagina: porPagina, total, pessoas } }
  }
  return { buscar, pedidas }
}

describe('elegiveisDaArea', () => {
  const todas = [
    pessoa(1, [ELETRICA]),
    pessoa(2, [HIDRAULICA]),
    pessoa(3, [ELETRICA, HIDRAULICA]),
  ]

  test('fica só com quem tem a área, e quem atende várias aparece em cada uma', () => {
    assert.deepEqual(
      elegiveisDaArea(todas, 1).map((p) => p.usuario_id),
      ['u-1', 'u-3'],
    )
    assert.deepEqual(
      elegiveisDaArea(todas, 2).map((p) => p.usuario_id),
      ['u-2', 'u-3'],
    )
  })

  test('mantém a ordem recebida (a API já ordena por nome)', () => {
    assert.deepEqual(
      elegiveisDaArea([todas[2], todas[0]], 1).map((p) => p.usuario_id),
      ['u-3', 'u-1'],
    )
  })

  test('área que ninguém atende dá lista vazia', () => {
    assert.deepEqual(elegiveisDaArea(todas, 99), [])
  })

  test('sem área escolhida ou sem pessoas, lista vazia', () => {
    assert.deepEqual(elegiveisDaArea(todas, null), [])
    assert.deepEqual(elegiveisDaArea([], 1), [])
  })

  test('pessoa sem a lista de áreas não entra', () => {
    assert.deepEqual(elegiveisDaArea([{ usuario_id: 'u-9', nome_completo: 'X' }], 1), [])
  })

  test('o id da área é comparado como número, também quando vem do select como texto', () => {
    assert.equal(elegiveisDaArea(todas, '1').length, 2)
  })
})

describe('buscarTodasElegiveis', () => {
  test('uma página só: pede só a página 1', async () => {
    const { buscar, pedidas } = paginas(100, 2, [[pessoa(1, [ELETRICA]), pessoa(2, [ELETRICA])]])
    const r = await buscarTodasElegiveis(buscar)
    assert.equal(r.ok, true)
    assert.equal(r.pessoas.length, 2)
    assert.deepEqual(pedidas, [1])
  })

  test('segue pelas páginas até juntar o total', async () => {
    const p1 = Array.from({ length: 100 }, (_, i) => pessoa(i, [ELETRICA]))
    const p2 = Array.from({ length: 100 }, (_, i) => pessoa(100 + i, [ELETRICA]))
    const p3 = [pessoa(200, [HIDRAULICA])]
    const { buscar, pedidas } = paginas(100, 201, [p1, p2, p3])
    const r = await buscarTodasElegiveis(buscar)
    assert.equal(r.ok, true)
    assert.equal(r.pessoas.length, 201)
    assert.deepEqual(pedidas, [1, 2, 3])
  })

  test('total múltiplo da página não pede uma página a mais', async () => {
    const p1 = Array.from({ length: 100 }, (_, i) => pessoa(i, [ELETRICA]))
    const { buscar, pedidas } = paginas(100, 100, [p1])
    await buscarTodasElegiveis(buscar)
    assert.deepEqual(pedidas, [1])
  })

  test('sem ninguém elegível: lista vazia, e é sucesso', async () => {
    const { buscar } = paginas(100, 0, [[]])
    assert.deepEqual(await buscarTodasElegiveis(buscar), { ok: true, pessoas: [] })
  })

  test('total null: para na primeira página incompleta', async () => {
    const p1 = Array.from({ length: 100 }, (_, i) => pessoa(i, [ELETRICA]))
    const p2 = [pessoa(100, [ELETRICA])]
    const { buscar, pedidas } = paginas(100, null, [p1, p2])
    const r = await buscarTodasElegiveis(buscar)
    assert.equal(r.pessoas.length, 101)
    assert.deepEqual(pedidas, [1, 2])
  })

  test('não repete quem aparece em duas páginas (cadastro novo empurra a lista)', async () => {
    const repetida = pessoa(1, [ELETRICA])
    const p1 = [repetida, ...Array.from({ length: 99 }, (_, i) => pessoa(10 + i, [ELETRICA]))]
    const p2 = [repetida, pessoa(200, [ELETRICA])]
    const { buscar } = paginas(100, 101, [p1, p2])
    const r = await buscarTodasElegiveis(buscar)
    assert.equal(r.pessoas.length, 101)
    assert.equal(r.pessoas.filter((p) => p.usuario_id === 'u-1').length, 1)
  })

  test('página vazia antes do total encerra a busca, sem laço infinito', async () => {
    const p1 = Array.from({ length: 100 }, (_, i) => pessoa(i, [ELETRICA]))
    const { buscar, pedidas } = paginas(100, 500, [p1, []])
    const r = await buscarTodasElegiveis(buscar)
    assert.equal(r.ok, true)
    assert.equal(r.pessoas.length, 100)
    assert.deepEqual(pedidas, [1, 2])
  })

  test('falha em qualquer página falha tudo, com o status, sem lista parcial', async () => {
    const p1 = Array.from({ length: 100 }, (_, i) => pessoa(i, [ELETRICA]))
    const buscar = async (pagina) =>
      pagina === 1
        ? { ok: true, status: 200, dados: { por_pagina: 100, total: 150, pessoas: p1 } }
        : { ok: false, status: 503, dados: { error: 'falha_consulta' } }
    assert.deepEqual(await buscarTodasElegiveis(buscar), { ok: false, status: 503 })
  })

  test('resposta 200 sem a lista de pessoas conta como falha', async () => {
    const buscar = async () => ({ ok: true, status: 200, dados: { total: 1 } })
    assert.deepEqual(await buscarTodasElegiveis(buscar), { ok: false, status: 200 })
  })

  test('falha de rede (status 0) é repassada', async () => {
    const buscar = async () => ({ ok: false, status: 0, dados: null })
    assert.deepEqual(await buscarTodasElegiveis(buscar), { ok: false, status: 0 })
  })
})

describe('teto de páginas', () => {
  const TETO = elegiveis.TETO_DE_PAGINAS

  // Sempre devolve uma página cheia, com gente diferente a cada página. Passou de 200 chamadas, corta,
  // para um código sem teto falhar o teste em vez de ficar num laço sem fim.
  function paginasSempreCheias(total) {
    const pedidas = []
    const buscar = async (pagina) => {
      pedidas.push(pagina)
      if (pedidas.length > 200) return { ok: false, status: 999, dados: null }
      const pessoas = Array.from({ length: 100 }, (_, i) => pessoa((pagina - 1) * 100 + i, [ELETRICA]))
      return { ok: true, status: 200, dados: { pagina, por_pagina: 100, total, pessoas } }
    }
    return { buscar, pedidas }
  }

  test('total null e páginas sempre cheias: passou do teto, é falha de consulta, sem lista parcial', async () => {
    const { buscar, pedidas } = paginasSempreCheias(null)
    assert.deepEqual(await buscarTodasElegiveis(buscar), { ok: false, status: 0 })
    assert.equal(pedidas.length, TETO)
  })

  test('total maior do que o teto alcança: também é falha, e não pede além do teto', async () => {
    const { buscar, pedidas } = paginasSempreCheias(1_000_000)
    assert.deepEqual(await buscarTodasElegiveis(buscar), { ok: false, status: 0 })
    assert.equal(pedidas.length, TETO)
  })

  test('terminar exatamente na última página permitida ainda é sucesso', async () => {
    const { buscar, pedidas } = paginasSempreCheias(TETO * 100)
    const r = await buscarTodasElegiveis(buscar)
    assert.equal(r.ok, true)
    assert.equal(r.pessoas.length, TETO * 100)
    assert.equal(pedidas.length, TETO)
  })
})
