// Contrato HTTP da sugestão de perguntas complementares, com Supabase e IA falsos.
import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, test } from 'node:test';
import { TOKEN, iniciarCenario } from './apoio/api.mjs';
import {
  CONSULTA_COM_FALHA, FALHA_CONSULTA, SEM_ACESSO, SESSAO_INVALIDA, SESSAO_RECUSADA, conferirJson, conferirPedido,
} from './apoio/conferir.mjs';
import { iniciarSupabaseFalso } from './apoio/supabase-falso.mjs';

const CHAVE_IA = 'sk-chave-ficticia-da-ia';
const CONSULTA_VINCULO = 'vinculos?select=papel&condominio_id=eq.1';
const INDISPONIVEL = { status: 'indisponivel', perguntas: [] };
const LIMITE = 16 * 1024;

const PEDIDO = {
  condominio_id: 1,
  local: 'Rampa da garagem',
  descricao: 'Tem água na rampa da garagem.',
};

const CAMPOS = {
  condominio_id: 'Informe o condomínio.',
  local: 'Informe o local do problema.',
  descricao: 'Descreva o problema.',
};

const respostaDaIa = (conteudo) => ({
  corpo: {
    choices: [{ message: { content: typeof conteudo === 'string' ? conteudo : JSON.stringify(conteudo) } }],
    usage: { prompt_tokens: 320, completion_tokens: 24 },
  },
});

function corpoCom(bytes) {
  const base = Buffer.byteLength(JSON.stringify({ ...PEDIDO, sobra: '' }));
  return JSON.stringify({ ...PEDIDO, sobra: 'a'.repeat(bytes - base) });
}

async function esperar(condicao) {
  for (let i = 0; i < 100; i++) {
    if (condicao()) return;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error('Condição não atendida no tempo esperado.');
}

describe('POST /ocorrencias/sugestao-perguntas', () => {
  let cenario;
  let ia;
  before(async () => {
    ia = await iniciarSupabaseFalso();
    cenario = await iniciarCenario({
      OPENAI_BASE_URL: `${ia.url}/v1`,
      OPENAI_API_KEY: CHAVE_IA,
      OPENAI_MODEL: 'modelo-teste',
      OPENAI_REASONING_EFFORT: 'none',
    });
  });
  beforeEach(() => {
    cenario.supabase.limpar();
    ia.limpar();
  });
  after(async () => {
    await cenario.encerrar();
    await ia.encerrar();
  });

  const pedirCorpo = (body, tipo = 'application/json') => cenario.api.pedir('/ocorrencias/sugestao-perguntas', {
    method: 'POST', headers: { 'Content-Type': tipo }, body,
  });
  const pedir = (dados = PEDIDO) => pedirCorpo(JSON.stringify(dados));
  const comVinculo = () => cenario.supabase.responder({ corpo: [{ papel: 'morador' }] });

  test('en-US solicita perguntas em inglês mesmo com um relato em português', async () => {
    comVinculo();
    const perguntas = ['Is the water still running?'];
    ia.responder(respostaDaIa({ perguntas }));
    const resposta = await cenario.api.pedir('/ocorrencias/sugestao-perguntas', {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'Accept-Language': 'en-US,en;q=0.9' },
      body: JSON.stringify(PEDIDO),
    });
    await conferirJson(resposta, 200, { status: 'com_perguntas', perguntas });
    const [sistema, usuario] = JSON.parse(ia.pedidos[0].corpo).messages;
    assert.match(sistema.content, /in English/);
    assert.doesNotMatch(sistema.content, /em português/);
    assert.match(usuario.content, /Rampa da garagem/);
  });

  test('descrição vaga responde 200 com até 2 perguntas e envia só local e descrição para a IA', async () => {
    comVinculo();
    ia.responder(respostaDaIa({ perguntas: ['A água continua correndo agora?'] }));

    await conferirJson(await pedir(), 200, {
      status: 'com_perguntas',
      perguntas: ['A água continua correndo agora?'],
    });

    assert.equal(cenario.supabase.pedidos.length, 1);
    conferirPedido(cenario.supabase.pedidos[0], CONSULTA_VINCULO);

    assert.equal(ia.pedidos.length, 1);
    const [pedidoIa] = ia.pedidos;
    assert.equal(pedidoIa.metodo, 'POST');
    assert.equal(pedidoIa.caminho, '/v1/chat/completions');
    assert.equal(pedidoIa.cabecalhos.authorization, `Bearer ${CHAVE_IA}`);
    const corpo = JSON.parse(pedidoIa.corpo);
    assert.deepEqual(Object.keys(corpo), ['model', 'messages', 'response_format', 'reasoning_effort']);
    assert.equal(corpo.model, 'modelo-teste');
    assert.equal(corpo.reasoning_effort, 'none');
    assert.equal(corpo.messages[1].content, 'Local: <<<Rampa da garagem>>>\nDescrição: <<<Tem água na rampa da garagem.>>>');
    assert.equal(corpo.response_format.json_schema.name, 'sugestao_perguntas');
    assert.ok(!pedidoIa.corpo.includes(TOKEN));
    assert.ok(!pedidoIa.corpo.includes('condominio_id'));
  });

  test('relato completo responde 200 sem_perguntas', async () => {
    comVinculo();
    ia.responder(respostaDaIa({ perguntas: [] }));

    await conferirJson(await pedir({
      condominio_id: 1,
      local: 'Rampa da garagem',
      descricao: 'O ralo central entupiu e a água parou de escoar há 30 minutos, sem atingir as vagas.',
    }), 200, {
      status: 'sem_perguntas',
      perguntas: [],
    });
  });

  test('mais de 2 perguntas válidas são truncadas para as 2 primeiras', async () => {
    comVinculo();
    ia.responder(respostaDaIa({
      perguntas: ['Pergunta 1?', 'Pergunta 2?', 'Pergunta 3?'],
    }));

    await conferirJson(await pedir(), 200, {
      status: 'com_perguntas',
      perguntas: ['Pergunta 1?', 'Pergunta 2?'],
    });
  });

  for (const [nome, retornoIa] of [
    ['JSON quebrado', respostaDaIa('{"perguntas":')],
    ['formato inválido', respostaDaIa({ perguntas: 'texto' })],
    ['lista só com itens inválidos', respostaDaIa({ perguntas: ['   ', 123] })],
    ['IA com erro 500', { status: 500, corpo: { error: { message: 'falhou' } } }],
    ['IA fora do ar', { derrubar: true }],
  ]) {
    test(`${nome} responde 200 indisponivel sem bloquear`, async () => {
      comVinculo();
      ia.responder(retornoIa);
      await conferirJson(await pedir(), 200, INDISPONIVEL);
    });
  }

  test('timeout de 5000 ms responde 200 indisponivel e resposta atrasada não interfere no registro nem no reenvio', async () => {
    comVinculo();
    ia.responder({ silencio: true });

    const inicio = performance.now();
    const promessaPerguntas = pedir();

    await esperar(() => cenario.supabase.pedidos.length === 1 && ia.pedidos.length === 1);

    const idSolicitacao = '3f2b8c1a-9d4e-4f6a-8b2c-1a2b3c4d5e6f';
    const envio = {
      condominio_id: 1,
      local: PEDIDO.local,
      descricao: PEDIDO.descricao,
      id_solicitacao: idSolicitacao,
    };

    cenario.supabase.responder(
      { corpo: [{ numero: 'AC-0001', ja_existia: false }] },
      { corpo: [{ numero: 'AC-0001', ja_existia: true }] },
    );

    await conferirJson(await cenario.api.pedir('/ocorrencias', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(envio),
    }), 201, { numero: 'AC-0001', ja_existia: false });

    await conferirJson(await cenario.api.pedir('/ocorrencias', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(envio),
    }), 200, { numero: 'AC-0001', ja_existia: true });

    await conferirJson(await promessaPerguntas, 200, INDISPONIVEL);
    const duracaoMs = performance.now() - inicio;
    assert.ok(duracaoMs >= 4800 && duracaoMs < 8000, `Duração inesperada: ${duracaoMs} ms`);
    assert.equal(cenario.supabase.pedidos.length, 3);
  });

  test('conta sem vínculo com o condomínio pedido (ex.: Vista no Aurora) responde 403 sem chamar a IA', async () => {
    cenario.supabase.responder({ corpo: [] });

    await conferirJson(await pedir({ ...PEDIDO, condominio_id: 2 }), 403, SEM_ACESSO);
    conferirPedido(cenario.supabase.pedidos[0], 'vinculos?select=papel&condominio_id=eq.2');
    assert.equal(ia.pedidos.length, 0);
  });

  test('prestador responde 403 sem chamar a IA', async () => {
    cenario.supabase.responder({ corpo: [{ papel: 'prestador' }] });

    await conferirJson(await pedir(), 403, SEM_ACESSO);
    conferirPedido(cenario.supabase.pedidos[0], CONSULTA_VINCULO);
    assert.equal(ia.pedidos.length, 0);
  });

  for (const tipo of ['text/plain', 'application/x-www-form-urlencoded', '']) {
    test(`Content-Type "${tipo}" responde 415`, async () => {
      await conferirJson(await pedirCorpo(JSON.stringify(PEDIDO), tipo), 415, {
        error: 'tipo_nao_suportado', mensagem: 'Envie os dados em JSON.',
      });
      assert.equal(cenario.supabase.pedidos.length, 0);
    });
  }

  test('aceita corpo de exatamente 16 KB', async () => {
    comVinculo();
    ia.responder(respostaDaIa({ perguntas: [] }));
    const resposta = await pedirCorpo(corpoCom(LIMITE));
    assert.equal(resposta.status, 200);
  });

  test('corpo acima de 16 KB responde 413', async () => {
    await conferirJson(await pedirCorpo(corpoCom(LIMITE + 1)), 413, { error: 'corpo_grande_demais' });
    assert.equal(cenario.supabase.pedidos.length, 0);
  });

  for (const [nome, corpo] of [['quebrado', '{ isso não é json'], ['vazio', '']]) {
    test(`JSON ${nome} responde 400`, async () => {
      await conferirJson(await pedirCorpo(corpo), 400, {
        error: 'json_invalido', mensagem: 'O corpo do pedido não é um JSON válido.',
      });
      assert.equal(cenario.supabase.pedidos.length, 0);
    });
  }

  for (const [campo, valor, mensagem = CAMPOS[campo]] of [
    ['condominio_id', 0],
    ['condominio_id', '1'],
    ['local', '   '],
    ['local', 'a'.repeat(121), 'Use no máximo 120 caracteres.'],
    ['descricao', ''],
    ['descricao', 'a'.repeat(2001), 'Use no máximo 2000 caracteres.'],
  ]) {
    test(`${campo} inválido responde 400 sem chamar banco nem IA`, async () => {
      await conferirJson(await pedir({ ...PEDIDO, [campo]: valor }), 400, {
        error: 'dados_invalidos', campos: { [campo]: mensagem },
      });
      assert.equal(cenario.supabase.pedidos.length, 0);
      assert.equal(ia.pedidos.length, 0);
    });
  }

  for (const [nome, retorno] of SESSAO_RECUSADA) {
    test(`sessão recusada (${nome}) responde 401`, async () => {
      cenario.supabase.responder(retorno);
      await conferirJson(await pedir(), 401, SESSAO_INVALIDA);
      assert.equal(ia.pedidos.length, 0);
    });
  }

  for (const [nome, retorno] of CONSULTA_COM_FALHA) {
    test(`falha ao consultar vínculo (${nome}) responde 503`, async () => {
      cenario.supabase.responder(retorno);
      await conferirJson(await pedir(), 503, FALHA_CONSULTA);
      assert.equal(ia.pedidos.length, 0);
    });
  }
});

describe('POST /ocorrencias/sugestao-perguntas sem IA configurada', () => {
  let cenario;
  before(async () => { cenario = await iniciarCenario(); });
  after(() => cenario.encerrar());

  test('confere vínculo e responde 200 indisponivel', async () => {
    cenario.supabase.responder({ corpo: [{ papel: 'morador' }] });
    await conferirJson(await cenario.api.pedir('/ocorrencias/sugestao-perguntas', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(PEDIDO),
    }), 200, INDISPONIVEL);
    assert.equal(cenario.supabase.pedidos.length, 1);
  });
});
