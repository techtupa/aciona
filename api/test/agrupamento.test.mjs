// ORB-91: contrato das rotas do agrupamento de relatos, com o Supabase falso. Todas são só do síndico do
// condomínio, e quem decide é o banco (42501), numa chamada só.
import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, test } from 'node:test';
import { iniciarCenario } from './apoio/api.mjs';
import {
  CONSULTA_COM_FALHA, FALHA_CONSULTA, FALHA_GRAVACAO, SEM_ACESSO, SESSAO_INVALIDA, SESSAO_RECUSADA, conferirJson, conferirPedido,
} from './apoio/conferir.mjs';

const BASE = '0123456789abcdef0123456789abcdef';
const RELATOS = [
  { numero: 'AC-0040', local: 'Garagem, vaga 12', resumo: 'Água no piso', status: 'registrada', criado_em: '2026-12-08T10:00:00+00:00' },
  { numero: 'AC-0041', local: 'Garagem, rampa', resumo: 'Alagamento', status: 'em_andamento', criado_em: '2026-12-08T11:00:00+00:00' },
];
const SUGESTAO = {
  id: 7, titulo: 'Alagamento na garagem', motivo: 'Dois relatos de água na garagem.', base: BASE,
  criado_em: '2026-12-08T12:00:00+00:00', relatos: RELATOS,
};
const INCIDENTE = { id: 3, titulo: 'Alagamento na garagem', motivo: 'Dois relatos de água na garagem.', criado_em: '2026-12-08T13:00:00+00:00', relatos: RELATOS };
const CONFIRMADO_POR = { usuario_id: '00000000-0000-0000-0000-0000000000a2', nome_completo: 'Sérgio Síndico' };
const NAO_ENCONTRADA = { error: 'nao_encontrada', mensagem: 'Sugestão não encontrada.' };
const ALTERADA = { error: 'sugestao_alterada' };
const CAMPO_CONDOMINIO = { error: 'dados_invalidos', campos: { condominio_id: 'Informe o condomínio.' } };
const CAMPO_BASE = { error: 'dados_invalidos', campos: { base: 'Informe a base da sugestão.' } };

let cenario;
before(async () => { cenario = await iniciarCenario(); });
beforeEach(() => cenario.supabase.limpar());
after(() => cenario.encerrar());

const recusa = (code) => ({ status: 400, corpo: { code, message: 'recusa do banco' } });

describe('GET /condominios/:condominio_id/sugestoes-agrupamento', () => {
  const pedir = (condominio = '1') => cenario.api.pedir(`/condominios/${condominio}/sugestoes-agrupamento`);

  test('devolve as pendentes pela função do banco, num pedido só', async () => {
    cenario.supabase.responder({ corpo: [SUGESTAO] });
    await conferirJson(await pedir(), 200, { condominio_id: 1, sugestoes: [SUGESTAO] });
    assert.equal(cenario.supabase.pedidos.length, 1);
    conferirPedido(cenario.supabase.pedidos[0], 'rpc/sugestoes_pendentes?p_condominio_id=1');
  });

  test('só os campos do contrato saem', async () => {
    cenario.supabase.responder({ corpo: [{ ...SUGESTAO, estado: 'pendente', relatos: [{ ...RELATOS[0], descricao: 'texto todo' }] }] });
    await conferirJson(await pedir(), 200, { condominio_id: 1, sugestoes: [{ ...SUGESTAO, relatos: [RELATOS[0]] }] });
  });

  test('sem pendentes, a lista vem vazia', async () => {
    cenario.supabase.responder({ corpo: [] });
    await conferirJson(await pedir(), 200, { condominio_id: 1, sugestoes: [] });
  });

  for (const condominio of ['abc', '0', '01', '1.5', '1000000000']) {
    test(`condominio_id inválido (${condominio}) responde 400 sem chamar o banco`, async () => {
      await conferirJson(await pedir(condominio), 400, CAMPO_CONDOMINIO);
      assert.equal(cenario.supabase.pedidos.length, 0);
    });
  }

  test('quem não é síndico do condomínio (42501) responde 403', async () => {
    cenario.supabase.responder(recusa('42501'));
    await conferirJson(await pedir(), 403, SEM_ACESSO);
  });

  for (const [nome, retorno] of CONSULTA_COM_FALHA.filter(([, r]) => r.corpo?.code !== '42501')) {
    test(`${nome} responde 503`, async () => {
      cenario.supabase.responder(retorno);
      await conferirJson(await pedir(), 503, FALHA_CONSULTA);
    });
  }

  for (const [nome, retorno] of SESSAO_RECUSADA) {
    test(`sessão expirada (${nome}) responde 401`, async () => {
      cenario.supabase.responder(retorno);
      await conferirJson(await pedir(), 401, SESSAO_INVALIDA);
    });
  }
});

describe('POST /condominios/:condominio_id/sugestoes-agrupamento/analisar', () => {
  const pedir = (condominio = '1') => cenario.api.pedir(`/condominios/${condominio}/sugestoes-agrupamento/analisar`, { method: 'POST' });

  test('com a IA desligada, não lê os candidatos: responde 200 com analisada false e as pendentes', async () => {
    cenario.supabase.responder({ corpo: [SUGESTAO] });
    await conferirJson(await pedir(), 200, { analisada: false, sugestoes: [SUGESTAO] });
    assert.equal(cenario.supabase.pedidos.length, 1);
    conferirPedido(cenario.supabase.pedidos[0], 'rpc/sugestoes_pendentes?p_condominio_id=1');
  });

  test('não precisa de corpo, e o corpo enviado é ignorado', async () => {
    cenario.supabase.responder({ corpo: [] });
    const resposta = await cenario.api.pedir('/condominios/1/sugestoes-agrupamento/analisar', {
      method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: 'qualquer coisa',
    });
    await conferirJson(resposta, 200, { analisada: false, sugestoes: [] });
  });

  test('condominio_id inválido responde 400 sem chamar o banco', async () => {
    await conferirJson(await pedir('abc'), 400, CAMPO_CONDOMINIO);
    assert.equal(cenario.supabase.pedidos.length, 0);
  });

  test('quem não é síndico do condomínio (42501) responde 403', async () => {
    cenario.supabase.responder(recusa('42501'));
    await conferirJson(await pedir(), 403, SEM_ACESSO);
  });

  test('falha do banco responde 503', async () => {
    cenario.supabase.responder({ derrubar: true });
    await conferirJson(await pedir(), 503, FALHA_CONSULTA);
  });
});

for (const [acao, funcao, sucessoDoBanco, sucesso] of [
  ['confirmacao', 'confirmar_sugestao_agrupamento',
    [{ alterado: true, incidente: INCIDENTE }], { alterado: true, incidente: INCIDENTE }],
  ['rejeicao', 'rejeitar_sugestao_agrupamento',
    [{ id: 7, estado: 'rejeitada', alterado: true }], { id: 7, estado: 'rejeitada', alterado: true }],
]) {
  describe(`POST /condominios/:condominio_id/sugestoes-agrupamento/:sugestao_id/${acao}`, () => {
    const pedir = (corpo = { base: BASE }, { condominio = '1', sugestao = '7', tipo = 'application/json' } = {}) =>
      cenario.api.pedir(`/condominios/${condominio}/sugestoes-agrupamento/${sugestao}/${acao}`, {
        method: 'POST', headers: { 'Content-Type': tipo }, body: typeof corpo === 'string' ? corpo : JSON.stringify(corpo),
      });

    test('grava pela função do banco, num pedido só, com a base', async () => {
      cenario.supabase.responder({ corpo: sucessoDoBanco });
      await conferirJson(await pedir(), 200, sucesso);
      assert.equal(cenario.supabase.pedidos.length, 1);
      conferirPedido(cenario.supabase.pedidos[0], `rpc/${funcao}`, { metodo: 'POST' });
      assert.deepEqual(JSON.parse(cenario.supabase.pedidos[0].corpo), { p_condominio_id: 1, p_sugestao_id: 7, p_base: BASE });
    });

    test('repetir com a mesma base responde 200 com alterado false', async () => {
      const repetido = sucessoDoBanco.map((linha) => ({ ...linha, alterado: false }));
      cenario.supabase.responder({ corpo: repetido });
      await conferirJson(await pedir(), 200, { ...sucesso, alterado: false });
    });

    for (const [nome, corpo] of [['sem base', {}], ['base vazia', { base: '' }], ['base fora do formato', { base: 'x' }], ['corpo null', 'null']]) {
      test(`${nome} responde 400 sem chamar o banco`, async () => {
        await conferirJson(await pedir(corpo), 400, CAMPO_BASE);
        assert.equal(cenario.supabase.pedidos.length, 0);
      });
    }

    test('corpo que não é JSON responde 400, e outro Content-Type responde 415', async () => {
      await conferirJson(await pedir('{'), 400, { error: 'json_invalido', mensagem: 'O corpo do pedido não é um JSON válido.' });
      await conferirJson(await pedir('base=x', { tipo: 'text/plain' }), 415,
        { error: 'tipo_nao_suportado', mensagem: 'Envie os dados em JSON.' });
      assert.equal(cenario.supabase.pedidos.length, 0);
    });

    test('condominio_id inválido responde 400 sem chamar o banco', async () => {
      await conferirJson(await pedir(undefined, { condominio: 'abc' }), 400, CAMPO_CONDOMINIO);
      assert.equal(cenario.supabase.pedidos.length, 0);
    });

    for (const sugestao of ['abc', '0', '1.5']) {
      test(`sugestão fora do formato (${sugestao}) responde 404 sem chamar o banco`, async () => {
        await conferirJson(await pedir(undefined, { sugestao }), 404, NAO_ENCONTRADA);
        assert.equal(cenario.supabase.pedidos.length, 0);
      });
    }

    for (const [nome, code, status, corpo] of [
      ['quem não é síndico do condomínio', '42501', 403, SEM_ACESSO],
      ['sugestão de outro condomínio ou que não existe', 'P0002', 404, NAO_ENCONTRADA],
      ['base diferente ou sugestão já decidida de outro jeito', '23505', 409, ALTERADA],
      ['base recusada pelo banco', '22023', 400, CAMPO_BASE],
      ['erro desconhecido do banco', 'XX000', 503, FALHA_GRAVACAO],
    ]) {
      test(`${nome} (${code}) responde ${status}, sem reler o estado`, async () => {
        cenario.supabase.responder(recusa(code));
        await conferirJson(await pedir(), status, corpo);
        assert.equal(cenario.supabase.pedidos.length, 1);
      });
    }

    for (const [nome, retorno] of [['falha de rede', { derrubar: true }], ['sucesso sem a linha', { corpo: [] }]]) {
      test(`${nome} responde 503 falha_gravacao`, async () => {
        cenario.supabase.responder(retorno);
        await conferirJson(await pedir(), 503, FALHA_GRAVACAO);
      });
    }

    for (const [nome, retorno] of SESSAO_RECUSADA) {
      test(`sessão expirada (${nome}) responde 401`, async () => {
        cenario.supabase.responder(retorno);
        await conferirJson(await pedir(), 401, SESSAO_INVALIDA);
      });
    }
  });
}

describe('GET /condominios/:condominio_id/incidentes', () => {
  const pedir = (condominio = '1') => cenario.api.pedir(`/condominios/${condominio}/incidentes`);

  test('devolve os incidentes ativos pela função do banco, com quem confirmou', async () => {
    cenario.supabase.responder({
      corpo: [{ ...INCIDENTE, confirmado_por: CONFIRMADO_POR }, { ...INCIDENTE, id: 2, confirmado_por: null }],
    });
    await conferirJson(await pedir(), 200, {
      condominio_id: 1,
      incidentes: [
        { id: 3, titulo: INCIDENTE.titulo, motivo: INCIDENTE.motivo, criado_em: INCIDENTE.criado_em, confirmado_por: CONFIRMADO_POR, relatos: RELATOS },
        { id: 2, titulo: INCIDENTE.titulo, motivo: INCIDENTE.motivo, criado_em: INCIDENTE.criado_em, confirmado_por: null, relatos: RELATOS },
      ],
    });
    assert.equal(cenario.supabase.pedidos.length, 1);
    conferirPedido(cenario.supabase.pedidos[0], 'rpc/incidentes_ativos?p_condominio_id=1');
  });

  test('sem telefone nem e-mail de quem confirmou', async () => {
    cenario.supabase.responder({
      corpo: [{ ...INCIDENTE, confirmado_por: { ...CONFIRMADO_POR, telefone: '11 90000-0000', email: 'x@teste.local' } }],
    });
    const texto = await (await pedir()).text();
    assert.equal(texto.includes('telefone'), false);
    assert.equal(texto.includes('email'), false);
  });

  test('condominio_id inválido responde 400 sem chamar o banco', async () => {
    await conferirJson(await pedir('0'), 400, CAMPO_CONDOMINIO);
    assert.equal(cenario.supabase.pedidos.length, 0);
  });

  test('quem não é síndico do condomínio (42501) responde 403', async () => {
    cenario.supabase.responder(recusa('42501'));
    await conferirJson(await pedir(), 403, SEM_ACESSO);
  });

  test('falha do banco responde 503', async () => {
    cenario.supabase.responder({ status: 500, corpo: { code: 'XX000' } });
    await conferirJson(await pedir(), 503, FALHA_CONSULTA);
  });
});
