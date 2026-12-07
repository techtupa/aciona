// ORB-116: contrato de GET e PUT /ocorrencias/{numero}/encaminhamento.
import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, test } from 'node:test';
import { iniciarCenario } from './apoio/api.mjs';
import {
  CONSULTA_COM_FALHA, FALHA_CONSULTA, FALHA_GRAVACAO, SEM_ACESSO, SESSAO_INVALIDA, SESSAO_RECUSADA,
  conferirJson, conferirPedido,
} from './apoio/conferir.mjs';

const OCORRENCIA = 'fila_ocorrencias?select=numero,condominio_id,status,categoria,'
  + 'classificacao,categoria_slug,sugestao_slug,sugestao_nome,sugestao_motivo&id=eq.42';
const VINCULO = 'vinculos?select=papel&condominio_id=eq.1';
const ENCAMINHAMENTO = 'rpc/encaminhamento_da_ocorrencia?p_id=42';
const GRAVACAO = 'rpc/encaminhar_ocorrencia';
const PESSOA = '00000000-0000-0000-0000-0000000000a7';
const NAO_ENCONTRADA = { error: 'nao_encontrada', mensagem: 'Ocorrência não encontrada.' };

const linha = {
  numero: 'AC-0042', condominio_id: 1, status: 'registrada', categoria: 'Elétrica e iluminação',
  classificacao: 'confirmada', categoria_slug: 'eletrica', sugestao_slug: 'eletrica',
  sugestao_nome: 'Elétrica e iluminação', sugestao_motivo: 'Lâmpada apagada.',
};
const classificacao = {
  estado: 'confirmada',
  sugestao: { slug: 'eletrica', nome: 'Elétrica e iluminação', motivo: 'Lâmpada apagada.' },
  categoria: { slug: 'eletrica', nome: 'Elétrica e iluminação' },
};
const responsavel = { usuario_id: PESSOA, nome_completo: 'Paulo Prestador' };
const encaminhamento = {
  autor: { usuario_id: '00000000-0000-0000-0000-0000000000a2', nome_completo: 'Sérgio Síndico' },
  criado_em: '2026-12-07T06:00:00+00:00',
};

const ocorrencia = { corpo: [linha] };
const sindico = { corpo: [{ papel: 'sindico' }] };
const gravado = (extra = {}) => ({
  corpo: [{ numero: 'AC-0042', status: 'em_andamento', responsavel, encaminhamento, alterado: true, ...extra }],
});

let cenario;
before(async () => { cenario = await iniciarCenario(); });
beforeEach(() => cenario.supabase.limpar());
after(() => cenario.encerrar());

const consultar = (numero = 'AC-0042') => cenario.api.pedir(`/ocorrencias/${numero}/encaminhamento`);
const gravar = (corpo = { acao: 'assumir' }, { numero = 'AC-0042', tipo = 'application/json' } = {}) => cenario.api.pedir(
  `/ocorrencias/${numero}/encaminhamento`,
  { method: 'PUT', headers: { 'Content-Type': tipo }, body: typeof corpo === 'string' ? corpo : JSON.stringify(corpo) });

describe('GET /ocorrencias/:numero/encaminhamento', () => {
  test('devolve o status, a classificação, o responsável e o encaminhamento, sem o condomínio', async () => {
    cenario.supabase.responder(ocorrencia, sindico, { corpo: [{ responsavel, encaminhamento }] });
    await conferirJson(await consultar(), 200, {
      numero: 'AC-0042', status: 'registrada', classificacao, responsavel, encaminhamento,
    });
    assert.equal(cenario.supabase.pedidos.length, 3);
    conferirPedido(cenario.supabase.pedidos[0], OCORRENCIA);
    conferirPedido(cenario.supabase.pedidos[1], VINCULO);
    conferirPedido(cenario.supabase.pedidos[2], ENCAMINHAMENTO);
  });

  test('sem encaminhamento, responsavel e encaminhamento vêm nulos', async () => {
    cenario.supabase.responder(ocorrencia, sindico, { corpo: [] });
    await conferirJson(await consultar(), 200, {
      numero: 'AC-0042', status: 'registrada', classificacao, responsavel: null, encaminhamento: null,
    });
  });

  test('número fora do formato responde 404 sem consultar o banco', async () => {
    await conferirJson(await consultar('AC-42'), 404, NAO_ENCONTRADA);
    assert.equal(cenario.supabase.pedidos.length, 0);
  });

  test('número que a pessoa não enxerga responde 404', async () => {
    cenario.supabase.responder({ corpo: [] });
    await conferirJson(await consultar(), 404, NAO_ENCONTRADA);
    assert.equal(cenario.supabase.pedidos.length, 1);
  });

  for (const [nome, vinculo] of [['morador que registrou', [{ papel: 'morador' }]], ['sem vínculo', []]]) {
    test(`${nome}: enxerga, mas não é síndico, responde 403`, async () => {
      cenario.supabase.responder(ocorrencia, { corpo: vinculo });
      await conferirJson(await consultar(), 403, SEM_ACESSO);
      assert.equal(cenario.supabase.pedidos.length, 2);
    });
  }

  for (const [consulta, antes] of [['da ocorrência', []], ['do vínculo', [ocorrencia]], ['do encaminhamento', [ocorrencia, sindico]]]) {
    for (const [nome, retorno] of CONSULTA_COM_FALHA) {
      test(`${nome} na consulta ${consulta} responde 503 falha_consulta`, async () => {
        cenario.supabase.responder(...antes, retorno);
        await conferirJson(await consultar(), 503, FALHA_CONSULTA);
      });
    }
    for (const [nome, retorno] of SESSAO_RECUSADA) {
      test(`sessão expirada na consulta ${consulta} (${nome}) responde 401`, async () => {
        cenario.supabase.responder(...antes, retorno);
        await conferirJson(await consultar(), 401, SESSAO_INVALIDA);
      });
    }
  }
});

describe('PUT /ocorrencias/:numero/encaminhamento', () => {
  const pedidoDeGravacao = () => JSON.parse(cenario.supabase.pedidos[2].corpo);

  test('assumir grava sem usuário (o banco usa o token) e devolve o do GET mais alterado', async () => {
    cenario.supabase.responder(ocorrencia, sindico, gravado());
    await conferirJson(await gravar(), 200, {
      numero: 'AC-0042', status: 'em_andamento', classificacao, responsavel, encaminhamento, alterado: true,
    });
    assert.equal(cenario.supabase.pedidos.length, 3);
    conferirPedido(cenario.supabase.pedidos[0], OCORRENCIA);
    conferirPedido(cenario.supabase.pedidos[1], VINCULO);
    conferirPedido(cenario.supabase.pedidos[2], GRAVACAO, { metodo: 'POST' });
    assert.deepEqual(pedidoDeGravacao(), { p_numero: 'AC-0042', p_usuario_id: null });
  });

  test('um autor enviado no corpo é ignorado: o autor vem do token', async () => {
    cenario.supabase.responder(ocorrencia, sindico, gravado());
    await gravar({ acao: 'assumir', autor: PESSOA, autor_id: PESSOA });
    assert.deepEqual(pedidoDeGravacao(), { p_numero: 'AC-0042', p_usuario_id: null });
  });

  test('delegar grava a pessoa escolhida, em minúsculas', async () => {
    cenario.supabase.responder(ocorrencia, sindico, gravado());
    await gravar({ acao: 'delegar', usuario_id: PESSOA.toUpperCase() });
    assert.deepEqual(pedidoDeGravacao(), { p_numero: 'AC-0042', p_usuario_id: PESSOA });
  });

  test('repetir o mesmo pedido devolve 200 com alterado false', async () => {
    cenario.supabase.responder(ocorrencia, sindico, gravado({ alterado: false }));
    await conferirJson(await gravar(), 200, {
      numero: 'AC-0042', status: 'em_andamento', classificacao, responsavel, encaminhamento, alterado: false,
    });
  });

  const ACAO = { acao: 'Use assumir ou delegar.' };
  const USUARIO = { usuario_id: 'Informe a pessoa responsável.' };
  const COM_PESSOA = { usuario_id: 'Não informe a pessoa ao assumir.' };
  for (const [nome, corpo, campos] of [
    ['sem acao', {}, ACAO],
    ['acao desconhecida', { acao: 'agendar' }, ACAO],
    ['corpo null', 'null', ACAO],
    ['corpo em lista', ['assumir'], ACAO],
    ['assumir com usuario_id', { acao: 'assumir', usuario_id: PESSOA }, COM_PESSOA],
    ['assumir com usuario_id nulo', { acao: 'assumir', usuario_id: null }, COM_PESSOA],
    ['delegar sem usuario_id', { acao: 'delegar' }, USUARIO],
    ['delegar com usuario_id que não é uuid', { acao: 'delegar', usuario_id: 'paulo' }, USUARIO],
    ['delegar com usuario_id numérico', { acao: 'delegar', usuario_id: 7 }, USUARIO],
  ]) {
    test(`${nome} responde 400 sem consultar o banco`, async () => {
      await conferirJson(await gravar(corpo), 400, { error: 'dados_invalidos', campos });
      assert.equal(cenario.supabase.pedidos.length, 0);
    });
  }

  test('corpo que não é JSON responde 400, e outro Content-Type responde 415', async () => {
    await conferirJson(await gravar('{'), 400, { error: 'json_invalido', mensagem: 'O corpo do pedido não é um JSON válido.' });
    await conferirJson(await gravar('acao=assumir', { tipo: 'text/plain' }), 415,
      { error: 'tipo_nao_suportado', mensagem: 'Envie os dados em JSON.' });
    assert.equal(cenario.supabase.pedidos.length, 0);
  });

  test('número fora do formato responde 404 sem consultar o banco', async () => {
    await conferirJson(await gravar({ acao: 'assumir' }, { numero: 'ac-0042' }), 404, NAO_ENCONTRADA);
    assert.equal(cenario.supabase.pedidos.length, 0);
  });

  test('número que a pessoa não enxerga responde 404 sem gravar', async () => {
    cenario.supabase.responder({ corpo: [] });
    await conferirJson(await gravar(), 404, NAO_ENCONTRADA);
    assert.equal(cenario.supabase.pedidos.length, 1);
  });

  test('quem enxerga e não é síndico responde 403 sem gravar', async () => {
    cenario.supabase.responder(ocorrencia, { corpo: [{ papel: 'morador' }] });
    await conferirJson(await gravar(), 403, SEM_ACESSO);
    assert.equal(cenario.supabase.pedidos.length, 2);
  });

  for (const [nome, status, code, esperado, corpo] of [
    ['outro responsável ou resolvida (23505)', 409, '23505', 409, { error: 'responsavel_alterado' }],
    ['pessoa inelegível (22023)', 400, '22023', 400,
      { error: 'dados_invalidos', campos: { usuario_id: 'Escolha uma pessoa elegível neste condomínio.' } }],
    ['conta bloqueada depois da leitura (42501)', 403, '42501', 403, SEM_ACESSO],
    ['ocorrência apagada depois da leitura (P0002)', 400, 'P0002', 404, NAO_ENCONTRADA],
    ['erro desconhecido do banco', 500, 'XX000', 503, FALHA_GRAVACAO],
  ]) {
    test(`${nome} responde ${esperado}, sem reler o estado`, async () => {
      cenario.supabase.responder(ocorrencia, sindico, { status, corpo: { code, message: 'recusa do banco' } });
      await conferirJson(await gravar({ acao: 'delegar', usuario_id: PESSOA }), esperado, corpo);
      assert.equal(cenario.supabase.pedidos.length, 3);
    });
  }

  for (const [consulta, antes] of [['da ocorrência', []], ['do vínculo', [ocorrencia]]]) {
    test(`falha de rede na leitura ${consulta} responde 503 falha_consulta`, async () => {
      cenario.supabase.responder(...antes, { derrubar: true });
      await conferirJson(await gravar(), 503, FALHA_CONSULTA);
      assert.equal(cenario.supabase.pedidos.length, antes.length + 1);
    });
  }

  for (const [nome, retorno] of [['falha de rede', { derrubar: true }], ['sucesso sem a linha esperada', { corpo: [] }]]) {
    test(`${nome} na gravação responde 503 falha_gravacao`, async () => {
      cenario.supabase.responder(ocorrencia, sindico, retorno);
      await conferirJson(await gravar(), 503, FALHA_GRAVACAO);
    });
  }

  test('sessão expirada na gravação responde 401', async () => {
    cenario.supabase.responder(ocorrencia, sindico, SESSAO_RECUSADA[0][1]);
    await conferirJson(await gravar(), 401, SESSAO_INVALIDA);
  });
});
