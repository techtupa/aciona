import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, test } from 'node:test';
import { iniciarCenario } from './apoio/api.mjs';
import {
  CONSULTA_COM_FALHA, ERRO_INTERNO, FALHA_CONSULTA, SEM_ACESSO, SESSAO_INVALIDA, SESSAO_RECUSADA,
  conferirJson, conferirPedido,
} from './apoio/conferir.mjs';

const VINCULO = 'vinculos?select=papel&condominio_id=eq.1';
const BASE_SELECT = 'fila_ocorrencias?select=numero,categoria,local,resumo,status,origem,criado_em,'
  + 'classificacao,categoria_slug,sugestao_slug,sugestao_nome,sugestao_motivo,'
  + 'sugestao_prioridade,prioridade_motivo,prioridade_desatualizada';
// ORB-91: o síndico não recebe os relatos que estão num incidente; o filtro é da consulta, não da view.
const FILA = `${BASE_SELECT},prioridade_vigente,prioridade_origem,responsavel&condominio_id=eq.1&incidente_id=is.null&order=peso_vigente.desc,criado_em.desc,id.desc`;
const FILA_MORADOR = 'rpc/minhas_ocorrencias?p_condominio_id=1&order=ultima_atualizacao.desc,id.desc';

describe('GET /ocorrencias', () => {
  let cenario;
  before(async () => { cenario = await iniciarCenario(); });
  beforeEach(() => cenario.supabase.limpar());
  after(() => cenario.encerrar());

  const pedirFila = (consulta = 'condominio_id=1') => cenario.api.pedir(`/ocorrencias?${consulta}`);
  const vinculado = { corpo: [{ papel: 'sindico' }] };
  // Linhas como a view devolve; na resposta, as colunas da classificação (ORB-87) e da prioridade (ORB-95)
  // viram os objetos do contrato.
  const linhas = [{
    numero: 'AC-0002', categoria: 'Elétrica e iluminação', local: 'Hall', resumo: 'Lâmpada apagada',
    status: 'registrada', origem: 'formulario', criado_em: '2026-11-20T12:00:00Z',
    classificacao: 'confirmada', categoria_slug: 'eletrica', sugestao_slug: 'eletrica',
    sugestao_nome: 'Elétrica e iluminação', sugestao_motivo: 'Lâmpada apagada no hall.',
    sugestao_prioridade: 'media', prioridade_motivo: 'Lâmpada apagada no hall.', prioridade_desatualizada: false,
    prioridade_vigente: 'alta', prioridade_origem: 'sindico',
    responsavel: { usuario_id: 'a7', nome_completo: 'Paulo Prestador' },
  }, {
    numero: 'AC-0001', categoria: null, local: 'Teto', resumo: 'Mancha de água',
    status: 'registrada', origem: 'formulario', criado_em: '2026-11-19T12:00:00Z',
    classificacao: 'a_classificar', categoria_slug: null, sugestao_slug: null, sugestao_nome: null, sugestao_motivo: null,
    sugestao_prioridade: null, prioridade_motivo: null, prioridade_desatualizada: false,
    prioridade_vigente: null, prioridade_origem: null, responsavel: null,
  }];
  const ocorrencias = [{
    numero: 'AC-0002', categoria: 'Elétrica e iluminação', local: 'Hall', resumo: 'Lâmpada apagada',
    status: 'registrada', origem: 'formulario', criado_em: '2026-11-20T12:00:00Z',
    classificacao: {
      estado: 'confirmada',
      sugestao: { slug: 'eletrica', nome: 'Elétrica e iluminação', motivo: 'Lâmpada apagada no hall.' },
      categoria: { slug: 'eletrica', nome: 'Elétrica e iluminação' },
    },
    prioridade: { estado: 'sugerida', nivel: 'media', nome: 'Média', motivo: 'Lâmpada apagada no hall.' },
    prioridade_vigente: { nivel: 'alta', nome: 'Alta', origem: 'sindico' },
    responsavel: { usuario_id: 'a7', nome_completo: 'Paulo Prestador' },
  }, {
    numero: 'AC-0001', categoria: null, local: 'Teto', resumo: 'Mancha de água',
    status: 'registrada', origem: 'formulario', criado_em: '2026-11-19T12:00:00Z',
    classificacao: { estado: 'a_classificar', sugestao: null, categoria: null },
    prioridade: { estado: 'indisponivel', nivel: null, nome: null, motivo: null },
    prioridade_vigente: null,
    responsavel: null,
  }];

  test('devolve a fila com o papel e o total do Content-Range', async () => {
    cenario.supabase.responder(vinculado, { cabecalhos: { 'Content-Range': '0-19/359' }, corpo: linhas });
    await conferirJson(await pedirFila(), 200, {
      condominio_id: 1, papel: 'sindico', pagina: 1, por_pagina: 20, total: 359, ocorrencias,
    });
    assert.equal(cenario.supabase.pedidos.length, 2);
    conferirPedido(cenario.supabase.pedidos[0], VINCULO);
    conferirPedido(cenario.supabase.pedidos[1], `${FILA}&limit=20&offset=0`, { contagem: true });
  });

  const morador = { corpo: [{ papel: 'morador' }] };
  const linhasMorador = [{
    id: 1, numero: 'AC-0001', local: 'Rampa', resumo: 'Água na rampa',
    status: 'resolvida', criado_em: '2026-11-19T12:00:00Z', ultima_atualizacao: '2026-11-20T16:20:00Z',
  }, {
    id: 2, numero: 'AC-0002', local: 'Portão', resumo: 'Portão travando',
    status: 'em_andamento', criado_em: '2026-11-20T12:00:00Z', ultima_atualizacao: '2026-11-20T14:10:00Z',
  }];
  const ocorrenciasMorador = [
    {
      numero: 'AC-0001', local: 'Rampa', resumo: 'Água na rampa',
      status: 'resolvida', criado_em: '2026-11-19T12:00:00Z', ultima_atualizacao: '2026-11-20T16:20:00Z',
    },
    {
      numero: 'AC-0002', local: 'Portão', resumo: 'Portão travando',
      status: 'em_andamento', criado_em: '2026-11-20T12:00:00Z', ultima_atualizacao: '2026-11-20T14:10:00Z',
    },
  ];

  test('morador: consulta minhas_ocorrencias com ordem por ultima_atualizacao e responde sem id nem triagem', async () => {
    cenario.supabase.responder(morador, { cabecalhos: { 'Content-Range': '0-1/2' }, corpo: linhasMorador });
    await conferirJson(await pedirFila(), 200, {
      condominio_id: 1, papel: 'morador', pagina: 1, por_pagina: 20, total: 2, ocorrencias: ocorrenciasMorador,
    });
    assert.equal(cenario.supabase.pedidos.length, 2);
    conferirPedido(cenario.supabase.pedidos[1], `${FILA_MORADOR}&limit=20&offset=0`, { contagem: true });
  });

  test('morador: a fila não expõe prioridade_vigente mesmo se a consulta devolver o campo', async () => {
    cenario.supabase.responder(morador, {
      cabecalhos: { 'Content-Range': '0-0/1' }, corpo: [{ ...linhasMorador[0], prioridade_vigente: 'alta' }],
    });
    await conferirJson(await pedirFila(), 200, {
      condominio_id: 1, papel: 'morador', pagina: 1, por_pagina: 20, total: 1, ocorrencias: [ocorrenciasMorador[0]],
    });
  });

  test('morador: repassa paginação para minhas_ocorrencias', async () => {
    cenario.supabase.responder(morador, { cabecalhos: { 'Content-Range': '5-6/7' }, corpo: linhasMorador });
    await conferirJson(await pedirFila('condominio_id=1&pagina=2&por_pagina=5'), 200, {
      condominio_id: 1, papel: 'morador', pagina: 2, por_pagina: 5, total: 7, ocorrencias: ocorrenciasMorador,
    });
    assert.equal(cenario.supabase.pedidos.length, 2);
    conferirPedido(cenario.supabase.pedidos[1], `${FILA_MORADOR}&limit=5&offset=5`, { contagem: true });
  });

  test('morador: página vazia devolve lista vazia', async () => {
    cenario.supabase.responder(morador, { cabecalhos: { 'Content-Range': '*/0' }, corpo: [] });
    await conferirJson(await pedirFila(), 200, {
      condominio_id: 1, papel: 'morador', pagina: 1, por_pagina: 20, total: 0, ocorrencias: [],
    });
    assert.equal(cenario.supabase.pedidos.length, 2);
  });

  test('morador: página além da última (PGRST103) devolve lista vazia com total', async () => {
    cenario.supabase.responder(morador, {
      status: 416, cabecalhos: { 'Content-Range': '*/2' }, corpo: { code: 'PGRST103' },
    });
    await conferirJson(await pedirFila('condominio_id=1&pagina=999'), 200, {
      condominio_id: 1, papel: 'morador', pagina: 999, por_pagina: 20, total: 2, ocorrencias: [],
    });
    assert.equal(cenario.supabase.pedidos.length, 2);
  });

  test('repassa a paginação pedida ao banco', async () => {
    cenario.supabase.responder(vinculado, { cabecalhos: { 'Content-Range': '5-9/12' }, corpo: linhas });
    await conferirJson(await pedirFila('condominio_id=1&pagina=2&por_pagina=5'), 200, {
      condominio_id: 1, papel: 'sindico', pagina: 2, por_pagina: 5, total: 12, ocorrencias,
    });
    conferirPedido(cenario.supabase.pedidos[1], `${FILA}&limit=5&offset=5`, { contagem: true });
  });

  test('página além da última (PGRST103) devolve lista vazia', async () => {
    cenario.supabase.responder(vinculado, {
      status: 416, cabecalhos: { 'Content-Range': '*/359' }, corpo: { code: 'PGRST103' },
    });
    await conferirJson(await pedirFila('condominio_id=1&pagina=999'), 200, {
      condominio_id: 1, papel: 'sindico', pagina: 999, por_pagina: 20, total: 359, ocorrencias: [],
    });
  });

  for (const consulta of [
    '', 'condominio_id=', 'condominio_id=abc', 'condominio_id=0', 'condominio_id=-1', 'condominio_id=1.5',
    'condominio_id=01', 'condominio_id=1000000000', 'condominio_id=1%20or%201', 'condominio_id=abc&pagina=0',
  ]) {
    test(`condominio_id ausente ou inválido (${consulta || 'sem parâmetros'}) responde 400`, async () => {
      await conferirJson(await pedirFila(consulta), 400, {
        error: 'dados_invalidos', campos: { condominio_id: 'Informe o condomínio.' },
      });
      assert.equal(cenario.supabase.pedidos.length, 0);
    });
  }

  for (const [consulta, campos] of [
    ['pagina=0', { pagina: 'Use um número inteiro a partir de 1.' }],
    ['por_pagina=101', { por_pagina: 'Use um número de 1 a 100.' }],
  ]) {
    test(`paginação inválida (${consulta}) responde 400`, async () => {
      await conferirJson(await pedirFila(`condominio_id=1&${consulta}`), 400, { error: 'dados_invalidos', campos });
      assert.equal(cenario.supabase.pedidos.length, 0);
    });
  }

  test('prestador responde 403 e não consulta a fila', async () => {
    cenario.supabase.responder({ corpo: [{ papel: 'prestador' }] });
    await conferirJson(await pedirFila(), 403, SEM_ACESSO);
    assert.equal(cenario.supabase.pedidos.length, 1);
    conferirPedido(cenario.supabase.pedidos[0], VINCULO);
  });

  test('sem vínculo com o condomínio responde 403 e não consulta a fila', async () => {
    cenario.supabase.responder({ corpo: [] });
    await conferirJson(await pedirFila(), 403, SEM_ACESSO);
    assert.equal(cenario.supabase.pedidos.length, 1);
  });

  for (const [consulta, antes] of [
    ['do vínculo', []],
    ['da fila', [vinculado]],
    ['da lista do morador', [morador]],
  ]) {
    for (const [nome, retorno] of SESSAO_RECUSADA) {
      test(`sessão expirada na consulta ${consulta} (${nome}) responde 401`, async () => {
        cenario.supabase.responder(...antes, retorno);
        await conferirJson(await pedirFila(), 401, SESSAO_INVALIDA);
        assert.equal(cenario.supabase.pedidos.length, antes.length + 1);
      });
    }

    for (const [nome, retorno] of CONSULTA_COM_FALHA) {
      test(`${nome} na consulta ${consulta} responde 503`, async () => {
        cenario.supabase.responder(...antes, retorno);
        await conferirJson(await pedirFila(), 503, FALHA_CONSULTA);
        assert.equal(cenario.supabase.pedidos.length, antes.length + 1);
      });
    }
  }

  test('PGRST103 na consulta do vínculo responde 503', async () => {
    cenario.supabase.responder({ status: 416, corpo: { code: 'PGRST103' } });
    await conferirJson(await pedirFila(), 503, FALHA_CONSULTA);
  });

  test('erro inesperado no tratamento vira 500', async () => {
    cenario.supabase.responder({ corpo: [null] }, { corpo: [] });
    await conferirJson(await pedirFila(), 500, ERRO_INTERNO);
  });
});
