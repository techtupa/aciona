// GET /meu-perfil: o nome de quem está logado, com o Supabase falso.
import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, test } from 'node:test';
import { iniciarCenario } from './apoio/api.mjs';
import {
  CONSULTA_COM_FALHA, FALHA_CONSULTA, SESSAO_INVALIDA, SESSAO_RECUSADA, conferirJson, conferirPedido,
} from './apoio/conferir.mjs';

// Sem filtro por pessoa: a RLS só devolve o próprio perfil.
const CONSULTA = 'perfis?select=nome_completo';

describe('GET /meu-perfil', () => {
  let cenario;
  before(async () => { cenario = await iniciarCenario(); });
  beforeEach(() => cenario.supabase.limpar());
  after(() => cenario.encerrar());

  test('devolve o nome do perfil, consultando com o token da pessoa', async () => {
    cenario.supabase.responder({ corpo: [{ nome_completo: 'Sérgio Síndico Vista' }] });
    await conferirJson(await cenario.api.pedir('/meu-perfil'), 200, { nome_completo: 'Sérgio Síndico Vista' });
    assert.equal(cenario.supabase.pedidos.length, 1);
    conferirPedido(cenario.supabase.pedidos[0], CONSULTA);
  });

  test('sem perfil, nome_completo é null', async () => {
    cenario.supabase.responder({ corpo: [] });
    await conferirJson(await cenario.api.pedir('/meu-perfil'), 200, { nome_completo: null });
  });

  test('sem token responde 401 sem consultar o banco', async () => {
    const resposta = await cenario.api.pedir('/meu-perfil', { token: null });
    await conferirJson(resposta, 401, { error: 'nao_autenticado', mensagem: 'Entre na sua conta.' });
    assert.equal(cenario.supabase.pedidos.length, 0);
  });

  for (const [nome, retorno] of SESSAO_RECUSADA) {
    test(`sessão expirada (${nome}) responde 401`, async () => {
      cenario.supabase.responder(retorno);
      await conferirJson(await cenario.api.pedir('/meu-perfil'), 401, SESSAO_INVALIDA);
    });
  }

  for (const [nome, retorno] of CONSULTA_COM_FALHA) {
    test(`${nome} responde 503`, async () => {
      cenario.supabase.responder(retorno);
      await conferirJson(await cenario.api.pedir('/meu-perfil'), 503, FALHA_CONSULTA);
    });
  }
});
