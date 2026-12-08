import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, test } from 'node:test';
import { iniciarCenario } from './apoio/api.mjs';
import {
  CONSULTA_COM_FALHA, ERRO_INTERNO, FALHA_CONSULTA, SEM_ACESSO, SESSAO_INVALIDA, SESSAO_RECUSADA,
  conferirJson, conferirPedido,
} from './apoio/conferir.mjs';

const FUNCAO = 'rpc/pessoas_elegiveis?p_condominio_id=1';
const ORDEM = 'order=atende_area.desc,nome_completo.asc,usuario_id.asc';

describe('GET /condominios/:condominio_id/pessoas-elegiveis', () => {
  let cenario;
  before(async () => { cenario = await iniciarCenario(); });
  beforeEach(() => cenario.supabase.limpar());
  after(() => cenario.encerrar());

  const pedir = (consulta = '', condominio = '1') => cenario.api.pedir(
    `/condominios/${condominio}/pessoas-elegiveis${consulta ? `?${consulta}` : ''}`);
  const linhas = [
    { usuario_id: 'a1', nome_completo: 'Ana Eletricista', papel: 'prestador', areas: [{ id: 1, nome: 'Elétrica' }, { id: 2, nome: 'Hidráulica' }], telefone: '11 90000-0001' },
    { usuario_id: 'b2', nome_completo: 'Bruno Morador', papel: 'morador', areas: [{ id: 3, nome: 'Jardinagem e áreas externas' }], telefone: null },
  ];

  test('devolve as pessoas com o total do Content-Range', async () => {
    cenario.supabase.responder({ cabecalhos: { 'Content-Range': '0-1/2' }, corpo: linhas });
    await conferirJson(await pedir(), 200, {
      condominio_id: 1, pagina: 1, por_pagina: 20, total: 2, pessoas: linhas,
    });
    assert.equal(cenario.supabase.pedidos.length, 1);
    conferirPedido(cenario.supabase.pedidos[0], `${FUNCAO}&${ORDEM}&limit=20&offset=0`, { contagem: true });
  });

  test('sem ninguém elegível devolve lista vazia', async () => {
    cenario.supabase.responder({ cabecalhos: { 'Content-Range': '*/0' }, corpo: [] });
    await conferirJson(await pedir(), 200, { condominio_id: 1, pagina: 1, por_pagina: 20, total: 0, pessoas: [] });
  });

  test('repassa a busca (sem os espaços das pontas, codificada) e a paginação ao banco', async () => {
    cenario.supabase.responder({ cabecalhos: { 'Content-Range': '5-5/6' }, corpo: [linhas[0]] });
    await conferirJson(await pedir('busca=%20An%C3%A1%20%26%20x%20&pagina=2&por_pagina=5'), 200, {
      condominio_id: 1, pagina: 2, por_pagina: 5, total: 6, pessoas: [linhas[0]],
    });
    conferirPedido(cenario.supabase.pedidos[0], `${FUNCAO}&p_busca=An%C3%A1%20%26%20x&${ORDEM}&limit=5&offset=5`, { contagem: true });
  });

  for (const [consulta, parametro] of [['area_id=3', 'p_area_id=3'], ['area_primeiro=3', 'p_area_primeiro=3']]) {
    test(`repassa ${consulta} ao banco, com a ordem explícita, sem expor atende_area`, async () => {
      cenario.supabase.responder({
        cabecalhos: { 'Content-Range': '0-1/2' },
        corpo: linhas.map((pessoa, i) => ({ ...pessoa, atende_area: i === 0 })),
      });
      await conferirJson(await pedir(consulta), 200, {
        condominio_id: 1, pagina: 1, por_pagina: 20, total: 2, pessoas: linhas,
      });
      conferirPedido(cenario.supabase.pedidos[0], `${FUNCAO}&${parametro}&${ORDEM}&limit=20&offset=0`, { contagem: true });
    });
  }

  test('a área se soma à busca e à paginação', async () => {
    cenario.supabase.responder({ cabecalhos: { 'Content-Range': '*/0' }, corpo: [] });
    await pedir('busca=ana&area_id=3&pagina=2&por_pagina=5');
    conferirPedido(cenario.supabase.pedidos[0], `${FUNCAO}&p_busca=ana&p_area_id=3&${ORDEM}&limit=5&offset=5`, { contagem: true });
  });

  const AREA_ID = { area_id: 'Informe a área.' };
  const AREA_PRIMEIRO = { area_primeiro: 'Informe a área.' };
  const AS_DUAS = { area_primeiro: 'Use area_id ou area_primeiro.' };
  for (const [consulta, campos] of [
    ['area_id=', AREA_ID],
    ['area_id=abc', AREA_ID],
    ['area_id=0', AREA_ID],
    ['area_primeiro=', AREA_PRIMEIRO],
    ['area_primeiro=1.5', AREA_PRIMEIRO],
    ['area_id=1&area_primeiro=2', AS_DUAS],
    ['area_id=x&area_primeiro=y', { ...AREA_ID, ...AS_DUAS }],
    ['busca=&area_id=x&pagina=0', { busca: 'Use de 1 a 80 caracteres.', ...AREA_ID, pagina: 'Use um número inteiro a partir de 1.' }],
  ]) {
    test(`área inválida (${consulta}) responde 400`, async () => {
      await conferirJson(await pedir(consulta), 400, { error: 'dados_invalidos', campos });
      assert.equal(cenario.supabase.pedidos.length, 0);
    });
  }

  test('página além da última (PGRST103) devolve lista vazia', async () => {
    cenario.supabase.responder({ status: 416, cabecalhos: { 'Content-Range': '*/2' }, corpo: { code: 'PGRST103' } });
    await conferirJson(await pedir('pagina=9'), 200, { condominio_id: 1, pagina: 9, por_pagina: 20, total: 2, pessoas: [] });
  });

  const CAMPO_CONDOMINIO = { condominio_id: 'Informe o condomínio.' };
  for (const condominio of ['abc', '0', '01', '1.5', '1000000000']) {
    test(`condominio_id inválido (${condominio}) responde 400`, async () => {
      await conferirJson(await pedir('', condominio), 400, { error: 'dados_invalidos', campos: CAMPO_CONDOMINIO });
      assert.equal(cenario.supabase.pedidos.length, 0);
    });
  }

  const BUSCA = { busca: 'Use de 1 a 80 caracteres.' };
  const PAGINA = { pagina: 'Use um número inteiro a partir de 1.' };
  const POR_PAGINA = { por_pagina: 'Use um número de 1 a 100.' };
  for (const [consulta, campos] of [
    ['busca=', BUSCA],
    ['busca=%20%20', BUSCA],
    [`busca=${'a'.repeat(81)}`, BUSCA],
    ['pagina=0', PAGINA],
    ['por_pagina=101', POR_PAGINA],
    [`busca=&pagina=0&por_pagina=x`, { ...BUSCA, ...PAGINA, ...POR_PAGINA }],
  ]) {
    test(`parâmetro inválido (${consulta.slice(0, 30)}) responde 400`, async () => {
      await conferirJson(await pedir(consulta), 400, { error: 'dados_invalidos', campos });
      assert.equal(cenario.supabase.pedidos.length, 0);
    });
  }

  test('condominio_id e busca inválidos aparecem juntos, na ordem do contrato', async () => {
    await conferirJson(await pedir('busca=&pagina=0', 'abc'), 400, {
      error: 'dados_invalidos', campos: { ...CAMPO_CONDOMINIO, ...BUSCA, ...PAGINA },
    });
  });

  test('sem token responde 401 e não consulta o banco', async () => {
    const resposta = await cenario.api.pedir('/condominios/1/pessoas-elegiveis', { token: null });
    assert.equal(resposta.status, 401);
    assert.equal(cenario.supabase.pedidos.length, 0);
  });

  for (const [nome, retorno] of SESSAO_RECUSADA) {
    test(`sessão expirada (${nome}) responde 401`, async () => {
      cenario.supabase.responder(retorno);
      await conferirJson(await pedir(), 401, SESSAO_INVALIDA);
    });
  }

  test('recusa do banco (42501: não é síndico, conta bloqueada ou condomínio inexistente) responde 403', async () => {
    cenario.supabase.responder({
      status: 403, corpo: { code: '42501', message: 'Só o síndico do condomínio consulta as pessoas elegíveis.' },
    });
    await conferirJson(await pedir(), 403, SEM_ACESSO);
  });

  for (const [nome, retorno] of CONSULTA_COM_FALHA.filter(([, r]) => r.corpo?.code !== '42501')) {
    test(`${nome} responde 503`, async () => {
      cenario.supabase.responder(retorno);
      await conferirJson(await pedir(), 503, FALHA_CONSULTA);
    });
  }

  test('erro inesperado no tratamento vira 500', async () => {
    cenario.supabase.responder({ corpo: [null] });
    await conferirJson(await pedir(), 500, ERRO_INTERNO);
  });
});
