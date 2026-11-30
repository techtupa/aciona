import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, test } from 'node:test';
import { iniciarCenario } from './apoio/api.mjs';
import {
  CONSULTA_COM_FALHA, FALHA_CONSULTA, SESSAO_INVALIDA, SESSAO_RECUSADA, conferirJson, conferirPedido,
} from './apoio/conferir.mjs';

const CONSULTA = 'areas_atendimento?select=id,slug,nome,categorias(slug,nome)&ativo=eq.true&order=nome&categorias.order=ordem';

describe('GET /areas', () => {
  let cenario;
  before(async () => { cenario = await iniciarCenario(); });
  beforeEach(() => cenario.supabase.limpar());
  after(() => cenario.encerrar());

  const areas = [
    { id: 1, slug: 'eletrica', nome: 'Elétrica', categorias: [{ slug: 'eletrica', nome: 'Elétrica e iluminação' }] },
    { id: 8, slug: 'residuos', nome: 'Resíduos', categorias: [] },
  ];

  test('devolve o total e as áreas como vieram do banco', async () => {
    cenario.supabase.responder({ corpo: areas });
    const resposta = await cenario.api.pedir('/areas');
    await conferirJson(resposta, 200, { total: 2, areas });
    assert.equal(cenario.supabase.pedidos.length, 1);
    conferirPedido(cenario.supabase.pedidos[0], CONSULTA);
  });

  test('catálogo vazio devolve total zero', async () => {
    cenario.supabase.responder({ corpo: [] });
    await conferirJson(await cenario.api.pedir('/areas'), 200, { total: 0, areas: [] });
  });

  test('não tem paginação: parâmetros são ignorados', async () => {
    cenario.supabase.responder({ corpo: [] });
    const resposta = await cenario.api.pedir('/areas?pagina=abc&por_pagina=999');
    assert.equal(resposta.status, 200);
    conferirPedido(cenario.supabase.pedidos[0], CONSULTA);
  });

  for (const [nome, retorno] of SESSAO_RECUSADA) {
    test(`sessão expirada (${nome}) responde 401`, async () => {
      cenario.supabase.responder(retorno);
      await conferirJson(await cenario.api.pedir('/areas'), 401, SESSAO_INVALIDA);
    });
  }

  for (const [nome, retorno] of [
    ...CONSULTA_COM_FALHA,
    ['página além da última', { status: 416, corpo: { code: 'PGRST103' } }],
  ]) {
    test(`${nome} responde 503`, async () => {
      cenario.supabase.responder(retorno);
      await conferirJson(await cenario.api.pedir('/areas'), 503, FALHA_CONSULTA);
    });
  }
});
