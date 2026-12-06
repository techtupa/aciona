// ORB-87: a lista da avaliação precisa ser a mesma da tabela `categorias`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { CATEGORIAS, PESOS_PRIORIDADE } from './catalogo.mjs';

const pasta = new URL('../supabase/migrations/', import.meta.url);
const criacao = '20261117181303_criar_categorias.sql';

test('o catálogo da avaliação bate com o INSERT da migração', () => {
  const sql = readFileSync(new URL(criacao, pasta), 'utf8');
  const insert = sql.slice(sql.indexOf('INSERT INTO categorias'));
  const doBanco = [...insert.matchAll(/\(\s*'([^']+)',\s*'([^']+)',\s*\d+\s*\)/g)]
    .map(([, slug, nome]) => ({ slug, nome }));
  assert.equal(doBanco.length, 13);
  assert.deepEqual(CATEGORIAS, doBanco);
});

test('nenhuma migração posterior inclui, apaga ou renomeia categorias', () => {
  const posteriores = readdirSync(pasta).filter((f) => f.endsWith('.sql') && f > criacao);
  for (const arquivo of posteriores) {
    const sql = readFileSync(new URL(arquivo, pasta), 'utf8');
    assert.doesNotMatch(sql, /INSERT\s+INTO\s+(public\.)?categorias\b/i, arquivo);
    assert.doesNotMatch(sql, /DELETE\s+FROM\s+(public\.)?categorias\b/i, arquivo);
    assert.doesNotMatch(sql, /UPDATE\s+(public\.)?categorias\b[^;]*\bSET\s+(nome|slug)\b/i, arquivo);
  }
});

// ORB-119: os pesos da avaliação da prioridade são os da migração (sem UPDATE, o peso é o padrão 0).
test('os pesos de prioridade da avaliação batem com a migração', () => {
  const sql = readFileSync(new URL('20261206163125_peso_prioridade.sql', pasta), 'utf8');
  const doBanco = Object.fromEntries(CATEGORIAS.map(({ slug }) => [slug, 0]));
  for (const [, peso, lista] of sql.matchAll(/UPDATE categorias SET peso_prioridade = (\d) WHERE slug IN \(([^)]+)\)/g)) {
    for (const [, slug] of lista.matchAll(/'([^']+)'/g)) doBanco[slug] = Number(peso);
  }
  assert.deepEqual(PESOS_PRIORIDADE, doBanco);
});
