// ORB-119: a rota de categoria encadeia a prioridade, pelo HTTP, com Supabase e IA falsos.
// A categoria responde primeiro e igual a antes; só com 200 a rota pede a prioridade depois, e nada dela muda a resposta.
// O lote da fila (ORB-98) chama o serviço da categoria direto e não encadeia.
import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, test } from 'node:test';
import { iniciarCenario } from './apoio/api.mjs';
import { FALHA_CONSULTA, SESSAO_INVALIDA, conferirJson, conferirPedido } from './apoio/conferir.mjs';
import { iniciarSupabaseFalso } from './apoio/supabase-falso.mjs';

const NAO_ENCONTRADA = { error: 'nao_encontrada', mensagem: 'Ocorrência não encontrada.' };
const BASE = '0123456789abcdef0123456789abcdef';

// Categoria (ORB-87): estado, relato, catálogo e gravação.
const A_CLASSIFICAR = {
  numero: 'AC-0042', categoria: null, classificacao: 'a_classificar',
  categoria_slug: null, sugestao_slug: null, sugestao_nome: null, sugestao_motivo: null,
};
const SUGERIDA = {
  numero: 'AC-0042', classificacao: 'sugerida', sugestao_slug: 'hidraulica', sugestao_nome: 'Vazamentos e hidráulica',
  sugestao_motivo: 'Ralo transbordando na rampa.', categoria_slug: null, categoria_nome: null,
};
const CATEGORIA_AO_VIVO = [
  { corpo: [A_CLASSIFICAR] },
  { corpo: [{ local: 'Rampa da garagem', descricao: 'O ralo transbordou e a água continua subindo.' }] },
  { corpo: [{ slug: 'hidraulica', nome: 'Vazamentos e hidráulica' }, { slug: 'outros', nome: 'Outros' }] },
];
const CATEGORIA_SUGERIDA = [...CATEGORIA_AO_VIVO, { corpo: [SUGERIDA] }];
const CATEGORIA_SEM_SUGESTAO = [
  ...CATEGORIA_AO_VIVO,
  { corpo: [{ ...SUGERIDA, classificacao: 'a_classificar', sugestao_slug: null, sugestao_nome: null, sugestao_motivo: null }] },
];
const RESPOSTA_SUGERIDA = {
  numero: 'AC-0042',
  classificacao: {
    estado: 'sugerida',
    sugestao: { slug: 'hidraulica', nome: 'Vazamentos e hidráulica', motivo: 'Ralo transbordando na rampa.' },
    categoria: null,
  },
};
const RESPOSTA_SEM_SUGESTAO = {
  numero: 'AC-0042', classificacao: { estado: 'a_classificar', sugestao: null, categoria: null },
};

// Prioridade (ORB-95): estado, relato com a categoria que vale e gravação.
const linhaPrioridade = (nivel = null, motivo = null) => ({
  numero: 'AC-0042', sugestao_prioridade: nivel, prioridade_motivo: motivo, prioridade_desatualizada: false,
});
const RELATO_PRIORIDADE = {
  local: 'Rampa da garagem', descricao: 'O ralo transbordou e a água continua subindo.', complementos: [], base: BASE,
  categoria: 'hidraulica', categoria_nome: 'Vazamentos e hidráulica', peso_prioridade: 1,
};
const RELATO_SEM_CATEGORIA = { ...RELATO_PRIORIDADE, categoria: null, categoria_nome: null, peso_prioridade: 0 };
const PRIORIDADE_GRAVADA = [
  { corpo: [linhaPrioridade()] },
  { corpo: [RELATO_PRIORIDADE] },
  { corpo: [linhaPrioridade('alta', 'A água continua subindo.')] },
];

const respostaDaIa = (conteudo, atraso = 0) => ({
  atraso,
  corpo: {
    choices: [{ message: { content: JSON.stringify(conteudo) } }],
    usage: { prompt_tokens: 400, completion_tokens: 30 },
  },
});
const IA_CATEGORIA = respostaDaIa({ categoria: 'hidraulica', motivo: 'Ralo transbordando na rampa.' });
const IA_PRIORIDADE = (atraso = 0) => respostaDaIa({ prioridade: 'alta', motivo: 'A água continua subindo.' }, atraso);

async function aguardar(condicao, mensagem, prazo = 3000) {
  const fim = Date.now() + prazo;
  while (!condicao()) {
    if (Date.now() > fim) assert.fail(mensagem);
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}
const pausa = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const caminhos = (supabase) => supabase.pedidos.map((p) => p.caminho.replace('/rest/v1/', '').split('?')[0]);
const PEDIDOS_DA_PRIORIDADE = ['rpc/relato_para_prioridade', 'rpc/registrar_sugestao_prioridade'];

describe('POST /ocorrencias/{numero}/sugestao-categoria encadeia a prioridade', () => {
  let cenario;
  let ia;
  before(async () => {
    ia = await iniciarSupabaseFalso();
    cenario = await iniciarCenario({
      OPENAI_BASE_URL: `${ia.url}/v1`, OPENAI_API_KEY: 'sk-chave-ficticia-da-ia', OPENAI_MODEL: 'modelo-teste', OPENAI_REASONING_EFFORT: 'none',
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
  const telemetriaDaPrioridade = () => cenario.api.lerSaida().split('\n')
    .filter((l) => l.startsWith('{') && l.includes('"evento":"sugestao_prioridade"'))
    .map((l) => JSON.parse(l));

  test('o idioma segue até a prioridade assíncrona sem traduzir os identificadores', async () => {
    cenario.supabase.responder(...CATEGORIA_SUGERIDA, ...PRIORIDADE_GRAVADA);
    ia.responder(respostaDaIa({ categoria: 'hidraulica', motivo: 'The drain overflowed.' }),
      respostaDaIa({ prioridade: 'alta', motivo: 'The water is still rising.' }));
    await cenario.api.pedir('/ocorrencias/AC-0042/sugestao-categoria', {
      method: 'POST', headers: { 'Accept-Language': 'en' },
    });
    await aguardar(() => cenario.supabase.pedidos.length === 7, 'a prioridade deveria ser gravada');
    assert.equal(ia.pedidos.length, 2);
    for (const pedido of ia.pedidos) {
      const sistema = JSON.parse(pedido.corpo).messages[0].content;
      assert.match(sistema, /in English/);
      assert.doesNotMatch(sistema, /em português/);
    }
    const categoria = JSON.parse(cenario.supabase.pedidos[3].corpo);
    const prioridade = JSON.parse(cenario.supabase.pedidos[6].corpo);
    assert.equal(categoria.p_motivo, 'The drain overflowed.');
    assert.equal(prioridade.p_nivel, 'alta');
    assert.equal(prioridade.p_motivo, 'The water is still rising.');
  });

  test('a categoria responde primeiro e igual; depois a rota pede a prioridade com a categoria sugerida', async () => {
    cenario.supabase.responder(...CATEGORIA_SUGERIDA, ...PRIORIDADE_GRAVADA);
    ia.responder(IA_CATEGORIA, IA_PRIORIDADE(800));
    const telemetriaAntes = telemetriaDaPrioridade().length;

    await conferirJson(await sugerir(), 200, RESPOSTA_SUGERIDA);
    assert.equal(caminhos(cenario.supabase).includes('rpc/registrar_sugestao_prioridade'), false,
      'a categoria respondeu sem esperar a prioridade');

    await aguardar(() => cenario.supabase.pedidos.length === 7, 'a prioridade deveria ser gravada depois');
    const [estado, relato, gravacao] = cenario.supabase.pedidos.slice(4);
    conferirPedido(estado, 'fila_ocorrencias?select=numero,sugestao_prioridade,prioridade_motivo,prioridade_desatualizada&id=eq.42');
    conferirPedido(relato, 'rpc/relato_para_prioridade?p_id=42');
    conferirPedido(gravacao, 'rpc/registrar_sugestao_prioridade', { metodo: 'POST' });
    assert.deepEqual(JSON.parse(gravacao.corpo), {
      p_numero: 'AC-0042', p_nivel: 'alta', p_motivo: 'A água continua subindo.', p_modelo: 'modelo-teste', p_base: BASE,
      p_categoria: 'hidraulica', p_falha: null,
    });

    assert.equal(ia.pedidos.length, 2, 'uma chamada para a categoria e uma para a prioridade, nessa ordem');
    const prompt = JSON.parse(ia.pedidos[1].corpo).messages[1].content;
    assert.ok(prompt.includes('Categoria: <<<Vazamentos e hidráulica>>>'), prompt);

    await aguardar(() => telemetriaDaPrioridade().length === telemetriaAntes + 1, 'a telemetria da prioridade deveria sair');
    assert.equal(telemetriaDaPrioridade().at(-1).origem, 'rota_categoria', 'a telemetria diz de onde veio a prioridade');
  });

  for (const [nome, retornoIa] of [
    ['IA com erro 500', { status: 500, corpo: { error: { message: 'falhou' } } }],
    ['IA em dúvida', respostaDaIa({ categoria: 'a_classificar', motivo: 'Pode ser infiltração ou vazamento.' })],
  ]) {
    test(`categoria sem sugestão (${nome}): 200 a_classificar, e a prioridade roda sem categoria, com peso neutro`, async () => {
      cenario.supabase.responder(...CATEGORIA_SEM_SUGESTAO,
        { corpo: [linhaPrioridade()] }, { corpo: [RELATO_SEM_CATEGORIA] }, { corpo: [linhaPrioridade('alta', 'A água continua subindo.')] });
      ia.responder(retornoIa, IA_PRIORIDADE());

      await conferirJson(await sugerir(), 200, RESPOSTA_SEM_SUGESTAO);
      await aguardar(() => cenario.supabase.pedidos.length === 7, 'a prioridade deveria ser gravada');

      assert.equal(JSON.parse(cenario.supabase.pedidos[6].corpo).p_categoria, null);
      const prompt = JSON.parse(ia.pedidos[1].corpo).messages[1].content;
      assert.equal(prompt.includes('Categoria:'), false, prompt);
      assert.equal(prompt.includes('Sinal da categoria:'), false, prompt);
    });
  }

  for (const [nome, falhaDaPrioridade, pedidosDaPrioridade] of [
    ['banco fora do ar na leitura da prioridade', [{ derrubar: true }], 1],
    ['IA fora do ar na prioridade', [{ corpo: [linhaPrioridade()] }, { corpo: [RELATO_PRIORIDADE] }, { corpo: [linhaPrioridade()] }], 3],
    ['banco recusa a gravação da prioridade', [{ corpo: [linhaPrioridade()] }, { corpo: [RELATO_PRIORIDADE] }, { status: 500, corpo: { code: 'XX000' } }], 3],
  ]) {
    test(`falha da prioridade (${nome}) não muda a resposta da categoria nem derruba a API`, async () => {
      cenario.supabase.responder(...CATEGORIA_SUGERIDA, ...falhaDaPrioridade);
      ia.responder(IA_CATEGORIA, nome.startsWith('IA') ? { derrubar: true } : IA_PRIORIDADE());

      await conferirJson(await sugerir(), 200, RESPOSTA_SUGERIDA);
      await aguardar(() => cenario.supabase.pedidos.length === 4 + pedidosDaPrioridade, 'a prioridade deveria ser tentada');
      await pausa(100);

      // a API continua respondendo
      await conferirJson(await sugerir('AC-42'), 404, NAO_ENCONTRADA);
    });
  }

  for (const [nome, respostas, status, corpo] of [
    ['ocorrência que a pessoa não enxerga (404)', [{ corpo: [] }], 404, NAO_ENCONTRADA],
    ['sessão recusada pelo banco (401)', [{ status: 401, corpo: { message: 'JWT inválido' } }], 401, SESSAO_INVALIDA],
    ['banco fora do ar (503)', [{ derrubar: true }], 503, FALHA_CONSULTA],
    ['banco recusa a gravação da categoria (503)', [...CATEGORIA_AO_VIVO, { status: 500, corpo: { code: 'XX000' } }], 503, FALHA_CONSULTA],
  ]) {
    test(`${nome}: a rota não pede a prioridade`, async () => {
      cenario.supabase.responder(...respostas);
      if (respostas.length > 1) ia.responder(IA_CATEGORIA);

      await conferirJson(await sugerir(), status, corpo);
      await pausa(300);
      assert.equal(cenario.supabase.pedidos.length, respostas.length);
      assert.deepEqual(caminhos(cenario.supabase).filter((c) => PEDIDOS_DA_PRIORIDADE.includes(c)), []);
      assert.equal(ia.pedidos.length, respostas.length > 1 ? 1 : 0, 'nenhuma chamada à IA para a prioridade');
    });
  }

  test('número fora do formato: 404, sem banco e sem prioridade', async () => {
    await conferirJson(await sugerir('AC-42'), 404, NAO_ENCONTRADA);
    await pausa(300);
    assert.equal(cenario.supabase.pedidos.length, 0);
    assert.equal(ia.pedidos.length, 0);
  });

  test('idempotência: com categoria e prioridade já sugeridas, o reenvio não chama a IA', async () => {
    cenario.supabase.responder({ corpo: [SUGERIDA] }, { corpo: [linhaPrioridade('alta', 'A água continua subindo.')] });

    await conferirJson(await sugerir(), 200, RESPOSTA_SUGERIDA);
    await aguardar(() => cenario.supabase.pedidos.length === 2, 'a rota deveria consultar o estado da prioridade');
    await pausa(300);
    assert.equal(cenario.supabase.pedidos.length, 2);
    assert.equal(ia.pedidos.length, 0);
  });

  test('idempotência: com a categoria pronta e a prioridade pendente, só a prioridade chama a IA', async () => {
    cenario.supabase.responder({ corpo: [SUGERIDA] }, ...PRIORIDADE_GRAVADA);
    ia.responder(IA_PRIORIDADE());

    await conferirJson(await sugerir(), 200, RESPOSTA_SUGERIDA);
    await aguardar(() => cenario.supabase.pedidos.length === 4, 'a prioridade deveria ser gravada');
    assert.equal(ia.pedidos.length, 1);
    assert.ok(JSON.parse(ia.pedidos[0].corpo).response_format.json_schema.schema.properties.prioridade, 'a chamada é a da prioridade');
  });
});

describe('POST /ocorrencias/{numero}/sugestao-categoria sem IA configurada', () => {
  let cenario;
  before(async () => { cenario = await iniciarCenario(); });
  after(() => cenario.encerrar());

  test('responde 200 a_classificar; a prioridade só lê o estado e não registra tentativa', async () => {
    cenario.supabase.responder({ corpo: [A_CLASSIFICAR] }, { corpo: [linhaPrioridade()] });
    await conferirJson(await cenario.api.pedir('/ocorrencias/AC-0042/sugestao-categoria', { method: 'POST' }), 200, RESPOSTA_SEM_SUGESTAO);
    await aguardar(() => cenario.supabase.pedidos.length === 2, 'a rota deveria consultar o estado da prioridade');
    await pausa(300);
    assert.equal(cenario.supabase.pedidos.length, 2);
  });
});

describe('GET /ocorrencias: o lote do ORB-98 não encadeia a prioridade', () => {
  let cenario;
  let ia;
  before(async () => {
    ia = await iniciarSupabaseFalso();
    cenario = await iniciarCenario({
      OPENAI_BASE_URL: `${ia.url}/v1`, OPENAI_API_KEY: 'sk-chave-ficticia-da-ia', OPENAI_MODEL: 'modelo-teste',
    });
  });
  after(async () => {
    await cenario.encerrar();
    await ia.encerrar();
  });

  // ORB-102: a prioridade entra no lote só como tarefa própria da reserva, nunca encadeada na categoria.
  test('a tarefa de categoria do lote não pede a prioridade', async () => {
    const LINHA_FILA = {
      numero: 'AC-0001', categoria: null, local: 'Teto', resumo: 'Mancha de água',
      status: 'registrada', origem: 'formulario', criado_em: '2026-11-19T12:00:00Z',
      classificacao: 'a_classificar', categoria_slug: null, sugestao_slug: null, sugestao_nome: null, sugestao_motivo: null,
      sugestao_prioridade: null, prioridade_motivo: null, prioridade_desatualizada: false,
    };
    cenario.supabase.responder(
      { corpo: [{ papel: 'sindico' }] },
      { cabecalhos: { 'Content-Range': '0-0/1' }, corpo: [LINHA_FILA] },
      { corpo: [{ numero: 'AC-0042', tipo: 'categoria', tentativa: 1 }] },
      ...CATEGORIA_SUGERIDA,
    );
    ia.responder(IA_CATEGORIA);

    const resposta = await cenario.api.pedir('/ocorrencias?condominio_id=1');
    assert.equal(resposta.status, 200);
    await resposta.text();
    await aguardar(() => cenario.supabase.pedidos.length === 7, 'o lote deveria gravar a categoria');
    await pausa(300);

    assert.equal(cenario.supabase.pedidos.length, 7);
    assert.deepEqual(caminhos(cenario.supabase).filter((c) => PEDIDOS_DA_PRIORIDADE.includes(c)), []);
    assert.equal(ia.pedidos.length, 1, 'só a chamada da categoria');
  });
});
