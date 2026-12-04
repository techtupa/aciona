import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, test } from 'node:test';
import { iniciarCenario } from './apoio/api.mjs';
import {
  ERRO_INTERNO, FALHA_GRAVACAO, SEM_ACESSO, SESSAO_INVALIDA, conferirJson, conferirPedido,
} from './apoio/conferir.mjs';

const ENVIO = {
  condominio_id: 1,
  local: 'Hall da Torre A',
  descricao: 'Lâmpada apagada',
  categoria: 'eletrica',
  id_solicitacao: '3f2b8c1a-9d4e-4f6a-8b2c-1a2b3c4d5e6f',
};

const CAMPOS = {
  condominio_id: 'Informe o condomínio.',
  local: 'Informe o local do problema.',
  descricao: 'Descreva o problema.',
  categoria: 'Tópico inválido.',
  id_solicitacao: 'Identificador de envio ausente ou inválido.',
};

const LIMITE = 16 * 1024;

// Um envio válido cujo corpo tem exatamente o número de bytes pedido.
function corpoCom(bytes) {
  const base = Buffer.byteLength(JSON.stringify({ ...ENVIO, sobra: '' }));
  return JSON.stringify({ ...ENVIO, sobra: 'a'.repeat(bytes - base) });
}

describe('POST /ocorrencias', () => {
  let cenario;
  before(async () => { cenario = await iniciarCenario(); });
  beforeEach(() => cenario.supabase.limpar());
  after(() => cenario.encerrar());

  const enviarCorpo = (body, tipo = 'application/json') => cenario.api.pedir('/ocorrencias', {
    method: 'POST', headers: { 'Content-Type': tipo }, body,
  });
  const enviar = (dados) => enviarCorpo(JSON.stringify(dados));
  const gravado = { corpo: [{ numero: 'AC-0001', ja_existia: false }] };
  const dadosEnviados = () => JSON.parse(cenario.supabase.pedidos[0].corpo);

  test('registro novo responde 201 com o número', async () => {
    cenario.supabase.responder(gravado);
    await conferirJson(await enviar(ENVIO), 201, { numero: 'AC-0001', ja_existia: false });
    assert.equal(cenario.supabase.pedidos.length, 1);
    conferirPedido(cenario.supabase.pedidos[0], 'rpc/registrar_ocorrencia', { metodo: 'POST' });
    assert.equal(cenario.supabase.pedidos[0].cabecalhos['content-type'], 'application/json');
    assert.deepEqual(dadosEnviados(), {
      p_condominio_id: 1,
      p_local: 'Hall da Torre A',
      p_descricao: 'Lâmpada apagada',
      p_categoria: 'eletrica',
      p_origem: 'formulario',
      p_id_solicitacao: ENVIO.id_solicitacao,
    });
  });

  test('reenvio responde 200 com ja_existia', async () => {
    cenario.supabase.responder({ corpo: [{ numero: 'AC-0001', ja_existia: true, outro: 'fora' }] });
    await conferirJson(await enviar(ENVIO), 200, { numero: 'AC-0001', ja_existia: true });
  });

  test('envia os textos sem espaços sobrando, categoria nula e ignora campos extras', async () => {
    cenario.supabase.responder(gravado);
    const { categoria, ...semCategoria } = ENVIO;
    const resposta = await enviar({
      ...semCategoria, local: '  Hall  ', descricao: '\n Vazamento \n', status: 'concluida', origem: 'outra',
    });
    assert.equal(resposta.status, 201);
    assert.deepEqual(dadosEnviados(), {
      p_condominio_id: 1,
      p_local: 'Hall',
      p_descricao: 'Vazamento',
      p_categoria: null,
      p_origem: 'formulario',
      p_id_solicitacao: ENVIO.id_solicitacao,
    });
  });

  for (const [nome, dados] of [
    ['local com 120 caracteres', { local: 'a'.repeat(120) }],
    ['descrição com 2000 caracteres', { descricao: 'a'.repeat(2000) }],
    ['categoria nula', { categoria: null }],
    ['identificador em maiúsculas', { id_solicitacao: ENVIO.id_solicitacao.toUpperCase() }],
  ]) {
    test(`aceita ${nome}`, async () => {
      cenario.supabase.responder(gravado);
      assert.equal((await enviar({ ...ENVIO, ...dados })).status, 201);
    });
  }

  for (const [nome, complementos] of [['nulos', null], ['lista vazia', []]]) {
    test(`aceita complementos ${nome} sem enviar p_complementos`, async () => {
      cenario.supabase.responder(gravado);
      const resposta = await enviar({ ...ENVIO, complementos });
      assert.equal(resposta.status, 201);
      assert.equal('p_complementos' in dadosEnviados(), false);
    });
  }

  test('envia 1 complemento limpo mantendo a descrição intacta', async () => {
    cenario.supabase.responder(gravado);
    const resposta = await enviar({
      ...ENVIO,
      complementos: [{ pergunta: '  Onde?  ', resposta: '  No 2º andar. \n', ordem: 99 }],
    });
    assert.equal(resposta.status, 201);
    assert.deepEqual(dadosEnviados(), {
      p_condominio_id: 1,
      p_local: 'Hall da Torre A',
      p_descricao: 'Lâmpada apagada',
      p_categoria: 'eletrica',
      p_origem: 'formulario',
      p_id_solicitacao: ENVIO.id_solicitacao,
      p_complementos: [{ pergunta: 'Onde?', resposta: 'No 2º andar.' }],
    });
  });

  test('envia 2 complementos nos limites (160 e 500) junto com descrição de 2000 caracteres', async () => {
    cenario.supabase.responder(gravado);
    const descricao = 'd'.repeat(2000);
    const pergunta = 'p'.repeat(160);
    const respostaTexto = 'r'.repeat(500);
    const resposta = await enviar({
      ...ENVIO,
      descricao,
      complementos: [
        { pergunta: ` ${pergunta} `, resposta: ` ${respostaTexto} ` },
        { pergunta: 'Continua agora?', resposta: 'Sim, desde ontem.' },
      ],
    });
    assert.equal(resposta.status, 201);
    assert.deepEqual(dadosEnviados(), {
      p_condominio_id: 1,
      p_local: 'Hall da Torre A',
      p_descricao: descricao,
      p_categoria: 'eletrica',
      p_origem: 'formulario',
      p_id_solicitacao: ENVIO.id_solicitacao,
      p_complementos: [
        { pergunta, resposta: respostaTexto },
        { pergunta: 'Continua agora?', resposta: 'Sim, desde ontem.' },
      ],
    });
  });

  test('aceita Content-Type com charset', async () => {
    cenario.supabase.responder(gravado);
    const resposta = await enviarCorpo(JSON.stringify(ENVIO), 'application/json; charset=utf-8');
    assert.equal(resposta.status, 201);
  });

  for (const tipo of ['text/plain', 'application/x-www-form-urlencoded', '']) {
    test(`Content-Type "${tipo}" responde 415`, async () => {
      await conferirJson(await enviarCorpo(JSON.stringify(ENVIO), tipo), 415, {
        error: 'tipo_nao_suportado', mensagem: 'Envie os dados em JSON.',
      });
      assert.equal(cenario.supabase.pedidos.length, 0);
    });
  }

  test('aceita corpo de exatamente 16 KB', async () => {
    cenario.supabase.responder(gravado);
    assert.equal((await enviarCorpo(corpoCom(LIMITE))).status, 201);
  });

  test('corpo acima de 16 KB responde 413', async () => {
    await conferirJson(await enviarCorpo(corpoCom(LIMITE + 1)), 413, { error: 'corpo_grande_demais' });
    assert.equal(cenario.supabase.pedidos.length, 0);
  });

  for (const [nome, corpo] of [['quebrado', '{ isso não é json'], ['vazio', '']]) {
    test(`JSON ${nome} responde 400`, async () => {
      await conferirJson(await enviarCorpo(corpo), 400, {
        error: 'json_invalido', mensagem: 'O corpo do pedido não é um JSON válido.',
      });
      assert.equal(cenario.supabase.pedidos.length, 0);
    });
  }

  const casos = [
    ['condominio_id', 'ausente', undefined],
    ['condominio_id', 'em texto', '1'],
    ['condominio_id', 'zero', 0],
    ['condominio_id', 'negativo', -1],
    ['condominio_id', 'fracionado', 1.5],
    ['local', 'ausente', undefined],
    ['local', 'em branco', '   '],
    ['local', 'que não é texto', 10],
    ['local', 'com 121 caracteres', 'a'.repeat(121), 'Use no máximo 120 caracteres.'],
    ['descricao', 'ausente', undefined],
    ['descricao', 'em branco', ' \n '],
    ['descricao', 'que não é texto', ['x']],
    ['descricao', 'com 2001 caracteres', 'a'.repeat(2001), 'Use no máximo 2000 caracteres.'],
    ['categoria', 'vazia', ''],
    ['categoria', 'com maiúsculas', 'Eletrica'],
    ['categoria', 'com 31 caracteres', 'a'.repeat(31)],
    ['categoria', 'que não é texto', 3],
    ['id_solicitacao', 'ausente', undefined],
    ['id_solicitacao', 'fora do formato', 'abc'],
    ['id_solicitacao', 'que não é texto', 123],
    ['complementos', 'que não é lista', { pergunta: 'Onde?', resposta: 'Aqui' }, 'Envie uma lista de complementos.'],
    ['complementos', 'com mais de 2 itens', [
      { pergunta: '1?', resposta: 'a' },
      { pergunta: '2?', resposta: 'b' },
      { pergunta: '3?', resposta: 'c' },
    ], 'Envie no máximo 2 complementos.'],
    ['complementos', 'com item inválido', ['texto'], 'Cada complemento precisa de pergunta e resposta.'],
    ['complementos', 'com pergunta vazia', [{ pergunta: '   ', resposta: 'Sim' }], 'Cada complemento precisa de pergunta e resposta.'],
    ['complementos', 'com pergunta de 161 caracteres', [{ pergunta: 'p'.repeat(161), resposta: 'Sim' }], 'Use no máximo 160 caracteres em cada pergunta.'],
    ['complementos', 'com resposta de 501 caracteres', [{ pergunta: 'Onde?', resposta: 'r'.repeat(501) }], 'Use no máximo 500 caracteres em cada resposta.'],
  ];
  for (const [campo, nome, valor, mensagem = CAMPOS[campo]] of casos) {
    test(`${campo} ${nome} responde 400 com a mensagem do campo`, async () => {
      await conferirJson(await enviar({ ...ENVIO, [campo]: valor }), 400, {
        error: 'dados_invalidos', campos: { [campo]: mensagem },
      });
      assert.equal(cenario.supabase.pedidos.length, 0);
    });
  }

  const { categoria, ...obrigatorios } = CAMPOS;
  for (const [nome, dados, campos] of [
    ['com todos os campos errados', { categoria: 1 }, CAMPOS],
    ['com todos os campos errados (incluindo complementos)', { complementos: 'x', categoria: 1 },
      { ...CAMPOS, complementos: 'Envie uma lista de complementos.' }],
    ['com objeto vazio', {}, obrigatorios],
    ['nulo', null, obrigatorios],
    ['em lista', [], obrigatorios],
  ]) {
    test(`corpo ${nome} responde 400 com um erro por campo, na ordem do formulário`, async () => {
      await conferirJson(await enviar(dados), 400, { error: 'dados_invalidos', campos });
    });
  }

  test('prestador: o banco recusa o registro (42501) e a resposta é 403', async () => {
    cenario.supabase.responder({ status: 403, corpo: { code: '42501' } });
    await conferirJson(await enviar(ENVIO), 403, SEM_ACESSO);
    assert.equal(cenario.supabase.pedidos.length, 1);
    conferirPedido(cenario.supabase.pedidos[0], 'rpc/registrar_ocorrencia', { metodo: 'POST' });
  });

  for (const [nome, retorno, status, corpo] of [
    ['status 401', { status: 401, corpo: {} }, 401, SESSAO_INVALIDA],
    ['PGRST301', { status: 400, corpo: { code: 'PGRST301' } }, 401, SESSAO_INVALIDA],
    ['PGRST303', { status: 400, corpo: { code: 'PGRST303' } }, 401, SESSAO_INVALIDA],
    ['42501', { status: 403, corpo: { code: '42501' } }, 403, SEM_ACESSO],
    ['23503 de categoria nos detalhes',
      { status: 409, corpo: { code: '23503', details: 'Key (categoria)=(x) is not present.' } },
      400, { error: 'dados_invalidos', campos: { categoria: CAMPOS.categoria } }],
    ['23503 de categoria só na mensagem',
      { status: 409, corpo: { code: '23503', message: 'violates foreign key constraint on categoria' } },
      400, { error: 'dados_invalidos', campos: { categoria: CAMPOS.categoria } }],
    ['23503 de condomínio',
      { status: 409, corpo: { code: '23503', details: 'Key (condominio_id)=(99) is not present.' } },
      400, { error: 'dados_invalidos', campos: { condominio_id: 'Condomínio não encontrado.' } }],
    ['23503 sem detalhes',
      { status: 409, corpo: { code: '23503' } },
      400, { error: 'dados_invalidos', campos: { condominio_id: 'Condomínio não encontrado.' } }],
    ['23514', { status: 400, corpo: { code: '23514' } },
      400, { error: 'dados_invalidos', mensagem: 'Confira o local e a descrição.' }],
    ['22001', { status: 400, corpo: { code: '22001' } },
      400, { error: 'dados_invalidos', mensagem: 'Confira o local e a descrição.' }],
    ['outro código', { status: 400, corpo: { code: 'P0001' } }, 503, FALHA_GRAVACAO],
    ['erro 500 sem JSON', { status: 500, texto: 'falhou' }, 503, FALHA_GRAVACAO],
    ['conexão derrubada', { derrubar: true }, 503, FALHA_GRAVACAO],
  ]) {
    test(`banco responde ${nome}: ${status}`, async () => {
      cenario.supabase.responder(retorno);
      await conferirJson(await enviar(ENVIO), status, corpo);
      assert.equal(cenario.supabase.pedidos.length, 1);
    });
  }

  for (const [nome, retorno] of [
    ['lista vazia', { corpo: [] }],
    ['registro sem número', { corpo: [{ ja_existia: true }] }],
    ['resposta que não é lista', { corpo: { numero: 'AC-0001' } }],
    ['corpo que não é JSON', { texto: 'ok' }],
  ]) {
    test(`sucesso sem número (${nome}) responde 409`, async () => {
      cenario.supabase.responder(retorno);
      await conferirJson(await enviar(ENVIO), 409, {
        error: 'conflito', mensagem: 'Gere um novo envio e tente de novo.',
      });
    });
  }

  test('erro inesperado no tratamento vira 500', async () => {
    cenario.supabase.responder({ status: 409, corpo: { code: '23503', details: { toString: 1 } } });
    await conferirJson(await enviar(ENVIO), 500, ERRO_INTERNO);
  });
});
