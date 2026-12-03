import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, test } from 'node:test';
import { iniciarCenario } from './apoio/api.mjs';
import {
  CONSULTA_COM_FALHA, ERRO_INTERNO, FALHA_CONSULTA, SEM_ACESSO, SESSAO_INVALIDA, SESSAO_RECUSADA,
  conferirJson, conferirPedido,
} from './apoio/conferir.mjs';

const FUNCAO = 'rpc/listar_responsaveis?p_condominio_id=1';

describe('GET /condominios/:condominio_id/responsaveis', () => {
  let cenario;
  before(async () => { cenario = await iniciarCenario(); });
  beforeEach(() => cenario.supabase.limpar());
  after(() => cenario.encerrar());

  const pedir = (condominio = '1', consulta = '') => cenario.api.pedir(
    `/condominios/${condominio}/responsaveis${consulta ? `?${consulta}` : ''}`);

  const SEM_RESPONSAVEL = {
    designacao_id: null, usuario_id: null, nome_completo: null, papel: null,
    desde: null, designado_por: null, designado_por_nome: null,
  };
  const linhas = [
    {
      area_id: 1, area_nome: 'Elétrica', area_slug: 'eletrica',
      designacao_id: 7, usuario_id: 'u-ana', nome_completo: 'Ana Prestadora', papel: 'prestador',
      desde: '2026-12-02T20:00:00+00:00', designado_por: 'u-sergio', designado_por_nome: 'Sérgio Síndico',
    },
    { area_id: 2, area_nome: 'Hidráulica', area_slug: 'hidraulica', ...SEM_RESPONSAVEL },
  ];

  test('devolve cada área com o responsável vigente, ou com responsavel nulo', async () => {
    cenario.supabase.responder({ corpo: linhas });
    await conferirJson(await pedir(), 200, {
      condominio_id: 1,
      areas: [
        {
          area: { id: 1, nome: 'Elétrica', slug: 'eletrica' },
          responsavel: {
            designacao_id: 7, usuario_id: 'u-ana', nome_completo: 'Ana Prestadora', papel: 'prestador',
            desde: '2026-12-02T20:00:00+00:00', designado_por: { id: 'u-sergio', nome_completo: 'Sérgio Síndico' },
          },
        },
        { area: { id: 2, nome: 'Hidráulica', slug: 'hidraulica' }, responsavel: null },
      ],
    });
    assert.equal(cenario.supabase.pedidos.length, 1);
    conferirPedido(cenario.supabase.pedidos[0], FUNCAO);
  });

  test('responsável sem perfil vem com nome nulo; quem designou sem nome ou sem conta vem como o banco informa', async () => {
    cenario.supabase.responder({
      corpo: [
        { ...linhas[0], nome_completo: null, designado_por_nome: null },
        { ...linhas[0], area_id: 3, area_nome: 'Elevadores', area_slug: 'elevadores', designado_por: null, designado_por_nome: null },
      ],
    });
    const resposta = await pedir();
    const corpo = JSON.parse(await resposta.text());
    assert.equal(resposta.status, 200);
    assert.equal(corpo.areas[0].responsavel.nome_completo, null);
    assert.deepEqual(corpo.areas[0].responsavel.designado_por, { id: 'u-sergio', nome_completo: null });
    assert.equal(corpo.areas[1].responsavel.designado_por, null);
  });

  test('só devolve os campos do contrato: telefone, e-mail e o resto da linha ficam de fora', async () => {
    cenario.supabase.responder({ corpo: [{ ...linhas[0], telefone: '11 90000-0000', email: 'ana@teste.local' }] });
    const texto = await (await pedir()).text();
    assert.equal(texto.includes('telefone'), false);
    assert.equal(texto.includes('email'), false);
    assert.equal(texto.includes('11 90000'), false);
  });

  test('sem nenhuma área ativa devolve lista vazia', async () => {
    cenario.supabase.responder({ corpo: [] });
    await conferirJson(await pedir(), 200, { condominio_id: 1, areas: [] });
  });

  test('não pagina: ignora pagina e por_pagina e não pede limite nem contagem ao banco', async () => {
    cenario.supabase.responder({ corpo: [] });
    await conferirJson(await pedir('1', 'pagina=0&por_pagina=x'), 200, { condominio_id: 1, areas: [] });
    conferirPedido(cenario.supabase.pedidos[0], FUNCAO);
  });

  const CAMPO_CONDOMINIO = { condominio_id: 'Informe o condomínio.' };
  for (const condominio of ['abc', '0', '01', '1.5', '1000000000']) {
    test(`condominio_id inválido (${condominio}) responde 400`, async () => {
      await conferirJson(await pedir(condominio), 400, { error: 'dados_invalidos', campos: CAMPO_CONDOMINIO });
      assert.equal(cenario.supabase.pedidos.length, 0);
    });
  }

  test('sem token responde 401 e não consulta o banco', async () => {
    const resposta = await cenario.api.pedir('/condominios/1/responsaveis', { token: null });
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
      status: 403, corpo: { code: '42501', message: 'Só o síndico do condomínio consulta os responsáveis.' },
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
