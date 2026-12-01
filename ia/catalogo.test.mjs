// ORB-87: a lista da avaliação precisa ser a mesma da tabela `categorias`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { CATEGORIAS } from './catalogo.mjs';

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
