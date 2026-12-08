// ORB-87: contrato HTTP da sugestão e da decisão de categoria, com Supabase e IA falsos.
import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, test } from 'node:test';
import { TOKEN, iniciarCenario } from './apoio/api.mjs';
import { SEM_ACESSO, SESSAO_INVALIDA, conferirJson, conferirPedido } from './apoio/conferir.mjs';
import { iniciarSupabaseFalso } from './apoio/supabase-falso.mjs';

const CHAVE_IA = 'sk-chave-ficticia-da-ia';
const NAO_ENCONTRADA = { error: 'nao_encontrada', mensagem: 'Ocorrência não encontrada.' };
const FALHA_CONSULTA = { error: 'falha_consulta', mensagem: 'Não foi possível carregar agora. Tente de novo.', recuperavel: true };
const CATEGORIA_INVALIDA = { error: 'dados_invalidos', campos: { categoria: 'Escolha uma categoria do catálogo.' } };

const CONSULTA_ESTADO = 'fila_ocorrencias?select=numero,categoria,classificacao,categoria_slug,sugestao_slug,sugestao_nome,sugestao_motivo&id=eq.42';
const CONSULTA_RELATO = 'ocorrencias?select=local,descricao&id=eq.42';
const CONSULTA_CATALOGO = 'categorias?select=slug,nome&order=ordem';

const A_CLASSIFICAR = {
  numero: 'AC-0042', categoria: null, classificacao: 'a_classificar',
  categoria_slug: null, sugestao_slug: null, sugestao_nome: null, sugestao_motivo: null,
};
const RELATO = { local: 'Rampa da garagem', descricao: 'O ralo transbordou com a chuva.' };
const CATALOGO = [
  { slug: 'hidraulica', nome: 'Vazamentos e hidráulica' },
  { slug: 'outros', nome: 'Outros' },
];
const SUGERIDA = {
  numero: 'AC-0042', classificacao: 'sugerida', sugestao_slug: 'hidraulica', sugestao_nome: 'Vazamentos e hidráulica',
  sugestao_motivo: 'Ralo transbordando na rampa.', categoria_slug: null, categoria_nome: null,
};
const SEM_SUGESTAO = {
  numero: 'AC-0042', classificacao: { estado: 'a_classificar', sugestao: null, categoria: null },
};

// ORB-119: depois de um 200, a rota pede a prioridade. Nestes testes ela já existe, então só o estado é lido
// e a IA não é chamada; o teste espera essa leitura para ela não cair no teste seguinte.
const PRIORIDADE_JA_SUGERIDA = {
  corpo: [{ numero: 'AC-0042', sugestao_prioridade: 'alta', prioridade_motivo: 'Ralo transbordando.', prioridade_desatualizada: false }],
};
async function aguardar(condicao, mensagem, prazo = 3000) {
  const fim = Date.now() + prazo;
  while (!condicao()) {
    if (Date.now() > fim) assert.fail(mensagem);
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

const respostaDaIa = (conteudo) => ({
  corpo: {
    choices: [{ message: { content: JSON.stringify(conteudo) } }],
    usage: { prompt_tokens: 400, completion_tokens: 30 },
  },
});

describe('POST /ocorrencias/{numero}/sugestao-categoria', () => {
  let cenario;
  // O mesmo servidor de mentira faz o papel do provedor de IA: anota o pedido e devolve o que o teste definiu.
  let ia;
  before(async () => {
    ia = await iniciarSupabaseFalso();
    cenario = await iniciarCenario({
      OPENAI_BASE_URL: `${ia.url}/v1`, OPENAI_API_KEY: CHAVE_IA, OPENAI_MODEL: 'modelo-teste', OPENAI_REASONING_EFFORT: 'none',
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

  const sugerir = (numero = 'AC-0042') => cenario.api.pedir(`/ocorrencias/${numero}/sugestao-categoria`, { method: 'POST' });

  test('grava a sugestão da IA e responde 200 sugerida', async () => {
    cenario.supabase.responder({ corpo: [A_CLASSIFICAR] }, { corpo: [RELATO] }, { corpo: CATALOGO }, { corpo: [SUGERIDA] },
      PRIORIDADE_JA_SUGERIDA);
    ia.responder(respostaDaIa({ categoria: 'hidraulica', motivo: 'Ralo transbordando na rampa.' }));

    await conferirJson(await sugerir(), 200, {
      numero: 'AC-0042',
      classificacao: {
        estado: 'sugerida',
        sugestao: { slug: 'hidraulica', nome: 'Vazamentos e hidráulica', motivo: 'Ralo transbordando na rampa.' },
        categoria: null,
      },
    });

    const [estado, relato, catalogo, gravacao] = cenario.supabase.pedidos;
    conferirPedido(estado, CONSULTA_ESTADO);
    conferirPedido(relato, CONSULTA_RELATO);
    conferirPedido(catalogo, CONSULTA_CATALOGO);
    conferirPedido(gravacao, 'rpc/registrar_sugestao_categoria', { metodo: 'POST' });
    assert.deepEqual(JSON.parse(gravacao.corpo), {
      p_numero: 'AC-0042', p_slug: 'hidraulica', p_motivo: 'Ralo transbordando na rampa.', p_modelo: 'modelo-teste', p_falha: null,
    });

    // o pedido à IA: só local e descrição, com a lista fechada; sem temperature e sem o token da pessoa
    assert.equal(ia.pedidos.length, 1);
    const [pedidoIa] = ia.pedidos;
    assert.equal(pedidoIa.metodo, 'POST');
    assert.equal(pedidoIa.caminho, '/v1/chat/completions');
    assert.equal(pedidoIa.cabecalhos.authorization, `Bearer ${CHAVE_IA}`);
    const corpo = JSON.parse(pedidoIa.corpo);
    assert.deepEqual(Object.keys(corpo), ['model', 'messages', 'response_format', 'reasoning_effort']);
    assert.equal(corpo.model, 'modelo-teste');
    assert.equal(corpo.reasoning_effort, 'none');
    assert.equal(corpo.messages[1].content, 'Local: <<<Rampa da garagem>>>\nDescrição: <<<O ralo transbordou com a chuva.>>>');
    assert.deepEqual(corpo.response_format.json_schema.schema.properties.categoria.enum, ['hidraulica', 'outros', 'a_classificar']);
    assert.ok(!pedidoIa.corpo.includes(TOKEN));
    await aguardar(() => cenario.supabase.pedidos.length === 5, 'a rota deveria pedir a prioridade');
  });

  test('já decidida: devolve o estado atual sem chamar a IA', async () => {
    cenario.supabase.responder({
      corpo: [{ ...A_CLASSIFICAR, classificacao: 'corrigida', categoria: 'Outros', categoria_slug: 'outros', sugestao_slug: 'hidraulica', sugestao_nome: 'Vazamentos e hidráulica', sugestao_motivo: 'Ralo.' }],
    }, PRIORIDADE_JA_SUGERIDA);
    await conferirJson(await sugerir(), 200, {
      numero: 'AC-0042',
      classificacao: {
        estado: 'corrigida',
        sugestao: { slug: 'hidraulica', nome: 'Vazamentos e hidráulica', motivo: 'Ralo.' },
        categoria: { slug: 'outros', nome: 'Outros' },
      },
    });
    await aguardar(() => cenario.supabase.pedidos.length === 2, 'a rota deveria pedir a prioridade');
    assert.equal(ia.pedidos.length, 0);
  });

  // ORB-102: o terceiro item é a falha gravada com a tentativa
  for (const [nome, retornoIa, falha] of [
    ['IA com erro 500', { status: 500, corpo: { error: { message: 'falhou' } } }, 'temporaria'],
    ['IA fora do ar', { derrubar: true }, 'temporaria'],
    ['IA responde categoria fora da lista', respostaDaIa({ categoria: 'piscina', motivo: 'Água verde.' }), 'permanente'],
    ['IA em dúvida', respostaDaIa({ categoria: 'a_classificar', motivo: 'Pode ser infiltração ou vazamento.' }), null],
  ]) {
    test(`${nome}: responde 200 a_classificar e registra só a tentativa`, async () => {
      cenario.supabase.responder({ corpo: [A_CLASSIFICAR] }, { corpo: [RELATO] }, { corpo: CATALOGO }, {
        corpo: [{ ...SUGERIDA, classificacao: 'a_classificar', sugestao_slug: null, sugestao_nome: null, sugestao_motivo: null }],
      }, PRIORIDADE_JA_SUGERIDA);
      ia.responder(retornoIa);
      await conferirJson(await sugerir(), 200, SEM_SUGESTAO);
      assert.deepEqual(JSON.parse(cenario.supabase.pedidos[3].corpo), {
        p_numero: 'AC-0042', p_slug: null, p_motivo: null, p_modelo: 'modelo-teste', p_falha: falha,
      });
      await aguardar(() => cenario.supabase.pedidos.length === 5, 'a rota deveria pedir a prioridade');
    });
  }

  for (const numero of ['AC-42', 'AC-00042', 'ac-0042', '42', 'AC-0042%20']) {
    test(`número fora do formato (${numero}) responde 404 sem consultar o banco`, async () => {
      await conferirJson(await sugerir(numero), 404, NAO_ENCONTRADA);
      assert.equal(cenario.supabase.pedidos.length, 0);
    });
  }

  test('ocorrência que a pessoa não enxerga (ou que não existe) responde 404', async () => {
    cenario.supabase.responder({ corpo: [] });
    await conferirJson(await sugerir(), 404, NAO_ENCONTRADA);
    assert.equal(ia.pedidos.length, 0);
  });

  test('sessão recusada pelo banco responde 401', async () => {
    cenario.supabase.responder({ status: 401, corpo: { message: 'JWT inválido' } });
    await conferirJson(await sugerir(), 401, SESSAO_INVALIDA);
  });

  test('banco fora do ar responde 503', async () => {
    cenario.supabase.responder({ derrubar: true });
    await conferirJson(await sugerir(), 503, FALHA_CONSULTA);
  });
});

describe('POST /ocorrencias/{numero}/sugestao-categoria sem IA configurada', () => {
  let cenario;
  before(async () => { cenario = await iniciarCenario(); });
  after(() => cenario.encerrar());

  test('responde 200 a_classificar e não registra tentativa', async () => {
    cenario.supabase.responder({ corpo: [A_CLASSIFICAR] }, PRIORIDADE_JA_SUGERIDA);
    await conferirJson(await cenario.api.pedir('/ocorrencias/AC-0042/sugestao-categoria', { method: 'POST' }), 200, SEM_SUGESTAO);
    await aguardar(() => cenario.supabase.pedidos.length === 2, 'a rota deveria pedir a prioridade');
  });
});

describe('PATCH /ocorrencias/{numero}/categoria', () => {
  let cenario;
  before(async () => { cenario = await iniciarCenario(); });
  beforeEach(() => cenario.supabase.limpar());
  after(() => cenario.encerrar());

  // Antes de gravar, a API lê a ocorrência com o token da pessoa (a RLS decide se ela enxerga).
  const enxerga = () => cenario.supabase.responder({ corpo: [SUGERIDA] });
  const classificar = (corpo, { numero = 'AC-0042', headers = { 'Content-Type': 'application/json' } } = {}) =>
    cenario.api.pedir(`/ocorrencias/${numero}/categoria`, {
      method: 'PATCH', headers, body: typeof corpo === 'string' ? corpo : JSON.stringify(corpo),
    });

  test('o síndico confirma a sugestão: 200 confirmada', async () => {
    enxerga();
    cenario.supabase.responder({
      corpo: [{ ...SUGERIDA, classificacao: 'confirmada', categoria_slug: 'hidraulica', categoria_nome: 'Vazamentos e hidráulica' }],
    });
    await conferirJson(await classificar({ categoria: 'hidraulica' }), 200, {
      numero: 'AC-0042',
      classificacao: {
        estado: 'confirmada',
        sugestao: { slug: 'hidraulica', nome: 'Vazamentos e hidráulica', motivo: 'Ralo transbordando na rampa.' },
        categoria: { slug: 'hidraulica', nome: 'Vazamentos e hidráulica' },
      },
    });
    conferirPedido(cenario.supabase.pedidos[0], CONSULTA_ESTADO);
    conferirPedido(cenario.supabase.pedidos[1], 'rpc/classificar_ocorrencia', { metodo: 'POST' });
    assert.deepEqual(JSON.parse(cenario.supabase.pedidos[1].corpo), { p_numero: 'AC-0042', p_slug: 'hidraulica' });
  });

  test('o síndico corrige: 200 corrigida, com a sugestão original guardada', async () => {
    enxerga();
    cenario.supabase.responder({
      corpo: [{ ...SUGERIDA, classificacao: 'corrigida', categoria_slug: 'outros', categoria_nome: 'Outros' }],
    });
    const resposta = await classificar({ categoria: 'outros' });
    const corpo = await resposta.json();
    assert.equal(resposta.status, 200);
    assert.equal(corpo.classificacao.estado, 'corrigida');
    assert.deepEqual(corpo.classificacao.categoria, { slug: 'outros', nome: 'Outros' });
    assert.equal(corpo.classificacao.sugestao.slug, 'hidraulica');
  });

  for (const corpo of [{}, { categoria: '' }, { categoria: 7 }, { categoria: 'Hidráulica' }, [], 'null']) {
    test(`corpo inválido (${JSON.stringify(corpo)}) responde 400 sem chamar o banco`, async () => {
      await conferirJson(await classificar(corpo), 400, CATEGORIA_INVALIDA);
      assert.equal(cenario.supabase.pedidos.length, 0);
    });
  }

  test('JSON quebrado responde 400', async () => {
    await conferirJson(await classificar('{"categoria":'), 400, {
      error: 'json_invalido', mensagem: 'O corpo do pedido não é um JSON válido.',
    });
  });

  test('sem Content-Type JSON responde 415', async () => {
    await conferirJson(await classificar({ categoria: 'gas' }, { headers: {} }), 415, {
      error: 'tipo_nao_suportado', mensagem: 'Envie os dados em JSON.',
    });
  });

  for (const [nome, codigo, status, corpo] of [
    ['slug fora do catálogo', '23503', 400, CATEGORIA_INVALIDA],
    ['quem enxerga, mas não é síndico do condomínio', '42501', 403, SEM_ACESSO],
    ['número que não existe', 'P0002', 404, NAO_ENCONTRADA],
  ]) {
    test(`${nome} responde ${status}`, async () => {
      enxerga();
      cenario.supabase.responder({ status: 400, corpo: { code: codigo, message: 'recusado' } });
      await conferirJson(await classificar({ categoria: 'gas' }), status, corpo);
    });
  }

  test('quem não enxerga a ocorrência (outro condomínio) responde 404, sem chamar a função do banco', async () => {
    // Com o token da pessoa, a RLS esconde a linha. A função do banco ignora a RLS e responderia 403.
    cenario.supabase.responder({ corpo: [] });
    await conferirJson(await classificar({ categoria: 'gas' }), 404, NAO_ENCONTRADA);
    assert.equal(cenario.supabase.pedidos.length, 1);
    conferirPedido(cenario.supabase.pedidos[0], CONSULTA_ESTADO);
  });

  test('número fora do formato responde 404 sem chamar o banco', async () => {
    await conferirJson(await classificar({ categoria: 'gas' }, { numero: 'AC-42' }), 404, NAO_ENCONTRADA);
    assert.equal(cenario.supabase.pedidos.length, 0);
  });

  test('sessão recusada pelo banco responde 401', async () => {
    cenario.supabase.responder({ status: 401, corpo: { message: 'JWT inválido' } });
    await conferirJson(await classificar({ categoria: 'gas' }), 401, SESSAO_INVALIDA);
  });

  test('banco fora do ar responde 503', async () => {
    cenario.supabase.responder({ derrubar: true });
    await conferirJson(await classificar({ categoria: 'gas' }), 503, FALHA_CONSULTA);
  });
});
