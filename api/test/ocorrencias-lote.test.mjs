// ORB-98: o lote de sugestões pendentes ao abrir a fila, pelo HTTP, com Supabase e IA falsos.
// A fila responde primeiro e igual em todos os casos; o lote roda depois, sem a fila esperar por ele.
import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, test } from 'node:test';
import { iniciarCenario } from './apoio/api.mjs';
import { conferirPedido } from './apoio/conferir.mjs';
import { iniciarSupabaseFalso } from './apoio/supabase-falso.mjs';

const IA = (url) => ({ OPENAI_BASE_URL: `${url}/v1`, OPENAI_API_KEY: 'sk-chave-ficticia-da-ia', OPENAI_MODEL: 'modelo-teste' });

const LINHA = {
  numero: 'AC-0001', categoria: null, local: 'Teto', resumo: 'Mancha de água',
  status: 'registrada', origem: 'formulario', criado_em: '2026-11-19T12:00:00Z',
  classificacao: 'a_classificar', categoria_slug: null, sugestao_slug: null, sugestao_nome: null, sugestao_motivo: null,
  sugestao_prioridade: null, prioridade_motivo: null, prioridade_desatualizada: false,
  prioridade_vigente: null, prioridade_origem: null,
};
const FILA_ESPERADA = {
  condominio_id: 1, papel: 'sindico', pagina: 1, por_pagina: 20, total: 1,
  ocorrencias: [{
    numero: 'AC-0001', categoria: null, local: 'Teto', resumo: 'Mancha de água',
    status: 'registrada', origem: 'formulario', criado_em: '2026-11-19T12:00:00Z',
    classificacao: { estado: 'a_classificar', sugestao: null, categoria: null },
    prioridade: { estado: 'indisponivel', nivel: null, nome: null, motivo: null },
    prioridade_vigente: null,
    responsavel: null,
  }],
};
const vinculo = (papel = 'sindico') => ({ corpo: [{ papel }] });
const fila = { cabecalhos: { 'Content-Range': '0-0/1' }, corpo: [LINHA] };
const filaMorador = {
  cabecalhos: { 'Content-Range': '0-0/1' },
  corpo: [{
    id: 1, numero: 'AC-0001', local: 'Teto', resumo: 'Mancha de água',
    status: 'registrada', criado_em: '2026-11-19T12:00:00Z', ultima_atualizacao: '2026-11-19T12:00:00Z',
  }],
};

// O lote de uma ocorrência reservada: reserva, estado, relato, catálogo e gravação.
const LOTE_DE_UMA = [
  { corpo: [{ numero: 'AC-0042', tipo: 'categoria', tentativa: 1 }] },
  { corpo: [{ ...LINHA, numero: 'AC-0042' }] },
  { corpo: [{ local: 'Rampa da garagem', descricao: 'O ralo transbordou.' }] },
  { corpo: [{ slug: 'hidraulica', nome: 'Vazamentos e hidráulica' }, { slug: 'outros', nome: 'Outros' }] },
  { corpo: [{ ...LINHA, numero: 'AC-0042', classificacao: 'a_classificar' }] },
];
const respostaDaIa = (atraso = 0) => ({
  atraso,
  corpo: {
    choices: [{ message: { content: JSON.stringify({ categoria: 'hidraulica', motivo: 'Ralo transbordando.' }) } }],
    usage: { prompt_tokens: 400, completion_tokens: 30 },
  },
});

async function aguardar(condicao, mensagem, prazo = 3000) {
  const fim = Date.now() + prazo;
  while (!condicao()) {
    if (Date.now() > fim) assert.fail(mensagem);
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}
const pausa = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const caminhos = (supabase) => supabase.pedidos.map((p) => p.caminho.replace('/rest/v1/', '').split('?')[0]);

describe('GET /ocorrencias com a IA ligada: lote de sugestões pendentes', () => {
  let cenario;
  let ia;
  before(async () => {
    ia = await iniciarSupabaseFalso();
    cenario = await iniciarCenario(IA(ia.url));
  });
  beforeEach(() => {
    cenario.supabase.limpar();
    ia.limpar();
  });
  after(async () => {
    await cenario.encerrar();
    await ia.encerrar();
  });

  const pedirFila = (consulta = 'condominio_id=1') => cenario.api.pedir(`/ocorrencias?${consulta}`);

  test('o lote da fila respeita o idioma do pedido', async () => {
    cenario.supabase.responder(vinculo(), fila, ...LOTE_DE_UMA);
    ia.responder(respostaDaIa(0));
    await cenario.api.pedir('/ocorrencias?condominio_id=1', { headers: { 'Accept-Language': 'en' } });
    await aguardar(() => cenario.supabase.pedidos.length === 7, 'o lote deveria terminar a gravação');
    assert.match(JSON.parse(ia.pedidos[0].corpo).messages[0].content, /in English/);
  });

  test('síndico na primeira página: a fila responde antes da IA, e o lote reserva e grava depois', async () => {
    cenario.supabase.responder(vinculo(), fila, ...LOTE_DE_UMA);
    ia.responder(respostaDaIa(800));

    const resposta = await pedirFila();
    assert.equal(resposta.status, 200);
    assert.deepEqual(await resposta.json(), FILA_ESPERADA);
    assert.equal(caminhos(cenario.supabase).includes('rpc/registrar_sugestao_categoria'), false,
      'a fila respondeu sem esperar a IA');

    await aguardar(() => cenario.supabase.pedidos.length === 7, 'o lote deveria terminar a gravação');
    assert.deepEqual(caminhos(cenario.supabase), [
      'vinculos', 'fila_ocorrencias', 'rpc/reservar_sugestoes_pendentes',
      'fila_ocorrencias', 'ocorrencias', 'categorias', 'rpc/registrar_sugestao_categoria',
    ]);
    const reserva = cenario.supabase.pedidos[2];
    conferirPedido(reserva, 'rpc/reservar_sugestoes_pendentes', { metodo: 'POST' });
    assert.deepEqual(JSON.parse(reserva.corpo), { p_condominio_id: 1, p_limite: 5 });
    assert.equal(ia.pedidos.length, 1);
  });

  test('IA com erro: a fila responde igual e o lote registra só a tentativa', async () => {
    cenario.supabase.responder(vinculo(), fila, ...LOTE_DE_UMA);
    ia.responder({ status: 500, corpo: { error: { message: 'fora do ar' } } });

    const resposta = await pedirFila();
    assert.deepEqual(await resposta.json(), FILA_ESPERADA);
    await aguardar(() => cenario.supabase.pedidos.length === 7, 'o lote deveria registrar a tentativa');
    assert.deepEqual(JSON.parse(cenario.supabase.pedidos[6].corpo), {
      p_numero: 'AC-0042', p_slug: null, p_motivo: null, p_modelo: 'modelo-teste', p_falha: 'temporaria',
    });
  });

  test('morador: a fila responde e nenhum lote é aberto', async () => {
    cenario.supabase.responder(vinculo('morador'), filaMorador);
    const resposta = await pedirFila();
    assert.equal((await resposta.json()).papel, 'morador');
    await pausa(150);
    assert.deepEqual(caminhos(cenario.supabase), ['vinculos', 'rpc/minhas_ocorrencias']);
    assert.equal(ia.pedidos.length, 0);
  });

  test('síndico na página 2: nenhum lote é aberto', async () => {
    cenario.supabase.responder(vinculo(), { cabecalhos: { 'Content-Range': '20-20/21' }, corpo: [LINHA] });
    const resposta = await pedirFila('condominio_id=1&pagina=2');
    assert.equal(resposta.status, 200);
    await pausa(150);
    assert.deepEqual(caminhos(cenario.supabase), ['vinculos', 'fila_ocorrencias']);
  });

  test('duas aberturas seguidas do mesmo condomínio: só um lote por vez', async () => {
    // ordem de chegada: a segunda abertura chega antes da gravação do primeiro lote
    cenario.supabase.responder(vinculo(), fila, ...LOTE_DE_UMA.slice(0, 4), vinculo(), fila, LOTE_DE_UMA[4]);
    ia.responder(respostaDaIa(500));

    assert.equal((await pedirFila()).status, 200);
    await aguardar(() => ia.pedidos.length === 1, 'o primeiro lote deveria chamar a IA');
    // a segunda abertura chega com o primeiro lote esperando a IA
    assert.deepEqual(await (await pedirFila()).json(), FILA_ESPERADA);
    await aguardar(() => caminhos(cenario.supabase).includes('rpc/registrar_sugestao_categoria'), 'o primeiro lote deveria gravar');
    await pausa(100);
    assert.equal(caminhos(cenario.supabase).filter((c) => c === 'rpc/reservar_sugestoes_pendentes').length, 1);
    assert.equal(ia.pedidos.length, 1);
  });

  test('sessão recusada no meio do lote: para, sem derrubar a API', async () => {
    cenario.supabase.responder(
      vinculo(), fila,
      { corpo: [{ numero: 'AC-0042', tipo: 'categoria', tentativa: 1 }, { numero: 'AC-0043', tipo: 'categoria', tentativa: 1 }] },
      { status: 401, corpo: { message: 'JWT expired' } },
    );
    assert.equal((await pedirFila()).status, 200);
    await aguardar(() => cenario.supabase.pedidos.length === 4, 'o lote deveria tentar a primeira');
    await pausa(150);
    assert.equal(cenario.supabase.pedidos.length, 4, 'a segunda reservada não é tentada');
    assert.equal(ia.pedidos.length, 0);

    // a API continua de pé
    cenario.supabase.responder(vinculo('morador'), filaMorador);
    assert.equal((await pedirFila()).status, 200);
  });
});

describe('GET /ocorrencias com a IA desligada', () => {
  let cenario;
  before(async () => { cenario = await iniciarCenario(); });
  beforeEach(() => cenario.supabase.limpar());
  after(() => cenario.encerrar());

  test('síndico na primeira página: a fila responde igual e nada é reservado', async () => {
    cenario.supabase.responder(vinculo(), fila);
    const resposta = await cenario.api.pedir('/ocorrencias?condominio_id=1');
    assert.deepEqual(await resposta.json(), FILA_ESPERADA);
    await pausa(150);
    assert.deepEqual(caminhos(cenario.supabase), ['vinculos', 'fila_ocorrencias']);
  });
});
