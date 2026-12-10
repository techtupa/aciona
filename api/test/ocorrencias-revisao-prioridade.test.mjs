// ORB-135: contrato HTTP do PATCH /ocorrencias/{numero}/prioridade, com Supabase falso.
import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, test } from 'node:test';
import { iniciarCenario } from './apoio/api.mjs';
import {
  FALHA_GRAVACAO, SEM_ACESSO, SESSAO_INVALIDA, SESSAO_RECUSADA, conferirJson, conferirPedido,
} from './apoio/conferir.mjs';

const GRAVACAO = 'rpc/revisar_prioridade';
const NAO_ENCONTRADA = { error: 'nao_encontrada', mensagem: 'Ocorrência não encontrada.' };
const SINDICO = { usuario_id: '00000000-0000-0000-0000-0000000000a2', nome_completo: 'Sérgio Síndico' };
const DECISAO = {
  nivel: 'alta',
  nome: 'Alta',
  justificativa: 'Água avançando pelo corredor.',
  autor: SINDICO,
  criado_em: '2026-12-10T10:00:00.123+00:00',
};
const HISTORICO = [
  { tipo: 'registro', autor: { usuario_id: '00000000-0000-0000-0000-0000000000a1', nome_completo: 'Marina Moradora' },
    criado_em: '2026-12-10T08:00:00+00:00' },
  {
    tipo: 'prioridade',
    prioridade_anterior: { nivel: 'media', nome: 'Média' },
    prioridade_nova: { nivel: 'alta', nome: 'Alta' },
    justificativa: 'Água avançando pelo corredor.',
    autor: SINDICO,
    criado_em: '2026-12-10T10:00:00.123+00:00',
  },
];
const GRAVADO = (extra = {}) => ({
  corpo: [{
    numero: 'AC-0042',
    alterado: true,
    sugestao_prioridade: 'media',
    prioridade_motivo: 'Vazamento no corredor.',
    prioridade_desatualizada: false,
    prioridade_vigente: 'alta',
    prioridade_origem: 'sindico',
    decisao: DECISAO,
    versao: 47,
    historico: HISTORICO,
    ...extra,
  }],
});

let cenario;
before(async () => { cenario = await iniciarCenario(); });
beforeEach(() => cenario.supabase.limpar());
after(() => cenario.encerrar());

const revisar = (
  corpo = { nivel: 'alta', justificativa: 'Água avançando pelo corredor.', versao: null },
  { numero = 'AC-0042', tipo = 'application/json' } = {},
) => cenario.api.pedir(`/ocorrencias/${numero}/prioridade`, {
  method: 'PATCH',
  headers: { 'Content-Type': tipo },
  body: typeof corpo === 'string' ? corpo : JSON.stringify(corpo),
});
const pedidoDeGravacao = () => JSON.parse(cenario.supabase.pedidos[0].corpo);

describe('PATCH /ocorrencias/:numero/prioridade', () => {
  test('grava pelo banco numa chamada só e devolve alterado, prioridade e historico', async () => {
    cenario.supabase.responder(GRAVADO());
    await conferirJson(await revisar(), 200, {
      numero: 'AC-0042',
      alterado: true,
      prioridade: {
        sugestao: { estado: 'sugerida', nivel: 'media', nome: 'Média', motivo: 'Vazamento no corredor.' },
        vigente: { nivel: 'alta', nome: 'Alta' },
        origem: 'sindico',
        decisao: DECISAO,
        versao: 47,
      },
      historico: HISTORICO,
    });
    assert.equal(cenario.supabase.pedidos.length, 1);
    conferirPedido(cenario.supabase.pedidos[0], GRAVACAO, { metodo: 'POST' });
    assert.deepEqual(pedidoDeGravacao(), {
      p_numero: 'AC-0042',
      p_nivel: 'alta',
      p_justificativa: 'Água avançando pelo corredor.',
      p_versao: null,
    });
  });

  test('apara justificativa, envia versao numérica e devolve alterado false quando aplicável', async () => {
    cenario.supabase.responder(GRAVADO({ alterado: false }));
    await conferirJson(
      await revisar({ nivel: 'alta', justificativa: '  Água avançando pelo corredor.\n', versao: 47, autor_id: SINDICO.usuario_id }),
      200,
      {
        numero: 'AC-0042',
        alterado: false,
        prioridade: {
          sugestao: { estado: 'sugerida', nivel: 'media', nome: 'Média', motivo: 'Vazamento no corredor.' },
          vigente: { nivel: 'alta', nome: 'Alta' },
          origem: 'sindico',
          decisao: DECISAO,
          versao: 47,
        },
        historico: HISTORICO,
      },
    );
    assert.deepEqual(pedidoDeGravacao(), {
      p_numero: 'AC-0042',
      p_nivel: 'alta',
      p_justificativa: 'Água avançando pelo corredor.',
      p_versao: 47,
    });
  });

  const NIVEL = 'Escolha uma prioridade válida.';
  const VAZIA = 'Informe a justificativa.';
  const LONGA = 'Use no máximo 1000 caracteres.';
  const VERSAO = 'Informe a versão atual da prioridade, ou null se ainda não houve decisão.';
  for (const [nome, corpo, campos] of [
    ['corpo null', 'null', { nivel: NIVEL, justificativa: VAZIA, versao: VERSAO }],
    ['corpo em lista', ['alta'], { nivel: NIVEL, justificativa: VAZIA, versao: VERSAO }],
    ['sem versao', { nivel: 'alta', justificativa: 'Ok.' }, { versao: VERSAO }],
    ['nível inválido', { nivel: 'revisao_humana', justificativa: 'Ok.', versao: null }, { nivel: NIVEL }],
    ['justificativa vazia', { nivel: 'alta', justificativa: '   ', versao: null }, { justificativa: VAZIA }],
    ['justificativa longa', { nivel: 'alta', justificativa: 'a'.repeat(1001), versao: null }, { justificativa: LONGA }],
    ['versao zero', { nivel: 'alta', justificativa: 'Ok.', versao: 0 }, { versao: VERSAO }],
  ]) {
    test(`${nome} responde 400 sem chamar o banco`, async () => {
      await conferirJson(await revisar(corpo), 400, { error: 'dados_invalidos', campos });
      assert.equal(cenario.supabase.pedidos.length, 0);
    });
  }

  test('corpo inválido, grande demais ou Content-Type não JSON', async () => {
    await conferirJson(await revisar('{'), 400, { error: 'json_invalido', mensagem: 'O corpo do pedido não é um JSON válido.' });
    await conferirJson(await revisar('nivel=alta', { tipo: 'text/plain' }), 415,
      { error: 'tipo_nao_suportado', mensagem: 'Envie os dados em JSON.' });
    await conferirJson(
      await revisar({ nivel: 'alta', justificativa: 'a'.repeat(17000), versao: null }),
      413,
      { error: 'corpo_grande_demais' },
    );
    assert.equal(cenario.supabase.pedidos.length, 0);
  });

  for (const numero of ['1', 'AC-42', 'ac-0042', 'AC-0000']) {
    test(`número malformado (${numero}) responde 404 sem chamar o banco`, async () => {
      await conferirJson(await revisar(undefined, { numero }), 404, NAO_ENCONTRADA);
      assert.equal(cenario.supabase.pedidos.length, 0);
    });
  }

  for (const [nome, status, code, message, esperado, corpo] of [
    ['não encontrada, outro condomínio, prestador ou bloqueada (P0002)', 400, 'P0002',
      'Ocorrência AC-0042 não encontrada.', 404, NAO_ENCONTRADA],
    ['morador autor sem ser síndico (42501)', 403, '42501',
      'Só o síndico do condomínio revisa a prioridade.', 403, SEM_ACESSO],
    ['versão desatualizada (23505)', 409, '23505',
      'A prioridade foi alterada. Atualize e revise de novo.', 409, { error: 'prioridade_alterada' }],
    ['ocorrência resolvida ou em incidente (55000)', 409, '55000',
      'A prioridade desta ocorrência não pode ser revisada.', 409, { error: 'prioridade_nao_revisavel' }],
    ['recusa 22023 do banco', 400, '22023', LONGA, 400, { error: 'dados_invalidos', campos: { justificativa: LONGA } }],
    ['erro desconhecido do banco', 500, 'XX000', 'erro interno', 503, FALHA_GRAVACAO],
  ]) {
    test(`${nome} responde ${esperado}, sem reler o estado`, async () => {
      cenario.supabase.responder({ status, corpo: { code, message } });
      await conferirJson(await revisar(), esperado, corpo);
      assert.equal(cenario.supabase.pedidos.length, 1);
    });
  }

  for (const [nome, retorno] of [['falha de rede', { derrubar: true }], ['sucesso sem linha esperada', { corpo: [] }]]) {
    test(`${nome} na gravação responde 503 falha_gravacao`, async () => {
      cenario.supabase.responder(retorno);
      await conferirJson(await revisar(), 503, FALHA_GRAVACAO);
    });
  }

  for (const [nome, retorno] of SESSAO_RECUSADA) {
    test(`sessão expirada (${nome}) responde 401`, async () => {
      cenario.supabase.responder(retorno);
      await conferirJson(await revisar(), 401, SESSAO_INVALIDA);
    });
  }

  test('sem token responde 401 sem chamar o banco', async () => {
    const resposta = await cenario.api.pedir('/ocorrencias/AC-0042/prioridade', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: '{"nivel":"alta","justificativa":"Ok.","versao":null}',
      token: null,
    });
    await conferirJson(resposta, 401, { error: 'nao_autenticado', mensagem: 'Entre na sua conta.' });
    assert.equal(cenario.supabase.pedidos.length, 0);
  });

  test('outros métodos respondem 405', async () => {
    const resposta = await cenario.api.pedir('/ocorrencias/AC-0042/prioridade');
    assert.equal(resposta.status, 405);
  });
});
