// ORB-102: o tipo da falha de uma chamada à IA decide se a sugestão volta ao lote da fila.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { tipoDeFalha } from '../src/ocorrencias/falha-ia.mjs';

const valida = { ok: true };
const invalida = { ok: false, motivo_invalido: 'fora_da_lista' };
const erroHttp = (http) => ({ status: 'erro_http', erro: { http, mensagem: `HTTP ${http}` } });

test('resposta válida não é falha, inclusive a_classificar e revisão humana', () => {
  assert.equal(tipoDeFalha({ status: 'ok' }, valida), null);
});

test('prazo esgotado é temporária', () => {
  assert.equal(tipoDeFalha({ status: 'timeout' }, null), 'temporaria');
});

test('erro de rede (sem status HTTP) é temporária', () => {
  assert.equal(tipoDeFalha({ status: 'erro_http', erro: { http: null, mensagem: 'falha de rede: ECONNREFUSED' } }, null), 'temporaria');
});

test('HTTP 429 e 5xx são temporárias', () => {
  for (const http of [429, 500, 502, 503, 504]) assert.equal(tipoDeFalha(erroHttp(http), null), 'temporaria', String(http));
});

test('outro 4xx é permanente', () => {
  for (const http of [400, 401, 403, 404, 422]) assert.equal(tipoDeFalha(erroHttp(http), null), 'permanente', String(http));
});

test('resposta sem conteúdo ou que não é JSON é permanente', () => {
  assert.equal(tipoDeFalha({ status: 'resposta_invalida', erro: { http: 200, mensagem: 'corpo não é JSON' } }, null), 'permanente');
});

test('resposta fora do schema é permanente', () => {
  assert.equal(tipoDeFalha({ status: 'ok' }, invalida), 'permanente');
});

test('IA desligada não é tentativa, então não tem falha', () => {
  assert.equal(tipoDeFalha({ status: 'desligada' }, null), null);
});
