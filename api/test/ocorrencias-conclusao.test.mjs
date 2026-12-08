// ORB-133: contrato do POST /ocorrencias/{numero}/conclusao, com o Supabase falso.
import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, test } from 'node:test';
import { iniciarCenario } from './apoio/api.mjs';
import {
  FALHA_GRAVACAO, SEM_ACESSO, SESSAO_INVALIDA, SESSAO_RECUSADA, conferirJson, conferirPedido,
} from './apoio/conferir.mjs';

const GRAVACAO = 'rpc/concluir_ocorrencia';
const NAO_ENCONTRADA = { error: 'nao_encontrada', mensagem: 'Ocorrência não encontrada.' };
const SINDICO = { usuario_id: '00000000-0000-0000-0000-0000000000a2', nome_completo: 'Sérgio Síndico' };
const conclusao = { nota: 'Lâmpada trocada.', autor: SINDICO, criado_em: '2026-12-08T19:00:00.123+00:00' };
const historico = [
  { tipo: 'registro', autor: { usuario_id: '00000000-0000-0000-0000-0000000000a1', nome_completo: 'Marina Moradora' },
    criado_em: '2026-12-08T10:00:00+00:00' },
  { tipo: 'encaminhamento', autor: SINDICO,
    responsavel: { usuario_id: '00000000-0000-0000-0000-0000000000a7', nome_completo: 'Paulo Prestador' },
    criado_em: '2026-12-08T11:00:00+00:00' },
  { tipo: 'conclusao', ...conclusao },
];
const gravado = (extra = {}) => ({
  corpo: [{ numero: 'AC-0042', status: 'resolvida', conclusao, historico, alterado: true, ...extra }],
});

let cenario;
before(async () => { cenario = await iniciarCenario(); });
beforeEach(() => cenario.supabase.limpar());
after(() => cenario.encerrar());

const concluir = (corpo = { nota: 'Lâmpada trocada.' }, { numero = 'AC-0042', tipo = 'application/json' } = {}) =>
  cenario.api.pedir(`/ocorrencias/${numero}/conclusao`, {
    method: 'POST', headers: { 'Content-Type': tipo }, body: typeof corpo === 'string' ? corpo : JSON.stringify(corpo),
  });
const pedidoDeGravacao = () => JSON.parse(cenario.supabase.pedidos[0].corpo);

describe('POST /ocorrencias/:numero/conclusao', () => {
  test('grava pelo banco, num pedido só, e devolve a conclusão, o histórico e alterado', async () => {
    cenario.supabase.responder(gravado());
    await conferirJson(await concluir(), 200, {
      numero: 'AC-0042', status: 'resolvida', conclusao, historico, alterado: true,
    });
    assert.equal(cenario.supabase.pedidos.length, 1);
    conferirPedido(cenario.supabase.pedidos[0], GRAVACAO, { metodo: 'POST' });
    assert.deepEqual(pedidoDeGravacao(), { p_numero: 'AC-0042', p_nota: 'Lâmpada trocada.' });
  });

  test('a nota vai sem os espaços das pontas, e o autor do corpo é ignorado', async () => {
    cenario.supabase.responder(gravado());
    await concluir({ nota: '  Lâmpada trocada.\n', autor_id: SINDICO.usuario_id });
    assert.deepEqual(pedidoDeGravacao(), { p_numero: 'AC-0042', p_nota: 'Lâmpada trocada.' });
  });

  test('a mesma pessoa com a mesma nota responde 200 com alterado false', async () => {
    cenario.supabase.responder(gravado({ alterado: false }));
    await conferirJson(await concluir(), 200, {
      numero: 'AC-0042', status: 'resolvida', conclusao, historico, alterado: false,
    });
  });

  test('o responsável que não é síndico recebe historico null', async () => {
    cenario.supabase.responder(gravado({ historico: null }));
    await conferirJson(await concluir(), 200, {
      numero: 'AC-0042', status: 'resolvida', conclusao, historico: null, alterado: true,
    });
  });

  const VAZIA = { nota: 'Descreva o que foi feito.' };
  const LONGA = { nota: 'Use no máximo 1000 caracteres.' };
  for (const [nome, corpo, campos] of [
    ['sem nota', {}, VAZIA],
    ['corpo null', 'null', VAZIA],
    ['corpo em lista', ['Lâmpada trocada.'], VAZIA],
    ['nota que não é texto', { nota: 7 }, VAZIA],
    ['nota vazia', { nota: '' }, VAZIA],
    ['nota só com espaços', { nota: '   \n ' }, VAZIA],
    ['nota com 1001 caracteres', { nota: 'a'.repeat(1001) }, LONGA],
  ]) {
    test(`${nome} responde 400 sem chamar o banco`, async () => {
      await conferirJson(await concluir(corpo), 400, { error: 'dados_invalidos', campos });
      assert.equal(cenario.supabase.pedidos.length, 0);
    });
  }

  test('corpo que não é JSON responde 400, e outro Content-Type responde 415', async () => {
    await conferirJson(await concluir('{'), 400, { error: 'json_invalido', mensagem: 'O corpo do pedido não é um JSON válido.' });
    await conferirJson(await concluir('nota=ok', { tipo: 'text/plain' }), 415,
      { error: 'tipo_nao_suportado', mensagem: 'Envie os dados em JSON.' });
    assert.equal(cenario.supabase.pedidos.length, 0);
  });

  for (const numero of ['1', 'AC-42', 'ac-0042', 'AC-0000']) {
    test(`número malformado (${numero}) responde 404 sem chamar o banco`, async () => {
      await conferirJson(await concluir(undefined, { numero }), 404, NAO_ENCONTRADA);
      assert.equal(cenario.supabase.pedidos.length, 0);
    });
  }

  for (const [nome, status, code, mensagem, esperado, corpo] of [
    ['não encontrada, outro condomínio, sem atribuição, sem vínculo ou bloqueada (P0002)', 400, 'P0002',
      'Ocorrência AC-0042 não encontrada.', 404, NAO_ENCONTRADA],
    ['quem registrou, sem ser síndico nem responsável (42501)', 403, '42501',
      'Só o síndico ou o responsável concluem a ocorrência.', 403, SEM_ACESSO],
    ['já concluída por outra pessoa, com outra nota ou resolvida antiga (23505)', 409, '23505',
      'Esta ocorrência já foi concluída. Atualize e tente de novo.', 409, { error: 'ocorrencia_concluida' }],
    ['nota recusada pelo banco (22023)', 400, '22023', 'Use no máximo 1000 caracteres.', 400,
      { error: 'dados_invalidos', campos: LONGA }],
    ['erro desconhecido do banco', 500, 'XX000', 'erro interno', 503, FALHA_GRAVACAO],
  ]) {
    test(`${nome} responde ${esperado}, sem reler o estado`, async () => {
      cenario.supabase.responder({ status, corpo: { code, message: mensagem } });
      await conferirJson(await concluir(), esperado, corpo);
      assert.equal(cenario.supabase.pedidos.length, 1);
    });
  }

  for (const [nome, retorno] of [['falha de rede', { derrubar: true }], ['sucesso sem a linha esperada', { corpo: [] }]]) {
    test(`${nome} na gravação responde 503 falha_gravacao`, async () => {
      cenario.supabase.responder(retorno);
      await conferirJson(await concluir(), 503, FALHA_GRAVACAO);
    });
  }

  for (const [nome, retorno] of SESSAO_RECUSADA) {
    test(`sessão expirada na gravação (${nome}) responde 401`, async () => {
      cenario.supabase.responder(retorno);
      await conferirJson(await concluir(), 401, SESSAO_INVALIDA);
    });
  }

  test('sem token responde 401 sem chamar o banco', async () => {
    const resposta = await cenario.api.pedir('/ocorrencias/AC-0042/conclusao', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"nota":"Ok."}', token: null,
    });
    await conferirJson(resposta, 401, { error: 'nao_autenticado', mensagem: 'Entre na sua conta.' });
    assert.equal(cenario.supabase.pedidos.length, 0);
  });

  test('outros métodos respondem 405', async () => {
    const resposta = await cenario.api.pedir('/ocorrencias/AC-0042/conclusao');
    assert.equal(resposta.status, 405);
  });
});
