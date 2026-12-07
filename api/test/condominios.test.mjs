import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, test } from 'node:test';
import { iniciarCenario } from './apoio/api.mjs';
import {
  CONSULTA_COM_FALHA, ERRO_INTERNO, FALHA_CONSULTA, SESSAO_INVALIDA, SESSAO_RECUSADA, conferirJson, conferirPedido,
} from './apoio/conferir.mjs';

const CONSULTA = 'vinculos?select=papel,condominios(id,nome,sigla)&order=condominio_id';

describe('GET /meus-condominios', () => {
  let cenario;
  before(async () => { cenario = await iniciarCenario(); });
  beforeEach(() => cenario.supabase.limpar());
  after(() => cenario.encerrar());

  test('devolve os condomínios com o papel, sem o vínculo que não tem condomínio', async () => {
    cenario.supabase.responder({
      cabecalhos: { 'Content-Range': '0-2/3' },
      corpo: [
        { papel: 'morador', condominios: { id: 1, nome: 'Vista', sigla: 'VIS', extra: 'fora' } },
        { papel: 'morador', condominios: null },
        { papel: 'sindico', condominios: { id: 2, nome: 'Aurora', sigla: 'AUR' } },
      ],
    });
    const resposta = await cenario.api.pedir('/meus-condominios');
    await conferirJson(resposta, 200, {
      pagina: 1,
      por_pagina: 20,
      total: 3,
      condominios: [
        { id: 1, nome: 'Vista', sigla: 'VIS', papel: 'morador' },
        { id: 2, nome: 'Aurora', sigla: 'AUR', papel: 'sindico' },
      ],
    });
    assert.equal(cenario.supabase.pedidos.length, 1);
    conferirPedido(cenario.supabase.pedidos[0], `${CONSULTA}&limit=20&offset=0`, { contagem: true });
  });

  for (const [consulta, filtro] of [
    ['papel=sindico', 'sindico'],
    ['papel=morador', 'morador'],
    ['papel=prestador', 'prestador'],
    ['papel=sindico,morador', 'sindico,morador'],
  ]) {
    test(`filtra no banco por ${consulta}, com a mesma ordem e paginação`, async () => {
      cenario.supabase.responder({ cabecalhos: { 'Content-Range': '*/0' }, corpo: [] });
      const resposta = await cenario.api.pedir(`/meus-condominios?${consulta}&pagina=2&por_pagina=5`);
      await conferirJson(resposta, 200, { pagina: 2, por_pagina: 5, total: 0, condominios: [] });
      conferirPedido(cenario.supabase.pedidos[0],
        `vinculos?select=papel,condominios(id,nome,sigla)&papel=in.(${filtro})&order=condominio_id&limit=5&offset=5`,
        { contagem: true });
    });
  }

  for (const consulta of ['papel=', 'papel=admin', 'papel=Sindico', 'papel=sindico,', 'papel=sindico,admin', 'papel=sindico%20']) {
    test(`papel inválido (${consulta}) responde 400`, async () => {
      await conferirJson(await cenario.api.pedir(`/meus-condominios?${consulta}`), 400, {
        error: 'dados_invalidos', campos: { papel: 'Use sindico, morador ou prestador.' },
      });
      assert.equal(cenario.supabase.pedidos.length, 0);
    });
  }

  test('papel e paginação inválidos aparecem juntos', async () => {
    await conferirJson(await cenario.api.pedir('/meus-condominios?papel=x&pagina=0'), 400, {
      error: 'dados_invalidos',
      campos: { papel: 'Use sindico, morador ou prestador.', pagina: 'Use um número inteiro a partir de 1.' },
    });
  });

  test('repassa a paginação pedida ao banco', async () => {
    cenario.supabase.responder({ cabecalhos: { 'Content-Range': '*/7' }, corpo: [] });
    const resposta = await cenario.api.pedir('/meus-condominios?pagina=3&por_pagina=5');
    await conferirJson(resposta, 200, { pagina: 3, por_pagina: 5, total: 7, condominios: [] });
    conferirPedido(cenario.supabase.pedidos[0], `${CONSULTA}&limit=5&offset=10`, { contagem: true });
  });

  for (const [nome, cabecalhos] of [
    ['sem Content-Range', {}],
    ['com total desconhecido', { 'Content-Range': '0-0/*' }],
  ]) {
    test(`resposta ${nome} devolve total nulo`, async () => {
      cenario.supabase.responder({ cabecalhos, corpo: [] });
      const resposta = await cenario.api.pedir('/meus-condominios');
      await conferirJson(resposta, 200, { pagina: 1, por_pagina: 20, total: null, condominios: [] });
    });
  }

  test('página além da última (PGRST103) devolve lista vazia', async () => {
    cenario.supabase.responder({ status: 416, cabecalhos: { 'Content-Range': '*/2' }, corpo: { code: 'PGRST103' } });
    const resposta = await cenario.api.pedir('/meus-condominios?pagina=9');
    await conferirJson(resposta, 200, { pagina: 9, por_pagina: 20, total: 2, condominios: [] });
  });

  const PAGINA = 'Use um número inteiro a partir de 1.';
  const POR_PAGINA = 'Use um número de 1 a 100.';
  for (const [consulta, campos] of [
    ['pagina=0', { pagina: PAGINA }],
    ['pagina=abc', { pagina: PAGINA }],
    ['pagina=', { pagina: PAGINA }],
    ['pagina=01', { pagina: PAGINA }],
    ['pagina=1000000', { pagina: PAGINA }],
    ['por_pagina=0', { por_pagina: POR_PAGINA }],
    ['por_pagina=101', { por_pagina: POR_PAGINA }],
    ['por_pagina=1000', { por_pagina: POR_PAGINA }],
    ['por_pagina=2.5', { por_pagina: POR_PAGINA }],
    ['pagina=-1&por_pagina=x', { pagina: PAGINA, por_pagina: POR_PAGINA }],
  ]) {
    test(`paginação inválida (${consulta}) responde 400`, async () => {
      const resposta = await cenario.api.pedir(`/meus-condominios?${consulta}`);
      await conferirJson(resposta, 400, { error: 'dados_invalidos', campos });
      assert.equal(cenario.supabase.pedidos.length, 0);
    });
  }

  test('aceita os limites da paginação', async () => {
    cenario.supabase.responder({ corpo: [] });
    const resposta = await cenario.api.pedir('/meus-condominios?pagina=999999&por_pagina=100');
    assert.equal(resposta.status, 200);
    conferirPedido(cenario.supabase.pedidos[0], `${CONSULTA}&limit=100&offset=99999800`, { contagem: true });
  });

  for (const [nome, retorno] of SESSAO_RECUSADA) {
    test(`sessão expirada (${nome}) responde 401`, async () => {
      cenario.supabase.responder(retorno);
      await conferirJson(await cenario.api.pedir('/meus-condominios'), 401, SESSAO_INVALIDA);
    });
  }

  for (const [nome, retorno] of CONSULTA_COM_FALHA) {
    test(`${nome} responde 503`, async () => {
      cenario.supabase.responder(retorno);
      await conferirJson(await cenario.api.pedir('/meus-condominios'), 503, FALHA_CONSULTA);
    });
  }

  test('erro inesperado no tratamento vira 500', async () => {
    cenario.supabase.responder({ corpo: [null] });
    await conferirJson(await cenario.api.pedir('/meus-condominios'), 500, ERRO_INTERNO);
  });
});
