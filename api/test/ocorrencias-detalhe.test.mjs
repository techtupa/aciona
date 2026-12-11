// ORB-120: contrato do GET /ocorrencias/{numero}, com o Supabase falso.
// ORB-133: com o histórico e a conclusão. ORB-135: com em_incidente e prioridade.
import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, test } from 'node:test';
import { iniciarCenario } from './apoio/api.mjs';
import {
  CONSULTA_COM_FALHA, FALHA_CONSULTA, SESSAO_INVALIDA, SESSAO_RECUSADA,
  conferirJson, conferirPedido,
} from './apoio/conferir.mjs';

const CABECALHO = 'fila_ocorrencias?select=numero,condominio_id,condominio,local,resumo,status,criado_em&id=eq.42';
const VINCULO = 'vinculos?select=papel&condominio_id=eq.1';
const RELATO = 'ocorrencias?select=descricao,complementos:complementos_ocorrencia(ordem,pergunta,resposta)'
  + '&complementos.order=ordem&id=eq.42';
const REGISTRO = 'rpc/registro_da_ocorrencia?p_id=42';
const HISTORICO = 'rpc/historico_da_ocorrencia?p_id=42';
const PRIORIDADE_VIGENTE = 'rpc/prioridade_vigente_da_ocorrencia?p_id=42';
const ANDAMENTO = 'rpc/andamento_das_ocorrencias?p_ids=%7B42%7D';
const AUTORA = { usuario_id: '00000000-0000-0000-0000-0000000000a1', nome_completo: 'Marina Moradora Vista' };
const SINDICO = { usuario_id: '00000000-0000-0000-0000-0000000000a2', nome_completo: 'Sérgio Síndico Vista' };

const CONCLUSAO = { nota: 'Ralo desentupido.', autor: AUTORA, criado_em: '2026-12-08T19:00:00+00:00' };
const DECISAO = {
  nivel: 'alta',
  nome: 'Alta',
  justificativa: 'Água avançando.',
  autor: SINDICO,
  criado_em: '2026-12-08T12:00:00+00:00',
};
const PRIORIDADE_ESPERADA = {
  sugestao: { estado: 'sugerida', nivel: 'media', nome: 'Média', motivo: 'Água na rampa.' },
  vigente: { nivel: 'alta', nome: 'Alta' },
  origem: 'sindico',
  decisao: DECISAO,
  versao: 47,
};
const PRIORIDADE_VAZIA = {
  sugestao: { estado: 'indisponivel', nivel: null, nome: null, motivo: null },
  vigente: null,
  origem: null,
  decisao: null,
  versao: null,
};
const CONCLUSAO_MORADOR = { nota: 'Ralo desentupido.', criado_em: '2026-12-08T19:00:00+00:00' };
const HISTORICO_COMPLETO = [
  { tipo: 'registro', autor: AUTORA, criado_em: '2026-12-05T00:55:40.349123+00:00' },
  {
    tipo: 'prioridade',
    prioridade_anterior: { nivel: 'media', nome: 'Média' },
    prioridade_nova: { nivel: 'alta', nome: 'Alta' },
    justificativa: 'Água avançando.',
    autor: SINDICO,
    criado_em: '2026-12-08T12:00:00+00:00',
  },
  { tipo: 'conclusao', ...CONCLUSAO },
];

const NAO_ENCONTRADA = { error: 'nao_encontrada', mensagem: 'Ocorrência não encontrada.' };

const linha = {
  numero: 'AC-0042', condominio_id: 1, condominio: 'Vista', local: 'Rampa da garagem',
  resumo: 'Tem água na rampa da garagem', status: 'registrada', criado_em: '2026-12-05T00:55:40.349123+00:00',
};
const PARES = [
  { ordem: 1, pergunta: 'A água continua correndo?', resposta: 'Sim, desde cedo.' },
  { ordem: 2, pergunta: 'Quando começou?', resposta: 'Há uma hora.' },
];

describe('GET /ocorrencias/{numero}', () => {
  let cenario;
  before(async () => { cenario = await iniciarCenario(); });
  beforeEach(() => cenario.supabase.limpar());
  after(() => cenario.encerrar());

  const pedirDetalhe = (numero = 'AC-0042') => cenario.api.pedir(`/ocorrencias/${numero}`);
  const cabecalho = { corpo: [linha] };
  const sindico = { corpo: [{ papel: 'sindico' }] };
  const morador = { corpo: [{ papel: 'morador' }] };
  // O relato, o registro, o histórico e a prioridade vigente saem em paralelo.
  const doRelato = (retorno) => ({ ...retorno, para: '/ocorrencias?' });
  const doRegistro = (retorno) => ({ ...retorno, para: '/rpc/registro_da_ocorrencia' });
  const doHistorico = (retorno) => ({ ...retorno, para: '/rpc/historico_da_ocorrencia' });
  const doPrioridade = (retorno) => ({ ...retorno, para: '/rpc/prioridade_vigente_da_ocorrencia' });
  const historico = (lista = HISTORICO_COMPLETO, conclusao = CONCLUSAO) =>
    doHistorico({ corpo: [{ historico: lista, conclusao }] });
  const relato = (complementos, descricao = 'Tem água na rampa da garagem') =>
    doRelato({ corpo: [{ descricao, complementos }] });
  const registro = (registradoPor = AUTORA) => doRegistro({ corpo: [{ registrado_por: registradoPor }] });
  const prioridade = (dados = {
    prioridade_vigente: 'alta', prioridade_origem: 'sindico', peso_vigente: 3, decisao: DECISAO, versao: 47,
    sugestao_prioridade: 'media', prioridade_motivo: 'Água na rampa.', prioridade_desatualizada: false, em_incidente: false,
  }) => doPrioridade({ corpo: dados ? [dados] : [] });
  const conferirParalelas = () => {
    const [doBanco, doHist, doPri, doReg] = cenario.supabase.pedidos.slice(2).toSorted((a, b) => a.caminho.localeCompare(b.caminho));
    conferirPedido(doBanco, RELATO);
    conferirPedido(doHist, HISTORICO);
    conferirPedido(doPri, PRIORIDADE_VIGENTE);
    conferirPedido(doReg, REGISTRO);
  };

  for (const papel of ['morador', 'sindico']) {
    test(`${papel}: visibilidade da revisão de prioridade no mesmo relato`, async () => {
      const interno = papel === 'sindico';
      const andamento = { corpo: [{ id: 42, ultima_atualizacao: linha.criado_em, conclusao: null }] };
      cenario.supabase.responder(cabecalho, interno ? sindico : morador,
        ...(interno ? [relato([]), registro(), historico(), prioridade()] : [andamento]));
      const resposta = await pedirDetalhe();
      assert.equal(resposta.status, 200);
      const detalhe = await resposta.json();
      assert.equal(detalhe.papel, papel);
      assert.equal(Object.hasOwn(detalhe, 'prioridade'), interno);
      assert.equal(Object.hasOwn(detalhe, 'em_incidente'), interno);
      assert.equal((detalhe.historico ?? []).some(e => e.tipo === 'prioridade'), interno);
    });
  }

  for (const quantos of [0, 1, 2]) {
    test(`devolve o relato com ${quantos} par(es), na ordem do banco`, async () => {
      const complementos = PARES.slice(0, quantos);
      cenario.supabase.responder(cabecalho, sindico, relato(complementos), registro(), historico(), prioridade());
      await conferirJson(await pedirDetalhe(), 200, {
        papel: 'sindico', ...linha, descricao: 'Tem água na rampa da garagem', complementos, registrado_por: AUTORA,
        historico: HISTORICO_COMPLETO, conclusao: CONCLUSAO, em_incidente: false, prioridade: PRIORIDADE_ESPERADA,
      });
      assert.equal(cenario.supabase.pedidos.length, 6);
      conferirPedido(cenario.supabase.pedidos[0], CABECALHO);
      conferirPedido(cenario.supabase.pedidos[1], VINCULO);
      conferirParalelas();
    });
  }

  for (const [nome, retorno] of [
    ['ocorrência sem quem registrou', registro(null)], ['banco sem linha para o rpc', { corpo: [] }],
  ]) {
    test(`${nome} responde registrado_por null`, async () => {
      cenario.supabase.responder(cabecalho, sindico, relato([]), doRegistro(retorno), historico(), prioridade());
      await conferirJson(await pedirDetalhe(), 200, {
        papel: 'sindico', ...linha, descricao: 'Tem água na rampa da garagem', complementos: [], registrado_por: null,
        historico: HISTORICO_COMPLETO, conclusao: CONCLUSAO, em_incidente: false, prioridade: PRIORIDADE_ESPERADA,
      });
    });
  }

  test('devolve a descrição de 2000 caracteres inteira', async () => {
    const descricao = 'á'.repeat(2000);
    cenario.supabase.responder(cabecalho, sindico, relato([], descricao), registro(), historico(), prioridade());
    await conferirJson(await pedirDetalhe(), 200, {
      papel: 'sindico', ...linha, descricao, complementos: [], registrado_por: AUTORA,
      historico: HISTORICO_COMPLETO, conclusao: CONCLUSAO, em_incidente: false, prioridade: PRIORIDADE_ESPERADA,
    });
  });

  test('ocorrência antiga, sem eventos: o histórico só com o registro e conclusao null', async () => {
    const soRegistro = [HISTORICO_COMPLETO[0]];
    cenario.supabase.responder(cabecalho, sindico, relato([]), registro(), historico(soRegistro, null), prioridade());
    await conferirJson(await pedirDetalhe(), 200, {
      papel: 'sindico', ...linha, descricao: 'Tem água na rampa da garagem', complementos: [], registrado_por: AUTORA,
      historico: soRegistro, conclusao: null, em_incidente: false, prioridade: PRIORIDADE_ESPERADA,
    });
  });

  test('ocorrência em incidente devolve em_incidente true e sem linha na prioridade vigente devolve indisponivel', async () => {
    cenario.supabase.responder(
      cabecalho,
      sindico,
      relato([]),
      registro(),
      historico(),
      prioridade({
        prioridade_vigente: null, prioridade_origem: null, peso_vigente: 0, decisao: null, versao: null,
        sugestao_prioridade: null, prioridade_motivo: null, prioridade_desatualizada: false, em_incidente: true,
      }),
    );
    await conferirJson(await pedirDetalhe(), 200, {
      papel: 'sindico', ...linha, descricao: 'Tem água na rampa da garagem', complementos: [], registrado_por: AUTORA,
      historico: HISTORICO_COMPLETO, conclusao: CONCLUSAO, em_incidente: true, prioridade: PRIORIDADE_VAZIA,
    });
  });

  test('banco sem linha na prioridade vigente devolve em_incidente false e prioridade indisponivel', async () => {
    cenario.supabase.responder(cabecalho, sindico, relato([]), registro(), historico(), doPrioridade({ corpo: [] }));
    await conferirJson(await pedirDetalhe(), 200, {
      papel: 'sindico', ...linha, descricao: 'Tem água na rampa da garagem', complementos: [], registrado_por: AUTORA,
      historico: HISTORICO_COMPLETO, conclusao: CONCLUSAO, em_incidente: false, prioridade: PRIORIDADE_VAZIA,
    });
  });

  test('banco sem linha para o histórico responde historico e conclusao null', async () => {
    cenario.supabase.responder(cabecalho, sindico, relato([]), registro(), doHistorico({ corpo: [] }), prioridade());
    await conferirJson(await pedirDetalhe(), 200, {
      papel: 'sindico', ...linha, descricao: 'Tem água na rampa da garagem', complementos: [], registrado_por: AUTORA,
      historico: null, conclusao: null, em_incidente: false, prioridade: PRIORIDADE_ESPERADA,
    });
  });

  test('morador que registrou responde 200 só com os campos de consulta', async () => {
    const emAndamento = { ...linha, status: 'em_andamento' };
    cenario.supabase.responder(
      { corpo: [emAndamento] },
      morador,
      { corpo: [{ id: 42, ultima_atualizacao: '2026-12-08T10:00:00+00:00', conclusao: null }] },
    );
    await conferirJson(await pedirDetalhe(), 200, {
      papel: 'morador', ...emAndamento, ultima_atualizacao: '2026-12-08T10:00:00+00:00', conclusao: null,
    });
    assert.equal(cenario.supabase.pedidos.length, 3);
    conferirPedido(cenario.supabase.pedidos[0], CABECALHO);
    conferirPedido(cenario.supabase.pedidos[1], VINCULO);
    conferirPedido(cenario.supabase.pedidos[2], ANDAMENTO);
  });

  test('morador: resolvida com conclusao traz nota e criado_em, sem autor', async () => {
    const resolvida = { ...linha, status: 'resolvida' };
    cenario.supabase.responder(
      { corpo: [resolvida] },
      morador,
      { corpo: [{ id: 42, ultima_atualizacao: CONCLUSAO_MORADOR.criado_em, conclusao: CONCLUSAO_MORADOR }] },
    );
    await conferirJson(await pedirDetalhe(), 200, {
      papel: 'morador', ...resolvida, ultima_atualizacao: CONCLUSAO_MORADOR.criado_em, conclusao: CONCLUSAO_MORADOR,
    });
    assert.equal(cenario.supabase.pedidos.length, 3);
  });

  test('morador: função de andamento sem linha responde 404', async () => {
    cenario.supabase.responder(cabecalho, morador, { corpo: [] });
    await conferirJson(await pedirDetalhe(), 404, NAO_ENCONTRADA);
    assert.equal(cenario.supabase.pedidos.length, 3);
  });

  for (const [nome, vinculos] of [['prestador', [{ papel: 'prestador' }]], ['sem vínculo', []]]) {
    test(`${nome} depois do cabeçalho responde 404 sem ler mais nada`, async () => {
      cenario.supabase.responder(cabecalho, { corpo: vinculos });
      await conferirJson(await pedirDetalhe(), 404, NAO_ENCONTRADA);
      assert.equal(cenario.supabase.pedidos.length, 2);
      conferirPedido(cenario.supabase.pedidos[1], VINCULO);
    });
  }

  // A RLS esconde a linha nos três casos; para a API são a mesma resposta vazia.
  for (const quem of ['número que não existe', 'ocorrência de outro condomínio', 'prestador']) {
    test(`${quem} responde 404 e não consulta mais nada`, async () => {
      cenario.supabase.responder({ corpo: [] });
      await conferirJson(await pedirDetalhe(), 404, NAO_ENCONTRADA);
      assert.equal(cenario.supabase.pedidos.length, 1);
      conferirPedido(cenario.supabase.pedidos[0], CABECALHO);
    });
  }

  for (const numero of ['1', 'AC-42', 'AC-00042', 'ac-0042', 'AC-0000']) {
    test(`número malformado (${numero}) responde 404 sem consultar o banco`, async () => {
      await conferirJson(await pedirDetalhe(numero), 404, NAO_ENCONTRADA);
      assert.equal(cenario.supabase.pedidos.length, 0);
    });
  }

  test('relato que some entre as leituras responde 404', async () => {
    cenario.supabase.responder(cabecalho, sindico, doRelato({ corpo: [] }), registro(), historico(), prioridade());
    await conferirJson(await pedirDetalhe(), 404, NAO_ENCONTRADA);
    assert.equal(cenario.supabase.pedidos.length, 6);
    conferirParalelas();
  });

  // total: o relato, o registro, o histórico e a prioridade saem juntos, então a falha de um não impede o pedido dos outros.
  for (const [consulta, responder, total] of [
    ['da fila', (falha) => [falha], 1],
    ['do vínculo', (falha) => [cabecalho, falha], 2],
    ['do relato', (falha) => [cabecalho, sindico, doRelato(falha), registro(), historico(), prioridade()], 6],
    ['de quem registrou', (falha) => [cabecalho, sindico, relato([]), doRegistro(falha), historico(), prioridade()], 6],
    ['do histórico', (falha) => [cabecalho, sindico, relato([]), registro(), doHistorico(falha), prioridade()], 6],
    ['da prioridade vigente', (falha) => [cabecalho, sindico, relato([]), registro(), historico(), doPrioridade(falha)], 6],
    ['do andamento', (falha) => [cabecalho, morador, falha], 3],
  ]) {
    for (const [nome, retorno] of SESSAO_RECUSADA) {
      test(`sessão expirada na consulta ${consulta} (${nome}) responde 401`, async () => {
        cenario.supabase.responder(...responder(retorno));
        await conferirJson(await pedirDetalhe(), 401, SESSAO_INVALIDA);
        assert.equal(cenario.supabase.pedidos.length, total);
      });
    }

    for (const [nome, retorno] of CONSULTA_COM_FALHA) {
      test(`${nome} na consulta ${consulta} responde 503`, async () => {
        cenario.supabase.responder(...responder(retorno));
        await conferirJson(await pedirDetalhe(), 503, FALHA_CONSULTA);
        assert.equal(cenario.supabase.pedidos.length, total);
      });
    }
  }
});
