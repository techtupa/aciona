import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { lerToken } from '../src/http/token.mjs';

// O cabeçalho vai direto num objeto: pela rede, os espaços do fim são removidos antes de chegar à função.
describe('leitura do token', () => {
  for (const [nome, authorization, token] of [
    ['sem cabeçalho', undefined, ''],
    ['com Bearer', 'Bearer abc', 'abc'],
    ['com espaços sobrando', 'Bearer   abc   ', 'abc'],
    ['só com espaços depois do Bearer', 'Bearer   ', ''],
    ['com outro esquema', 'Basic abc', ''],
    ['com "bearer" em minúsculas, hoje recusado', 'bearer abc', ''],
    ['sem espaço depois do Bearer, hoje recusado', 'Bearerabc', ''],
  ]) {
    test(`${nome}: devolve "${token}"`, () => {
      assert.equal(lerToken({ headers: { authorization } }), token);
    });
  }
});
