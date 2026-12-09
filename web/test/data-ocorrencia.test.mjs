import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import { dataEHora } from '../src/ocorrencias/data.js'

// Um fuso distante: o resultado não pode depender do relógio de quem abre a tela.
process.env.TZ = 'Asia/Tokyo'

// 04/12/2026 às 21:55 em Brasília, no formato que a API devolve.
const REGISTRO = '2026-12-05T00:55:40.349123+00:00'

describe('dataEHora', () => {
  test('no mesmo dia de Brasília mostra Hoje', () => {
    assert.equal(dataEHora(REGISTRO, new Date('2026-12-05T02:59:00Z')), 'Hoje, 21:55')
  })

  test('depois da meia-noite de Brasília mostra Ontem', () => {
    assert.equal(dataEHora(REGISTRO, new Date('2026-12-05T03:00:00Z')), 'Ontem, 21:55')
  })

  test('antes de ontem mostra a data com a hora', () => {
    assert.equal(dataEHora(REGISTRO, new Date('2026-12-06T03:00:00Z')), '04/12/2026, 21:55')
  })

  test('Ontem vale na virada do ano', () => {
    assert.equal(dataEHora('2026-12-31T15:00:00Z', new Date('2027-01-01T15:00:00Z')), 'Ontem, 12:00')
  })

  test('a primeira hora do dia aparece como 00', () => {
    assert.equal(dataEHora('2026-12-05T03:05:00Z', new Date('2026-12-05T12:00:00Z')), 'Hoje, 00:05')
  })
})
