// ORB-91 (PR 2): o analisar com a IA, no serviço, com o repositório e a IA falsos. Os candidatos vêm do banco;
// a IA só é chamada com pelo menos 2 candidatos, pelo menos 1 fora de sugestão pendente e algum relato novo desde a
// última análise do condomínio. Falha da IA nunca vira erro: responde analisada false e tenta de novo na próxima.
import assert from 'node:assert/strict';
import { beforeEach, describe, test } from 'node:test';
import { criarServicoAgrupamento } from '../src/agrupamento/servico.mjs';
import { formatoResposta, montarMensagens } from '../src/agrupamento/sugestao-agrupamento.mjs';

const BASE = 'a'.repeat(32);
const candidato = (n, extras = {}) => ({
  numero: `AC-03${n}`, local: `Garagem ${n}`, descricao: `Água no piso ${n}`, categoria: null,
  criado_em: `2026-12-08T1${n % 10}:00:00+00:00`, em_sugestao_pendente: false, ...extras,
});
const CANDIDATOS = [candidato(60), candidato(61), candidato(63)];
const SUGESTAO = {
  id: 9, titulo: 'Alagamento na garagem', motivo: 'Água no subsolo.', base: BASE, criado_em: '2026-12-08T18:00:00+00:00',
  relatos: [{ numero: 'AC-0360', local: 'Garagem 60', resumo: 'Água no piso 60', status: 'registrada', criado_em: '2026-12-08T10:00:00+00:00' }],
};
const GRUPO = { agrupar: true, relatos: ['AC-0360', 'AC-0361'], titulo: 'Alagamento na garagem', motivo: 'Água no subsolo.' };
const IA_OK = (dados = GRUPO) => ({
  status: 'ok', conteudo: JSON.stringify(dados), usage: { prompt_tokens: 900, completion_tokens: 40 }, duracaoMs: 1200,
});
const recusa = (code) => ({ erro: { status: 400, corpo: { code, message: 'recusa' } } });

// Cada método devolve, na ordem, as respostas da lista; a última se repete.
function repositorioFalso(respostas) {
  const chamadas = [];
  const metodo = (nome) => async (...argumentos) => {
    chamadas.push([nome, ...argumentos]);
    const lista = respostas[nome];
    return lista.length > 1 ? lista.shift() : lista[0];
  };
  return {
    chamadas,
    nomes: () => chamadas.map(([nome]) => nome),
    listarSugestoes: metodo('listarSugestoes'),
    listarCandidatos: metodo('listarCandidatos'),
    registrar: metodo('registrar'),
    confirmar: metodo('confirmar'),
    rejeitar: metodo('rejeitar'),
  };
}

function iaFalsa(...resultados) {
  const chamadas = [];
  return {
    ativa: true,
    modelo: 'modelo-teste',
    chamadas,
    async completar(pedido) {
      chamadas.push(pedido);
      const resultado = resultados.length > 1 ? resultados.shift() : resultados[0];
      return typeof resultado === 'function' ? resultado() : resultado;
    },
  };
}

const padrao = (extras = {}) => ({
  listarSugestoes: [{ dados: [SUGESTAO] }],
  listarCandidatos: [{ dados: CANDIDATOS }],
  registrar: [{ dados: [{ sugestao_id: 9, alterado: true }] }],
  ...extras,
});

let linhas;
beforeEach((t) => {
  linhas = [];
  t.mock.method(console, 'log', (texto) => linhas.push(texto));
  t.mock.method(console, 'error', () => {});
});
const telemetria = () => linhas.map((texto) => JSON.parse(texto)).filter((l) => l.evento === 'sugestao_agrupamento');

describe('analisar: quando a IA não é chamada', () => {
  test('com a IA desligada, só devolve as pendentes, sem ler os candidatos', async () => {
    for (const ia of [undefined, { ativa: false, modelo: null, completar: async () => assert.fail('chamou a IA') }]) {
      const repositorio = repositorioFalso(padrao());
      assert.deepEqual(await criarServicoAgrupamento(repositorio, ia).analisar('tk', 1), { analisada: false, sugestoes: [SUGESTAO] });
      assert.deepEqual(repositorio.chamadas, [['listarSugestoes', 'tk', 1]]);
    }
  });

  for (const [nome, candidatos] of [
    ['sem candidatos', []],
    ['com 1 candidato só', [candidato(60)]],
    ['com todos numa sugestão pendente', CANDIDATOS.map((c) => ({ ...c, em_sugestao_pendente: true }))],
  ]) {
    test(`${nome}, responde analisada false sem chamar a IA`, async () => {
      const repositorio = repositorioFalso(padrao({ listarCandidatos: [{ dados: candidatos }] }));
      const ia = iaFalsa(IA_OK());
      assert.deepEqual(await criarServicoAgrupamento(repositorio, ia).analisar('tk', 1), { analisada: false, sugestoes: [SUGESTAO] });
      assert.equal(ia.chamadas.length, 0);
      assert.deepEqual(repositorio.nomes(), ['listarCandidatos', 'listarSugestoes']);
      assert.deepEqual(telemetria(), []);
    });
  }

  test('com 1 fora de pendente entre os candidatos, chama', async () => {
    const candidatos = [{ ...candidato(60), em_sugestao_pendente: true }, { ...candidato(61), em_sugestao_pendente: true }, candidato(63)];
    const ia = iaFalsa(IA_OK());
    await criarServicoAgrupamento(repositorioFalso(padrao({ listarCandidatos: [{ dados: candidatos }] })), ia).analisar('tk', 1);
    assert.equal(ia.chamadas.length, 1);
  });

  test('sem relato novo desde a última análise, não chama de novo', async () => {
    const ia = iaFalsa(IA_OK());
    const servico = criarServicoAgrupamento(repositorioFalso(padrao({
      listarCandidatos: [{ dados: CANDIDATOS }, { dados: [...CANDIDATOS].reverse() }],
    })), ia);
    assert.equal((await servico.analisar('tk', 1)).analisada, true);
    assert.deepEqual(await servico.analisar('tk', 1), { analisada: false, sugestoes: [SUGESTAO] });
    assert.equal(ia.chamadas.length, 1, 'os mesmos candidatos, em outra ordem, não chamam de novo');
  });

  test('com um relato novo, chama de novo; cada condomínio tem a sua última análise', async () => {
    const ia = iaFalsa(IA_OK());
    const servico = criarServicoAgrupamento(repositorioFalso(padrao({
      listarCandidatos: [{ dados: CANDIDATOS }, { dados: [...CANDIDATOS, candidato(64)] }, { dados: CANDIDATOS }],
    })), ia);
    await servico.analisar('tk', 1);
    await servico.analisar('tk', 1);
    await servico.analisar('tk', 2);
    assert.equal(ia.chamadas.length, 3);
  });

  test('duas análises ao mesmo tempo no mesmo condomínio: a segunda não chama a IA', async () => {
    let liberar;
    const ia = iaFalsa(() => new Promise((resolve) => { liberar = () => resolve(IA_OK()); }));
    const servico = criarServicoAgrupamento(repositorioFalso(padrao()), ia);
    const primeira = servico.analisar('tk', 1);
    await new Promise((resolve) => setImmediate(resolve));
    assert.deepEqual(await servico.analisar('tk', 1), { analisada: false, sugestoes: [SUGESTAO] });
    liberar();
    assert.equal((await primeira).analisada, true);
    assert.equal(ia.chamadas.length, 1);
  });
});

describe('analisar: com a IA', () => {
  test('manda os candidatos, grava o grupo e devolve as pendentes de depois', async () => {
    const repositorio = repositorioFalso(padrao());
    const ia = iaFalsa(IA_OK());
    assert.deepEqual(await criarServicoAgrupamento(repositorio, ia).analisar('tk', 1), { analisada: true, sugestoes: [SUGESTAO] });
    assert.deepEqual(ia.chamadas, [{ mensagens: montarMensagens(CANDIDATOS), formato: formatoResposta(['AC-0360', 'AC-0361', 'AC-0363']) }]);
    assert.deepEqual(repositorio.chamadas, [
      ['listarCandidatos', 'tk', 1],
      ['registrar', 'tk', 1, ['AC-0360', 'AC-0361'], 'Alagamento na garagem', 'Água no subsolo.'],
      ['listarSugestoes', 'tk', 1],
    ]);
  });

  test('sem grupo, não grava, e a análise conta: os mesmos candidatos não chamam de novo', async () => {
    const repositorio = repositorioFalso(padrao());
    const ia = iaFalsa(IA_OK({ agrupar: false, relatos: [], titulo: '', motivo: '' }));
    const servico = criarServicoAgrupamento(repositorio, ia);
    assert.deepEqual(await servico.analisar('tk', 1), { analisada: true, sugestoes: [SUGESTAO] });
    assert.ok(!repositorio.nomes().includes('registrar'));
    await servico.analisar('tk', 1);
    assert.equal(ia.chamadas.length, 1);
  });

  for (const [nome, resultadoIa] of [
    ['timeout', { status: 'timeout', conteudo: null, usage: null, duracaoMs: 10000 }],
    ['429', { status: 'erro_http', conteudo: null, usage: null, duracaoMs: 300, erro: { http: 429, mensagem: 'limite' } }],
    ['500', { status: 'erro_http', conteudo: null, usage: null, duracaoMs: 300, erro: { http: 500, mensagem: 'erro' } }],
    ['falha de rede', { status: 'erro_http', conteudo: null, usage: null, duracaoMs: 300, erro: { http: null, mensagem: 'rede' } }],
    ['resposta sem conteúdo', { status: 'resposta_invalida', conteudo: null, usage: null, duracaoMs: 300 }],
    ['resposta fora da lista', IA_OK({ ...GRUPO, relatos: ['AC-0360', 'AC-9999'] })],
  ]) {
    test(`${nome}: analisada false, sem gravar e sem erro; a próxima abertura tenta de novo`, async () => {
      const repositorio = repositorioFalso(padrao());
      const ia = iaFalsa(resultadoIa);
      const servico = criarServicoAgrupamento(repositorio, ia);
      assert.deepEqual(await servico.analisar('tk', 1), { analisada: false, sugestoes: [SUGESTAO] });
      assert.ok(!repositorio.nomes().includes('registrar'));
      await servico.analisar('tk', 1);
      assert.equal(ia.chamadas.length, 2);
    });
  }

  for (const [nome, gravacao, resultado] of [
    ['a sugestão nasce ou cresce', { dados: [{ sugestao_id: 9, alterado: true }] }, 'gravada'],
    ['a sugestão já tinha esses relatos', { dados: [{ sugestao_id: 9, alterado: false }] }, 'sem_mudanca'],
    ['o grupo toca duas pendentes ou já foi rejeitado', { dados: [{ sugestao_id: null, alterado: false }] }, 'nao_gravou'],
    ['um relato mudou no meio (23505)', recusa('23505'), 'nao_gravou'],
    ['um relato deixou de servir (22023)', recusa('22023'), 'nao_gravou'],
    ['o banco caiu na gravação', { falha: 'falha_gravacao' }, 'nao_gravou'],
    ['erro desconhecido do banco', recusa('XX000'), 'nao_gravou'],
  ]) {
    test(`${nome}: responde analisada true com as pendentes (${resultado})`, async () => {
      const repositorio = repositorioFalso(padrao({ registrar: [gravacao] }));
      assert.deepEqual(await criarServicoAgrupamento(repositorio, iaFalsa(IA_OK())).analisar('tk', 1),
        { analisada: true, sugestoes: [SUGESTAO] });
      assert.equal(telemetria()[0].resultado, resultado);
    });
  }

  test('a gravação recusada com 42501 responde sem_acesso e não conta como análise: a próxima chama a IA de novo', async () => {
    const repositorio = repositorioFalso(padrao({ registrar: [recusa('42501'), { dados: [{ sugestao_id: 9, alterado: true }] }] }));
    const ia = iaFalsa(IA_OK());
    const servico = criarServicoAgrupamento(repositorio, ia);
    assert.deepEqual(await servico.analisar('tk', 1), { falha: 'sem_acesso' });
    assert.deepEqual(await servico.analisar('tk', 1), { analisada: true, sugestoes: [SUGESTAO] });
    assert.equal(ia.chamadas.length, 2);
  });

  test('um grupo só com relatos já em sugestão pendente vira sem grupo: não grava', async () => {
    const candidatos = [{ ...candidato(60), em_sugestao_pendente: true }, { ...candidato(61), em_sugestao_pendente: true }, candidato(63)];
    const repositorio = repositorioFalso(padrao({ listarCandidatos: [{ dados: candidatos }] }));
    assert.deepEqual(await criarServicoAgrupamento(repositorio, iaFalsa(IA_OK())).analisar('tk', 1), { analisada: true, sugestoes: [SUGESTAO] });
    assert.ok(!repositorio.nomes().includes('registrar'));
    assert.deepEqual(telemetria().map(({ relatos, resultado }) => ({ relatos, resultado })), [{ relatos: 0, resultado: 'sem_grupo' }]);
  });

  test('um grupo com um relato pendente e um fora de pendente grava (a pendente cresce no banco)', async () => {
    const candidatos = [{ ...candidato(60), em_sugestao_pendente: true }, candidato(61), candidato(63)];
    const repositorio = repositorioFalso(padrao({ listarCandidatos: [{ dados: candidatos }] }));
    await criarServicoAgrupamento(repositorio, iaFalsa(IA_OK())).analisar('tk', 1);
    assert.ok(repositorio.nomes().includes('registrar'));
  });
});

// Revisão do #92: o grupo só de pendentes e o grupo que o banco não grava (sugestão nula: rejeitado ou tocando duas
// pendentes) não contam como análise na primeira vez. Com o mesmo conjunto, a IA tem 1 nova tentativa; na segunda,
// a análise conta. Relato novo é um número que não estava entre os candidatos da última análise.
describe('analisar: nova tentativa e relato novo', () => {
  const PENDENTES_E_NOVOS = [
    candidato(60, { em_sugestao_pendente: true }), candidato(61, { em_sugestao_pendente: true }), candidato(63), candidato(64),
  ];
  const SO_PENDENTES = IA_OK(GRUPO);
  const NOVOS = IA_OK({ ...GRUPO, relatos: ['AC-0363', 'AC-0364'], titulo: 'Interfone sem sinal' });

  test('pendente mais dois novos: o grupo só de pendentes não conta, e a nova tentativa grava os dois novos', async () => {
    const repositorio = repositorioFalso(padrao({ listarCandidatos: [{ dados: PENDENTES_E_NOVOS }] }));
    const ia = iaFalsa(SO_PENDENTES, NOVOS);
    const servico = criarServicoAgrupamento(repositorio, ia);
    assert.deepEqual(await servico.analisar('tk', 1), { analisada: true, sugestoes: [SUGESTAO] });
    assert.ok(!repositorio.nomes().includes('registrar'));
    assert.deepEqual(await servico.analisar('tk', 1), { analisada: true, sugestoes: [SUGESTAO] });
    assert.equal(ia.chamadas.length, 2);
    assert.deepEqual(repositorio.chamadas.filter(([nome]) => nome === 'registrar'),
      [['registrar', 'tk', 1, ['AC-0363', 'AC-0364'], 'Interfone sem sinal', 'Água no subsolo.']]);
    await servico.analisar('tk', 1);
    assert.equal(ia.chamadas.length, 2, 'depois da gravação, o mesmo conjunto não chama de novo');
  });

  test('pendente mais dois novos: só de pendentes duas vezes com o mesmo conjunto, a segunda conta e a terceira não chama', async () => {
    const repositorio = repositorioFalso(padrao({ listarCandidatos: [{ dados: PENDENTES_E_NOVOS }] }));
    const ia = iaFalsa(SO_PENDENTES);
    const servico = criarServicoAgrupamento(repositorio, ia);
    for (let vez = 0; vez < 3; vez += 1) await servico.analisar('tk', 1);
    assert.equal(ia.chamadas.length, 2);
    assert.ok(!repositorio.nomes().includes('registrar'));
  });

  test('grupo rejeitado (sugestão nula): 1 nova tentativa com o mesmo conjunto, depois para', async () => {
    const repositorio = repositorioFalso(padrao({ registrar: [{ dados: [{ sugestao_id: null, alterado: false }] }] }));
    const ia = iaFalsa(IA_OK());
    const servico = criarServicoAgrupamento(repositorio, ia);
    for (let vez = 0; vez < 4; vez += 1) {
      assert.deepEqual(await servico.analisar('tk', 1), { analisada: vez < 2, sugestoes: [SUGESTAO] });
    }
    assert.equal(ia.chamadas.length, 2);
    assert.deepEqual(telemetria().map(({ resultado }) => resultado), ['nao_gravou', 'nao_gravou']);
  });

  test('grupo rejeitado e, antes da nova tentativa, um relato novo: chama, e o conjunto novo ganha a sua nova tentativa', async () => {
    const repositorio = repositorioFalso(padrao({
      listarCandidatos: [{ dados: CANDIDATOS }, { dados: [...CANDIDATOS, candidato(64)] }],
      registrar: [{ dados: [{ sugestao_id: null, alterado: false }] }],
    }));
    const ia = iaFalsa(IA_OK());
    const servico = criarServicoAgrupamento(repositorio, ia);
    for (let vez = 0; vez < 4; vez += 1) await servico.analisar('tk', 1);
    assert.equal(ia.chamadas.length, 3);
  });

  test('outros resultados da gravação contam na primeira vez (23505, 22023, sem mudança)', async () => {
    for (const gravacao of [recusa('23505'), recusa('22023'), { dados: [{ sugestao_id: 9, alterado: false }] }]) {
      const ia = iaFalsa(IA_OK());
      const servico = criarServicoAgrupamento(repositorioFalso(padrao({ registrar: [gravacao] })), ia);
      await servico.analisar('tk', 1);
      await servico.analisar('tk', 1);
      assert.equal(ia.chamadas.length, 1);
    }
  });

  test('um relato resolvido sai da lista: não chama a IA', async () => {
    const ia = iaFalsa(IA_OK());
    const servico = criarServicoAgrupamento(repositorioFalso(padrao({
      listarCandidatos: [{ dados: [...CANDIDATOS, candidato(64)] }, { dados: CANDIDATOS }],
    })), ia);
    assert.equal((await servico.analisar('tk', 1)).analisada, true);
    assert.deepEqual(await servico.analisar('tk', 1), { analisada: false, sugestoes: [SUGESTAO] });
    assert.equal(ia.chamadas.length, 1);
  });

  test('um relato sai e outro entra: o que entrou é novo, chama a IA', async () => {
    const ia = iaFalsa(IA_OK());
    const servico = criarServicoAgrupamento(repositorioFalso(padrao({
      listarCandidatos: [{ dados: CANDIDATOS }, { dados: [candidato(60), candidato(61), candidato(64)] }],
    })), ia);
    await servico.analisar('tk', 1);
    await servico.analisar('tk', 1);
    assert.equal(ia.chamadas.length, 2);
  });
});

// Revisão do #92: a confirmação tira {A, B} dos candidatos. Depois dela, o próximo analisar olha os que sobraram,
// mesmo sem relato novo. A rejeição não apaga: os candidatos continuam os mesmos, e a IA só repetiria o grupo.
describe('analisar depois da decisão do síndico', () => {
  const [A, B, C, D] = [candidato(60), candidato(61), candidato(63), candidato(64)];
  const AB = IA_OK();
  const CD = IA_OK({ ...GRUPO, relatos: ['AC-0363', 'AC-0364'], titulo: 'Interfone sem sinal' });
  const INCIDENTE = { id: 3, titulo: 'Alagamento na garagem', motivo: 'Água no subsolo.', criado_em: '2026-12-08T18:00:00+00:00', relatos: [] };
  const decisao = (metodo, alterado) => (metodo === 'confirmar'
    ? { dados: [{ alterado, incidente: INCIDENTE }] }
    : { dados: [{ id: 9, estado: 'rejeitada', alterado }] });

  function cenario(metodo, alterado) {
    const repositorio = repositorioFalso(padrao({
      listarCandidatos: [{ dados: [A, B, C, D] }, { dados: [C, D] }],
      [metodo]: [decisao(metodo, alterado)],
    }));
    const ia = iaFalsa(AB, CD);
    return { repositorio, ia, servico: criarServicoAgrupamento(repositorio, ia) };
  }
  const gravados = (repositorio) => repositorio.chamadas.filter(([nome]) => nome === 'registrar').map(([, , , numeros]) => numeros);

  test('{A, B} e {C, D}: a IA escolhe {A, B}, o síndico confirma, e o próximo analisar sugere {C, D}', async () => {
    const { repositorio, ia, servico } = cenario('confirmar', true);
    await servico.analisar('tk', 1);
    assert.equal((await servico.confirmar('tk', 1, 9, BASE)).resposta.alterado, true);
    assert.deepEqual(await servico.analisar('tk', 1), { analisada: true, sugestoes: [SUGESTAO] });
    assert.equal(ia.chamadas.length, 2);
    assert.deepEqual(gravados(repositorio), [['AC-0360', 'AC-0361'], ['AC-0363', 'AC-0364']]);
  });

  test('a confirmação apaga também a nova tentativa do condomínio, e só a dele', async () => {
    const repositorio = repositorioFalso(padrao({
      listarCandidatos: [{ dados: [A, B, C, D] }],
      registrar: [{ dados: [{ sugestao_id: null, alterado: false }] }],
      confirmar: [decisao('confirmar', true)],
    }));
    const ia = iaFalsa(AB);
    const servico = criarServicoAgrupamento(repositorio, ia);
    await servico.analisar('tk', 2); // 1: a tentativa do condomínio 2
    await servico.analisar('tk', 1); // 2: a tentativa do condomínio 1
    await servico.confirmar('tk', 1, 9, BASE);
    await servico.analisar('tk', 1); // 3: a tentativa do 1 foi apagada, esta é uma primeira vez de novo
    await servico.analisar('tk', 1); // 4: a nova tentativa, que conta
    await servico.analisar('tk', 1); // sem chamada
    await servico.analisar('tk', 2); // 5: a nova tentativa do 2, que a confirmação do 1 não apagou
    await servico.analisar('tk', 2); // sem chamada
    assert.equal(ia.chamadas.length, 5);
  });

  for (const [nome, metodo, alterado] of [
    ['confirmar repetido (alterado false)', 'confirmar', false],
    ['rejeitar (alterado true)', 'rejeitar', true],
  ]) {
    test(`${nome} não apaga a última análise: sem relato novo, não chama a IA`, async () => {
      const { repositorio, ia, servico } = cenario(metodo, alterado);
      await servico.analisar('tk', 1);
      assert.equal((await servico[metodo]('tk', 1, 9, BASE)).resposta.alterado, alterado);
      assert.deepEqual(await servico.analisar('tk', 1), { analisada: false, sugestoes: [SUGESTAO] });
      assert.equal(ia.chamadas.length, 1);
      assert.deepEqual(gravados(repositorio), [['AC-0360', 'AC-0361']]);
    });
  }
});

describe('analisar: recusas do banco', () => {
  for (const [nome, leitura, falha] of [
    ['quem não é síndico (42501) nos candidatos', recusa('42501'), 'sem_acesso'],
    ['erro desconhecido nos candidatos', recusa('XX000'), 'falha_consulta'],
    ['banco fora do ar nos candidatos', { falha: 'falha_consulta' }, 'falha_consulta'],
  ]) {
    test(`${nome}: ${falha}, sem chamar a IA`, async () => {
      const ia = iaFalsa(IA_OK());
      const repositorio = repositorioFalso(padrao({ listarCandidatos: [leitura] }));
      assert.deepEqual(await criarServicoAgrupamento(repositorio, ia).analisar('tk', 1), { falha });
      assert.equal(ia.chamadas.length, 0);
    });
  }

  test('a leitura das pendentes falha depois da análise: falha_consulta', async () => {
    const repositorio = repositorioFalso(padrao({ listarSugestoes: [{ falha: 'falha_consulta' }] }));
    assert.deepEqual(await criarServicoAgrupamento(repositorio, iaFalsa(IA_OK())).analisar('tk', 1), { falha: 'falha_consulta' });
  });
});

describe('analisar: telemetria', () => {
  test('uma linha por chamada à IA, sem o texto, os protocolos nem o título', async () => {
    const candidatos = [candidato(60, { descricao: 'segredo da descrição', local: 'local secreto' }), candidato(61)];
    const repositorio = repositorioFalso(padrao({ listarCandidatos: [{ dados: candidatos }] }));
    await criarServicoAgrupamento(repositorio, iaFalsa(IA_OK())).analisar('tk', 1);
    assert.deepEqual(telemetria(), [{
      evento: 'sugestao_agrupamento', condominio_id: 1, candidatos: 2, relatos: 2, modelo: 'modelo-teste',
      status: 'ok', motivo_invalido: null, tokens_entrada: 900, tokens_saida: 40, duracao_ms: 1200, resultado: 'gravada',
    }]);
    const tudo = linhas.join('\n');
    for (const proibido of ['segredo', 'secreto', 'AC-03', 'Alagamento', 'subsolo']) {
      assert.ok(!tudo.includes(proibido), proibido);
    }
  });

  test('na falha e na resposta inválida, o status e o motivo', async () => {
    const servico = criarServicoAgrupamento(repositorioFalso(padrao()), iaFalsa(
      { status: 'erro_http', conteudo: null, usage: null, duracaoMs: 300, erro: { http: 429, mensagem: 'limite' } },
      IA_OK({ ...GRUPO, relatos: ['AC-0360'] }),
    ));
    await servico.analisar('tk', 1);
    await servico.analisar('tk', 1);
    assert.deepEqual(telemetria().map(({ status, motivo_invalido, relatos, resultado }) => ({ status, motivo_invalido, relatos, resultado })), [
      { status: 'erro_http', motivo_invalido: null, relatos: 0, resultado: 'indisponivel' },
      { status: 'resposta_invalida', motivo_invalido: 'relatos_insuficientes', relatos: 0, resultado: 'indisponivel' },
    ]);
  });

  test('sem grupo, relatos 0 e resultado sem_grupo', async () => {
    await criarServicoAgrupamento(repositorioFalso(padrao()), iaFalsa(IA_OK({ agrupar: false, relatos: [], titulo: '', motivo: '' })))
      .analisar('tk', 1);
    assert.deepEqual(telemetria().map(({ relatos, resultado }) => ({ relatos, resultado })), [{ relatos: 0, resultado: 'sem_grupo' }]);
  });
});
