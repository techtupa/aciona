import assert from 'node:assert/strict';
import { CHAVE, ORIGEM, TOKEN } from './api.mjs';

export const SESSAO_INVALIDA = { error: 'sessao_invalida', mensagem: 'Sua sessão expirou. Entre de novo.' };
export const SEM_ACESSO = { error: 'sem_acesso', mensagem: 'Sua conta não tem acesso a este condomínio.' };
export const FALHA_CONSULTA = { error: 'falha_consulta', mensagem: 'Não foi possível carregar agora. Tente de novo.', recuperavel: true };
export const FALHA_GRAVACAO = { error: 'falha_gravacao', mensagem: 'Não foi possível salvar agora. Tente de novo.', recuperavel: true };
export const ERRO_INTERNO = { error: 'erro_interno', recuperavel: true };

export function conferirCors(resposta, origem) {
  assert.equal(resposta.headers.get('access-control-allow-origin'), origem);
  assert.equal(resposta.headers.get('vary'), origem ? 'Origin' : null);
}

// Resposta JSON da API: status, cabeçalhos e o corpo exato, inclusive a ordem dos campos.
export async function conferirJson(resposta, status, corpo, { origem = ORIGEM } = {}) {
  assert.equal(await resposta.text(), JSON.stringify(corpo));
  assert.equal(resposta.status, status);
  assert.equal(resposta.headers.get('content-type'), 'application/json; charset=utf-8');
  assert.equal(resposta.headers.get('cache-control'), 'no-store');
  conferirCors(resposta, origem);
}

// O pedido que a API fez ao Supabase: sempre com a chave pública e o token da própria pessoa.
export function conferirPedido(pedido, caminho, { metodo = 'GET', contagem = false } = {}) {
  assert.equal(pedido.metodo, metodo);
  assert.equal(pedido.caminho, `/rest/v1/${caminho}`);
  assert.equal(pedido.cabecalhos.apikey, CHAVE);
  assert.equal(pedido.cabecalhos.authorization, `Bearer ${TOKEN}`);
  assert.equal(pedido.cabecalhos.prefer, contagem ? 'count=exact' : undefined);
}

// Respostas do Supabase que as consultas tratam do mesmo jeito.
export const SESSAO_RECUSADA = [
  ['status 401', { status: 401, corpo: { message: 'JWT inválido' } }],
  ['código PGRST301', { status: 400, corpo: { code: 'PGRST301' } }],
  ['código PGRST303', { status: 400, corpo: { code: 'PGRST303' } }],
];

export const CONSULTA_COM_FALHA = [
  ['erro 500 do banco', { status: 500, corpo: { code: 'XX000' } }],
  ['permissão negada', { status: 403, corpo: { code: '42501' } }],
  ['sucesso sem lista', { corpo: { inesperado: true } }],
  ['corpo que não é JSON', { texto: '<html>fora do ar</html>' }],
  ['conexão derrubada', { derrubar: true }],
];
