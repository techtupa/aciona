import test from 'node:test'
import assert from 'node:assert/strict'
import { traduzir, idiomaInicial } from '../src/i18n/idioma.js'
import { ingles } from '../src/i18n/en.js'

test('inglês no produto e na demonstração e preferência explícita nos dois', () => {
  assert.equal(idiomaInicial(null), 'en')
  assert.equal(idiomaInicial('pt-BR'), 'pt-BR')
  assert.equal(idiomaInicial('en'), 'en')
  assert.equal(idiomaInicial('unknown'), 'en')
})

test('tradução de rótulos, parâmetros e conteúdo sem tradução', () => {
  assert.equal(traduzir('en', 'Síndico'), 'Property Manager')
  assert.equal(traduzir('en', 'Abrir ocorrência {}', 'AC-0017'), 'Open report AC-0017')
  assert.equal(traduzir('pt-BR', 'Abrir ocorrência {}', 'AC-0017'), 'Abrir ocorrência AC-0017')
  assert.equal(traduzir('en', 'Campo novo'), 'Campo novo')
  for (const [key, value] of Object.entries(ingles)) {
    assert.ok(value.trim())
    assert.equal(key.split('{}').length, value.split('{}').length, key)
  }
})
