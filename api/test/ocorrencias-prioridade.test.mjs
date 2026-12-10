// ORB-95: contrato HTTP da prioridade sugerida, com Supabase e IA falsos.
// ORB-119: a categoria que vale vai como dica no prompt e é gravada com a sugestão (p_categoria); a resposta HTTP não muda.
import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, test } from 'node:test';
import { TOKEN, iniciarCenario } from './apoio/api.mjs';
import { SESSAO_INVALIDA, conferirJson, conferirPedido } from './apoio/conferir.mjs';
import { iniciarSupabaseFalso } from './apoio/supabase-falso.mjs';

const CHAVE_IA = 'sk-chave-ficticia-da-ia';
const NAO_ENCONTRADA = { error: 'nao_encontrada', mensagem: 'Ocorrência não encontrada.' };
const FALHA_CONSULTA = { error: 'falha_consulta', mensagem: 'Não foi possível carregar agora. Tente de novo.', recuperavel: true };

const CONSULTA_ESTADO = 'fila_ocorrencias?select=numero,sugestao_prioridade,prioridade_motivo,prioridade_desatualizada&id=eq.42';
const CONSULTA_RELATO = 'rpc/relato_para_prioridade?p_id=42';
const BASE = '0123456789abcdef0123456789abcdef';

const linha = (nivel = null, motivo = null, desatualizada = false) => ({
  numero: 'AC-0042', sugestao_prioridade: nivel, prioridade_motivo: motivo, prioridade_desatualizada: desatualizada,
});
const RELATO = {
  local: 'Garagem',
  descricao: 'Tem água no chão da garagem perto da vaga 30.',
  complementos: [{ pergunta: 'A água continua correndo?', resposta: 'Sim, está espalhando pela garagem.' }],
  base: BASE,
  categoria: 'hidraulica',
  categoria_nome: 'Vazamentos e hidráulica',
  peso_prioridade: 1,
};
const RELATO_SEM_CATEGORIA = { ...RELATO, complementos: [], categoria: null, categoria_nome: null, peso_prioridade: 0 };
const INDISPONIVEL = { numero: 'AC-0042', prioridade: { estado: 'indisponivel', nivel: null, nome: null, motivo: null } };

const respostaDaIa = (conteudo) => ({
  corpo: {
    choices: [{ message: { content: JSON.stringify(conteudo) } }],
    usage: { prompt_tokens: 500, completion_tokens: 40 },
  },
});

describe('POST /ocorrencias/{numero}/sugestao-prioridade', () => {
  let cenario;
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

  const sugerir = (numero = 'AC-0042', metodo = 'POST') =>
    cenario.api.pedir(`/ocorrencias/${numero}/sugestao-prioridade`, { method: metodo });

  test('vazamento ativo: grava a prioridade e responde 200 sugerida', async () => {
    cenario.supabase.responder({ corpo: [linha()] }, { corpo: [RELATO] }, { corpo: [linha('alta', 'A água continua espalhando.')] });
    ia.responder(respostaDaIa({ prioridade: 'alta', motivo: 'A água continua espalhando.' }));

    await conferirJson(await sugerir(), 200, {
      numero: 'AC-0042',
      prioridade: { estado: 'sugerida', nivel: 'alta', nome: 'Alta', motivo: 'A água continua espalhando.' },
    });

    const [estado, relato, gravacao] = cenario.supabase.pedidos;
    conferirPedido(estado, CONSULTA_ESTADO);
    conferirPedido(relato, CONSULTA_RELATO);
    conferirPedido(gravacao, 'rpc/registrar_sugestao_prioridade', { metodo: 'POST' });
    assert.deepEqual(JSON.parse(gravacao.corpo), {
      p_numero: 'AC-0042', p_nivel: 'alta', p_motivo: 'A água continua espalhando.', p_modelo: 'modelo-teste', p_base: BASE,
      p_categoria: 'hidraulica', p_falha: null,
    });

    // o pedido à IA: local, descrição e complementos delimitados, com a escala fechada; sem token, número nem base
    assert.equal(ia.pedidos.length, 1);
    const corpo = JSON.parse(ia.pedidos[0].corpo);
    assert.deepEqual(Object.keys(corpo), ['model', 'messages', 'response_format', 'reasoning_effort']);
    assert.equal(corpo.messages[1].content, [
      'Local: <<<Garagem>>>',
      'Descrição: <<<Tem água no chão da garagem perto da vaga 30.>>>',
      'Pergunta 1: <<<A água continua correndo?>>>',
      'Resposta 1: <<<Sim, está espalhando pela garagem.>>>',
      'Categoria: <<<Vazamentos e hidráulica>>>',
      'Sinal da categoria: verificar dano ativo ou interrupção sem alternativa',
    ].join('\n'));
    assert.deepEqual(corpo.response_format.json_schema.schema.properties.prioridade.enum,
      ['urgente', 'alta', 'media', 'baixa', 'revisao_humana']);
    for (const proibido of [TOKEN, 'AC-0042', BASE]) assert.ok(!ia.pedidos[0].corpo.includes(proibido), proibido);
    // ORB-119: a categoria vai pelo nome, entre os delimitadores; o slug não
    assert.ok(!ia.pedidos[0].corpo.includes('hidraulica'), 'slug');
  });

  test('lâmpada apagada sem categoria: "Média", com acento, e a gravação envia a categoria nula', async () => {
    cenario.supabase.responder({ corpo: [linha()] }, { corpo: [RELATO_SEM_CATEGORIA] },
      { corpo: [linha('media', 'Lâmpada apagada no hall.')] });
    ia.responder(respostaDaIa({ prioridade: 'media', motivo: 'Lâmpada apagada no hall.' }));
    await conferirJson(await sugerir(), 200, {
      numero: 'AC-0042',
      prioridade: { estado: 'sugerida', nivel: 'media', nome: 'Média', motivo: 'Lâmpada apagada no hall.' },
    });
    assert.equal(JSON.parse(cenario.supabase.pedidos[2].corpo).p_categoria, null);
  });

  test('informação insuficiente: 200 revisao_humana, sem nível', async () => {
    cenario.supabase.responder({ corpo: [linha()] }, { corpo: [RELATO] },
      { corpo: [linha('revisao_humana', 'O relato não diz qual é o problema.')] });
    ia.responder(respostaDaIa({ prioridade: 'revisao_humana', motivo: 'O relato não diz qual é o problema.' }));
    await conferirJson(await sugerir(), 200, {
      numero: 'AC-0042',
      prioridade: { estado: 'revisao_humana', nivel: null, nome: null, motivo: 'O relato não diz qual é o problema.' },
    });
  });

  test('já sugerida: devolve o estado atual sem chamar a IA', async () => {
    cenario.supabase.responder({ corpo: [linha('urgente', 'Cheiro forte de gás.')] });
    await conferirJson(await sugerir(), 200, {
      numero: 'AC-0042',
      prioridade: { estado: 'sugerida', nivel: 'urgente', nome: 'Urgente', motivo: 'Cheiro forte de gás.' },
    });
    assert.equal(cenario.supabase.pedidos.length, 1);
    assert.equal(ia.pedidos.length, 0);
  });

  test('relato alterado depois da análise: 200 desatualizada, sem chamar a IA', async () => {
    cenario.supabase.responder({ corpo: [linha('media', 'Lâmpada apagada.', true)] });
    await conferirJson(await sugerir(), 200, {
      numero: 'AC-0042', prioridade: { estado: 'desatualizada', nivel: null, nome: null, motivo: null },
    });
    assert.equal(ia.pedidos.length, 0);
  });

  // ORB-102: o terceiro item é a falha gravada com a tentativa
  for (const [nome, retornoIa, falha] of [
    ['IA com erro 500', { status: 500, corpo: { error: { message: 'falhou' } } }, 'temporaria'],
    ['IA fora do ar', { derrubar: true }, 'temporaria'],
    ['IA responde nível fora da escala', respostaDaIa({ prioridade: 'critica', motivo: 'Muito grave.' }), 'permanente'],
    ['IA responde sem motivo', respostaDaIa({ prioridade: 'alta', motivo: '' }), 'permanente'],
  ]) {
    test(`${nome}: responde 200 indisponivel e registra só a tentativa`, async () => {
      cenario.supabase.responder({ corpo: [linha()] }, { corpo: [RELATO] }, { corpo: [linha()] });
      ia.responder(retornoIa);
      await conferirJson(await sugerir(), 200, INDISPONIVEL);
      assert.deepEqual(JSON.parse(cenario.supabase.pedidos[2].corpo), {
        p_numero: 'AC-0042', p_nivel: null, p_motivo: null, p_modelo: 'modelo-teste', p_base: BASE, p_categoria: 'hidraulica',
        p_falha: falha,
      });
    });
  }

  test('falha ao gravar uma sugestão válida responde 503', async () => {
    cenario.supabase.responder({ corpo: [linha()] }, { corpo: [RELATO] }, { status: 500, corpo: { code: 'XX000' } });
    ia.responder(respostaDaIa({ prioridade: 'alta', motivo: 'Água espalhando.' }));
    await conferirJson(await sugerir(), 503, FALHA_CONSULTA);
  });

  for (const numero of ['AC-42', 'AC-00042', 'ac-0042', '42', 'AC-0042%20']) {
    test(`número fora do formato (${numero}) responde 404 sem consultar o banco`, async () => {
      await conferirJson(await sugerir(numero), 404, NAO_ENCONTRADA);
      assert.equal(cenario.supabase.pedidos.length, 0);
    });
  }

  test('ocorrência que não existe ou que a pessoa não enxerga (outro condomínio, prestador) responde 404', async () => {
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

  test('leitura do relato com erro do banco responde 503, sem chamar a IA', async () => {
    cenario.supabase.responder({ corpo: [linha()] }, { status: 500, corpo: { code: 'XX000' } });
    await conferirJson(await sugerir(), 503, FALHA_CONSULTA);
    assert.equal(ia.pedidos.length, 0);
  });
});

describe('POST /ocorrencias/{numero}/sugestao-prioridade sem IA configurada', () => {
  let cenario;
  before(async () => { cenario = await iniciarCenario(); });
  after(() => cenario.encerrar());

  test('responde 200 indisponivel, sem ler o relato e sem registrar tentativa', async () => {
    cenario.supabase.responder({ corpo: [linha()] });
    await conferirJson(await cenario.api.pedir('/ocorrencias/AC-0042/sugestao-prioridade', { method: 'POST' }), 200, INDISPONIVEL);
    assert.equal(cenario.supabase.pedidos.length, 1);
  });
});
