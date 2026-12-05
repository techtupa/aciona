import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, test } from 'node:test';
import { iniciarCenario } from './apoio/api.mjs';
import {
  FALHA_GRAVACAO, SEM_ACESSO, SESSAO_INVALIDA, SESSAO_RECUSADA, conferirJson, conferirPedido,
} from './apoio/conferir.mjs';

const PESSOA = '5b2f0c1e-3a4d-4c6b-8f7e-9a0b1c2d3e4f';
const AUTOR = '7c1d2e3f-4a5b-4c6d-8e7f-0a1b2c3d4e5f';
const NAO_ENCONTRADA = { error: 'nao_encontrada', mensagem: 'Área ou designação não encontrada.' };
const RESPONSAVEL_ALTERADO = { error: 'responsavel_alterado' };
const PESSOA_INVALIDA = { usuario_id: 'Escolha uma pessoa elegível para esta área.' };
const AREA_INATIVA = { area_id: 'Esta área está inativa e não aceita responsável.' };

const linha = (extra = {}) => ({
  designacao_id: 7, usuario_id: PESSOA, nome_completo: 'Ana Prestadora', papel: 'prestador',
  desde: '2026-12-02T20:00:00+00:00', designado_por: AUTOR, designado_por_nome: 'Sérgio Síndico', alterado: true,
  ...extra,
});
const RESPONSAVEL = {
  designacao_id: 7, usuario_id: PESSOA, nome_completo: 'Ana Prestadora', papel: 'prestador',
  desde: '2026-12-02T20:00:00+00:00', designado_por: { id: AUTOR, nome_completo: 'Sérgio Síndico' },
};

describe('PUT /condominios/:condominio_id/areas/:area_id/responsavel', () => {
  let cenario;
  before(async () => { cenario = await iniciarCenario(); });
  beforeEach(() => cenario.supabase.limpar());
  after(() => cenario.encerrar());

  const JSON_HEADERS = { 'Content-Type': 'application/json' };
  const definir = (corpo, { condominio = '1', area = '2', headers = JSON_HEADERS, token } = {}) =>
    cenario.api.pedir(`/condominios/${condominio}/areas/${area}/responsavel`, {
      method: 'PUT', headers, body: typeof corpo === 'string' ? corpo : JSON.stringify(corpo),
      ...(token === undefined ? {} : { token }),
    });

  test('associa a primeira vez (designacao_atual_id null): 200 com o responsável e alterado true', async () => {
    cenario.supabase.responder({ corpo: [linha()] });
    await conferirJson(await definir({ usuario_id: PESSOA, designacao_atual_id: null }), 200, {
      condominio_id: 1, area_id: 2, responsavel: RESPONSAVEL, alterado: true,
    });
    assert.equal(cenario.supabase.pedidos.length, 1);
    conferirPedido(cenario.supabase.pedidos[0], 'rpc/definir_responsavel', { metodo: 'POST' });
    assert.deepEqual(JSON.parse(cenario.supabase.pedidos[0].corpo), {
      p_condominio_id: 1, p_area_id: 2, p_usuario_id: PESSOA, p_designacao_atual_id: null,
    });
  });

  test('substitui com a designação que o cliente viu: passa o número ao banco', async () => {
    cenario.supabase.responder({ corpo: [linha({ designacao_id: 9 })] });
    await conferirJson(await definir({ usuario_id: PESSOA, designacao_atual_id: 7 }), 200, {
      condominio_id: 1, area_id: 2, responsavel: { ...RESPONSAVEL, designacao_id: 9 }, alterado: true,
    });
    assert.equal(JSON.parse(cenario.supabase.pedidos[0].corpo).p_designacao_atual_id, 7);
  });

  test('repetir o mesmo pedido devolve alterado false, sem erro', async () => {
    cenario.supabase.responder({ corpo: [linha({ alterado: false })] });
    await conferirJson(await definir({ usuario_id: PESSOA, designacao_atual_id: 6 }), 200, {
      condominio_id: 1, area_id: 2, responsavel: RESPONSAVEL, alterado: false,
    });
  });

  test('o uuid em maiúsculas segue ao banco em minúsculas', async () => {
    cenario.supabase.responder({ corpo: [linha()] });
    await definir({ usuario_id: PESSOA.toUpperCase(), designacao_atual_id: null });
    assert.equal(JSON.parse(cenario.supabase.pedidos[0].corpo).p_usuario_id, PESSOA);
  });

  test('responsável sem perfil vem com nome nulo; quem designou sem conta vem nulo', async () => {
    cenario.supabase.responder({
      corpo: [linha({ nome_completo: null, designado_por: null, designado_por_nome: null })],
    });
    const corpo = JSON.parse(await (await definir({ usuario_id: PESSOA, designacao_atual_id: null })).text());
    assert.equal(corpo.responsavel.nome_completo, null);
    assert.equal(corpo.responsavel.designado_por, null);
  });

  test('só devolve os campos do contrato: telefone e e-mail ficam de fora', async () => {
    cenario.supabase.responder({ corpo: [linha({ telefone: '11 90000-0000', email: 'ana@teste.local' })] });
    const texto = await (await definir({ usuario_id: PESSOA, designacao_atual_id: null })).text();
    assert.equal(texto.includes('telefone'), false);
    assert.equal(texto.includes('email'), false);
  });

  test('campos a mais no corpo são ignorados', async () => {
    cenario.supabase.responder({ corpo: [linha()] });
    await definir({ usuario_id: PESSOA, designacao_atual_id: null, telefone: 'x', fim_em: 'x' });
    assert.deepEqual(Object.keys(JSON.parse(cenario.supabase.pedidos[0].corpo)).sort(),
      ['p_area_id', 'p_condominio_id', 'p_designacao_atual_id', 'p_usuario_id']);
  });

  const SEM_CONDOMINIO = { condominio_id: 'Informe o condomínio.' };
  const SEM_AREA = { area_id: 'Informe a área.' };
  const SEM_PESSOA = { usuario_id: 'Informe a pessoa responsável.' };
  const SEM_VERSAO = { designacao_atual_id: 'Informe a designação atual, ou null se a área estava sem responsável.' };
  const VALIDO = { usuario_id: PESSOA, designacao_atual_id: null };

  for (const [nome, opcoes, campos] of [
    ['condominio_id fora do formato', { condominio: 'abc' }, SEM_CONDOMINIO],
    ['condominio_id com zero à esquerda', { condominio: '01' }, SEM_CONDOMINIO],
    ['area_id fora do formato', { area: 'x' }, SEM_AREA],
    ['area_id zero', { area: '0' }, SEM_AREA],
    ['area_id decimal', { area: '1.5' }, SEM_AREA],
    ['area_id grande demais', { area: '1000000000' }, SEM_AREA],
    ['condomínio e área juntos, na ordem do contrato', { condominio: 'x', area: 'y' }, { ...SEM_CONDOMINIO, ...SEM_AREA }],
  ]) {
    test(`${nome} responde 400 e não consulta o banco`, async () => {
      await conferirJson(await definir(VALIDO, opcoes), 400, { error: 'dados_invalidos', campos });
      assert.equal(cenario.supabase.pedidos.length, 0);
    });
  }

  for (const [nome, corpo, campos] of [
    ['usuario_id ausente', { designacao_atual_id: null }, SEM_PESSOA],
    ['usuario_id que não é texto', { usuario_id: 7, designacao_atual_id: null }, SEM_PESSOA],
    ['usuario_id que não é uuid', { usuario_id: 'ana', designacao_atual_id: null }, SEM_PESSOA],
    ['usuario_id com lixo em volta do uuid', { usuario_id: ` ${PESSOA} `, designacao_atual_id: null }, SEM_PESSOA],
    ['designacao_atual_id ausente', { usuario_id: PESSOA }, SEM_VERSAO],
    ['designacao_atual_id em texto', { usuario_id: PESSOA, designacao_atual_id: '7' }, SEM_VERSAO],
    ['designacao_atual_id zero', { usuario_id: PESSOA, designacao_atual_id: 0 }, SEM_VERSAO],
    ['designacao_atual_id negativo', { usuario_id: PESSOA, designacao_atual_id: -1 }, SEM_VERSAO],
    ['designacao_atual_id decimal', { usuario_id: PESSOA, designacao_atual_id: 1.5 }, SEM_VERSAO],
    ['designacao_atual_id maior que o inteiro do banco', { usuario_id: PESSOA, designacao_atual_id: 2147483648 }, SEM_VERSAO],
    ['designacao_atual_id booleano', { usuario_id: PESSOA, designacao_atual_id: true }, SEM_VERSAO],
    ['os dois campos juntos, na ordem do contrato', {}, { ...SEM_PESSOA, ...SEM_VERSAO }],
    ['corpo null', 'null', { ...SEM_PESSOA, ...SEM_VERSAO }],
    ['corpo que é lista', '[]', { ...SEM_PESSOA, ...SEM_VERSAO }],
    ['corpo que é texto', '"ana"', { ...SEM_PESSOA, ...SEM_VERSAO }],
  ]) {
    test(`${nome} responde 400 e não consulta o banco`, async () => {
      await conferirJson(await definir(corpo), 400, { error: 'dados_invalidos', campos });
      assert.equal(cenario.supabase.pedidos.length, 0);
    });
  }

  test('caminho e corpo inválidos aparecem juntos, caminho primeiro', async () => {
    await conferirJson(await definir({}, { condominio: 'x', area: 'y' }), 400, {
      error: 'dados_invalidos', campos: { ...SEM_CONDOMINIO, ...SEM_AREA, ...SEM_PESSOA, ...SEM_VERSAO },
    });
  });

  test('Content-Type que não é JSON responde 415', async () => {
    await conferirJson(await definir('x', { headers: { 'Content-Type': 'text/plain' } }), 415, {
      error: 'tipo_nao_suportado', mensagem: 'Envie os dados em JSON.',
    });
    assert.equal(cenario.supabase.pedidos.length, 0);
  });

  test('corpo acima de 16 KB responde 413', async () => {
    await conferirJson(await definir(JSON.stringify({ usuario_id: 'x'.repeat(16 * 1024) })), 413, {
      error: 'corpo_grande_demais',
    });
    assert.equal(cenario.supabase.pedidos.length, 0);
  });

  test('corpo que não é JSON responde 400 json_invalido', async () => {
    await conferirJson(await definir('{ não é json'), 400, {
      error: 'json_invalido', mensagem: 'O corpo do pedido não é um JSON válido.',
    });
    assert.equal(cenario.supabase.pedidos.length, 0);
  });

  test('sem token responde 401 e não consulta o banco', async () => {
    const resposta = await definir(VALIDO, { token: null });
    assert.equal(resposta.status, 401);
    assert.equal(cenario.supabase.pedidos.length, 0);
  });

  for (const [nome, retorno] of SESSAO_RECUSADA) {
    test(`sessão expirada (${nome}) responde 401`, async () => {
      cenario.supabase.responder(retorno);
      await conferirJson(await definir(VALIDO), 401, SESSAO_INVALIDA);
    });
  }

  for (const [nome, codigo, status, corpo] of [
    ['42501 (não é síndico, conta bloqueada ou condomínio inexistente)', '42501', 403, SEM_ACESSO],
    ['P0002 (área ou designação que não existe)', 'P0002', 404, NAO_ENCONTRADA],
    ['22023 (pessoa que não é elegível, seja qual for o motivo)', '22023', 400, { error: 'dados_invalidos', campos: PESSOA_INVALIDA }],
    ['23514 (área inativa)', '23514', 400, { error: 'dados_invalidos', campos: AREA_INATIVA }],
    ['23505 (o responsável mudou, ou duas sessões abriram a área juntas)', '23505', 409, RESPONSAVEL_ALTERADO],
  ]) {
    test(`recusa do banco ${nome} responde ${status}`, async () => {
      cenario.supabase.responder({ status: 400, corpo: { code: codigo, message: 'texto do banco que não sai na resposta' } });
      const resposta = await definir(VALIDO);
      await conferirJson(resposta, status, corpo);
    });
  }

  for (const [nome, retorno] of [
    ['erro 500 do banco', { status: 500, corpo: { code: 'XX000' } }],
    ['erro desconhecido do banco', { status: 400, corpo: { code: '99999' } }],
    ['conexão derrubada', { derrubar: true }],
    ['sucesso com lista vazia', { corpo: [] }],
    ['sucesso com linha nula', { corpo: [null] }],
    ['sucesso sem lista', { corpo: { inesperado: true } }],
  ]) {
    test(`${nome} responde 503 falha_gravacao`, async () => {
      cenario.supabase.responder(retorno);
      await conferirJson(await definir(VALIDO), 503, FALHA_GRAVACAO);
    });
  }
});

describe('DELETE /condominios/:condominio_id/areas/:area_id/responsavel', () => {
  let cenario;
  before(async () => { cenario = await iniciarCenario(); });
  beforeEach(() => cenario.supabase.limpar());
  after(() => cenario.encerrar());

  const remover = (consulta = 'designacao_id=7', { condominio = '1', area = '2', token } = {}) =>
    cenario.api.pedir(`/condominios/${condominio}/areas/${area}/responsavel${consulta ? `?${consulta}` : ''}`, {
      method: 'DELETE', ...(token === undefined ? {} : { token }),
    });

  test('desassocia: 200 com responsavel nulo e alterado true', async () => {
    cenario.supabase.responder({ corpo: [{ alterado: true }] });
    await conferirJson(await remover(), 200, { condominio_id: 1, area_id: 2, responsavel: null, alterado: true });
    assert.equal(cenario.supabase.pedidos.length, 1);
    conferirPedido(cenario.supabase.pedidos[0], 'rpc/desassociar_responsavel', { metodo: 'POST' });
    assert.deepEqual(JSON.parse(cenario.supabase.pedidos[0].corpo), { p_condominio_id: 1, p_area_id: 2, p_designacao_id: 7 });
  });

  test('repetir a desassociação devolve alterado false, sem erro', async () => {
    cenario.supabase.responder({ corpo: [{ alterado: false }] });
    await conferirJson(await remover(), 200, { condominio_id: 1, area_id: 2, responsavel: null, alterado: false });
  });

  test('outros parâmetros da consulta são ignorados', async () => {
    cenario.supabase.responder({ corpo: [{ alterado: true }] });
    await remover('designacao_id=7&pagina=0');
    assert.equal(JSON.parse(cenario.supabase.pedidos[0].corpo).p_designacao_id, 7);
  });

  const SEM_CONDOMINIO = { condominio_id: 'Informe o condomínio.' };
  const SEM_AREA = { area_id: 'Informe a área.' };
  const SEM_DESIGNACAO = { designacao_id: 'Informe a designação.' };
  for (const [nome, consulta, opcoes, campos] of [
    ['designacao_id ausente', '', {}, SEM_DESIGNACAO],
    ['designacao_id vazio', 'designacao_id=', {}, SEM_DESIGNACAO],
    ['designacao_id em texto', 'designacao_id=abc', {}, SEM_DESIGNACAO],
    ['designacao_id zero', 'designacao_id=0', {}, SEM_DESIGNACAO],
    ['designacao_id com zero à esquerda', 'designacao_id=07', {}, SEM_DESIGNACAO],
    ['designacao_id decimal', 'designacao_id=1.5', {}, SEM_DESIGNACAO],
    ['designacao_id negativo', 'designacao_id=-1', {}, SEM_DESIGNACAO],
    ['designacao_id grande demais', 'designacao_id=1000000000', {}, SEM_DESIGNACAO],
    ['condominio_id fora do formato', 'designacao_id=7', { condominio: 'abc' }, SEM_CONDOMINIO],
    ['area_id fora do formato', 'designacao_id=7', { area: '0' }, SEM_AREA],
    ['tudo inválido, na ordem do contrato', 'designacao_id=x', { condominio: 'x', area: 'y' },
      { ...SEM_CONDOMINIO, ...SEM_AREA, ...SEM_DESIGNACAO }],
  ]) {
    test(`${nome} responde 400 e não consulta o banco`, async () => {
      await conferirJson(await remover(consulta, opcoes), 400, { error: 'dados_invalidos', campos });
      assert.equal(cenario.supabase.pedidos.length, 0);
    });
  }

  test('sem token responde 401 e não consulta o banco', async () => {
    const resposta = await remover('designacao_id=7', { token: null });
    assert.equal(resposta.status, 401);
    assert.equal(cenario.supabase.pedidos.length, 0);
  });

  for (const [nome, retorno] of SESSAO_RECUSADA) {
    test(`sessão expirada (${nome}) responde 401`, async () => {
      cenario.supabase.responder(retorno);
      await conferirJson(await remover(), 401, SESSAO_INVALIDA);
    });
  }

  for (const [nome, codigo, status, corpo] of [
    ['42501 (não é síndico, conta bloqueada ou condomínio inexistente)', '42501', 403, SEM_ACESSO],
    ['P0002 (área ou designação que não existe)', 'P0002', 404, NAO_ENCONTRADA],
    ['23505 (o responsável mudou)', '23505', 409, RESPONSAVEL_ALTERADO],
  ]) {
    test(`recusa do banco ${nome} responde ${status}`, async () => {
      cenario.supabase.responder({ status: 400, corpo: { code: codigo, message: 'texto do banco que não sai na resposta' } });
      await conferirJson(await remover(), status, corpo);
    });
  }

  for (const [nome, retorno] of [
    ['erro 500 do banco', { status: 500, corpo: { code: 'XX000' } }],
    ['erro desconhecido do banco', { status: 400, corpo: { code: '99999' } }],
    ['conexão derrubada', { derrubar: true }],
    ['sucesso com lista vazia', { corpo: [] }],
    ['sucesso sem lista', { corpo: { inesperado: true } }],
  ]) {
    test(`${nome} responde 503 falha_gravacao`, async () => {
      cenario.supabase.responder(retorno);
      await conferirJson(await remover(), 503, FALHA_GRAVACAO);
    });
  }
});
