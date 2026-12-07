// ORB-98: lote de sugestões pendentes ao abrir a fila, com repositório e IA falsos.
// ORB-102: a reserva devolve tarefas (numero, tipo, tentativa); a prioridade também entra no lote.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { criarServicoOcorrencias } from '../src/ocorrencias/servico.mjs';

const CATEGORIAS = [{ slug: 'hidraulica', nome: 'Vazamentos e hidráulica' }, { slug: 'outros', nome: 'Outros' }];
const A_CLASSIFICAR = (numero) => ({
  numero, classificacao: 'a_classificar', categoria: null, categoria_slug: null,
  sugestao_slug: null, sugestao_nome: null, sugestao_motivo: null,
});
const SUGERIDA = (numero) => ({
  numero, classificacao: 'sugerida', sugestao_slug: 'hidraulica', sugestao_nome: 'Vazamentos e hidráulica',
  sugestao_motivo: 'Ralo transbordando.', categoria_slug: null, categoria_nome: null,
});
const RESPOSTA_IA = {
  status: 'ok', conteudo: JSON.stringify({ categoria: 'hidraulica', motivo: 'Ralo transbordando.' }),
  usage: { prompt_tokens: 400, completion_tokens: 30 }, duracaoMs: 900,
};
const RESPOSTA_PRIORIDADE = {
  status: 'ok', conteudo: JSON.stringify({ prioridade: 'alta', motivo: 'A água continua espalhando.' }),
  usage: { prompt_tokens: 500, completion_tokens: 40 }, duracaoMs: 1100,
};
const SEM_PRIORIDADE = (numero) => ({ numero, sugestao_prioridade: null, prioridade_motivo: null, prioridade_desatualizada: false });
const RELATO_PRIORIDADE = {
  local: 'Garagem', descricao: 'Relato fictício.', complementos: [], base: 'a'.repeat(32),
  categoria: 'hidraulica', categoria_nome: 'Vazamentos e hidráulica', peso_prioridade: 1,
};
const tarefa = (numero, tipo = 'categoria', tentativa = 1) => ({ numero, tipo, tentativa });

// Repositório falso: cada método responde pela função do teste e anota a chamada.
function repositorioFalso({ reservados = ['AC-0001', 'AC-0002', 'AC-0003'].map((numero) => tarefa(numero)), reserva, estado, ...outros } = {}) {
  const chamadas = [];
  const anotar = (nome, resposta) => async (...argumentos) => {
    chamadas.push([nome, ...argumentos]);
    return resposta(...argumentos);
  };
  return {
    chamadas,
    reservarSugestoes: anotar('reservarSugestoes', reserva ?? (() => ({ dados: reservados }))),
    buscarClassificacao: anotar('buscarClassificacao', estado ?? ((token, id) => ({ dados: [A_CLASSIFICAR(`AC-${String(id).padStart(4, '0')}`)] }))),
    buscarRelato: anotar('buscarRelato', () => ({ dados: [{ local: 'Garagem', descricao: 'Relato fictício.' }] })),
    listarCategorias: anotar('listarCategorias', () => ({ dados: CATEGORIAS })),
    registrarSugestao: anotar('registrarSugestao', (token, { numero }) => ({ dados: [SUGERIDA(numero)] })),
    buscarPrioridade: anotar('buscarPrioridade', (token, id) => ({ dados: [SEM_PRIORIDADE(`AC-${String(id).padStart(4, '0')}`)] })),
    buscarRelatoPrioridade: anotar('buscarRelatoPrioridade', () => ({ dados: [RELATO_PRIORIDADE] })),
    registrarPrioridade: anotar('registrarPrioridade', (token, { numero, nivel, motivo }) => ({
      dados: [{ ...SEM_PRIORIDADE(numero), sugestao_prioridade: nivel, prioridade_motivo: motivo }],
    })),
    ...outros,
  };
}

// IA falsa: conta quantas chamadas estão abertas ao mesmo tempo; `segurar` deixa a resposta esperando.
// Responde pela escala pedida: categoria ou prioridade. `retorno` troca a resposta de qualquer chamada.
function iaFalsa({ ativa = true, segurar, retorno } = {}) {
  const ia = {
    ativa, modelo: 'modelo-teste', chamadas: 0, abertas: 0, maximoAbertas: 0,
    async completar({ formato }) {
      ia.chamadas += 1;
      ia.abertas += 1;
      ia.maximoAbertas = Math.max(ia.maximoAbertas, ia.abertas);
      if (segurar) await segurar;
      else await new Promise((resolve) => setTimeout(resolve, 5));
      ia.abertas -= 1;
      if (retorno) return retorno;
      return formato?.json_schema?.schema?.properties?.prioridade ? RESPOSTA_PRIORIDADE : RESPOSTA_IA;
    },
  };
  return ia;
}

function capturarLog(t) {
  const linhas = [];
  for (const nivel of ['log', 'warn', 'error']) {
    t.mock.method(console, nivel, (...partes) => linhas.push(partes.map(String).join(' ')));
  }
  return linhas;
}
const telemetria = (linhas, evento = 'sugestao_categoria') => linhas.flatMap((l) => {
  try {
    const dados = JSON.parse(l);
    return dados?.evento === evento ? [dados] : [];
  } catch {
    return [];
  }
});

describe('serviço: lote de sugestões pendentes (ORB-98)', () => {
  test('reserva até 5 no banco e processa as reservadas uma de cada vez, na ordem da reserva', async (t) => {
    const log = capturarLog(t);
    const repositorio = repositorioFalso();
    const ia = iaFalsa();
    const resultado = await criarServicoOcorrencias(repositorio, ia).recuperarSugestoes('token', 7);

    assert.deepEqual(resultado, { reservadas: 3, processadas: 3 });
    assert.deepEqual(repositorio.chamadas[0], ['reservarSugestoes', 'token', 7, 5]);
    assert.equal(ia.chamadas, 3);
    assert.equal(ia.maximoAbertas, 1, 'uma chamada à IA de cada vez');
    assert.deepEqual(
      repositorio.chamadas.filter(([nome]) => nome === 'registrarSugestao').map(([, , dados]) => dados.numero),
      ['AC-0001', 'AC-0002', 'AC-0003'],
    );
    const linhas = telemetria(log);
    assert.equal(linhas.length, 3);
    assert.ok(linhas.every((l) => l.origem === 'lote_fila'), 'a telemetria do lote diz de onde veio');
  });

  test('IA desligada: não reserva nada e não registra tentativa', async () => {
    const repositorio = repositorioFalso();
    const resultado = await criarServicoOcorrencias(repositorio, iaFalsa({ ativa: false })).recuperarSugestoes('token', 7);
    assert.deepEqual(resultado, { ignorado: 'ia_desligada' });
    assert.deepEqual(repositorio.chamadas, []);
  });

  test('sem elegíveis, termina sem chamar a IA', async () => {
    const ia = iaFalsa();
    const resultado = await criarServicoOcorrencias(repositorioFalso({ reservados: [] }), ia).recuperarSugestoes('token', 7);
    assert.deepEqual(resultado, { reservadas: 0, processadas: 0 });
    assert.equal(ia.chamadas, 0);
  });

  test('não abre dois lotes do mesmo condomínio ao mesmo tempo; outro condomínio segue', async () => {
    let liberar;
    const ia = iaFalsa({ segurar: new Promise((resolve) => { liberar = resolve; }) });
    const repositorio = repositorioFalso({ reservados: [tarefa('AC-0001')] });
    const servico = criarServicoOcorrencias(repositorio, ia);

    const primeiro = servico.recuperarSugestoes('token', 7);
    await new Promise((resolve) => setTimeout(resolve, 10));
    assert.deepEqual(await servico.recuperarSugestoes('token', 7), { ignorado: 'lote_em_andamento' });
    const outroCondominio = servico.recuperarSugestoes('token', 8);
    liberar();
    assert.deepEqual(await primeiro, { reservadas: 1, processadas: 1 });
    assert.deepEqual(await outroCondominio, { reservadas: 1, processadas: 1 });
    assert.deepEqual(
      repositorio.chamadas.filter(([nome]) => nome === 'reservarSugestoes').map(([, , condominio]) => condominio),
      [7, 8],
    );

    // terminado o lote, o condomínio pode abrir outro
    assert.deepEqual(await servico.recuperarSugestoes('token', 7), { reservadas: 1, processadas: 1 });
  });

  test('token expirado no meio: para o lote e só registra no log', async (t) => {
    const log = capturarLog(t);
    const repositorio = repositorioFalso({
      estado: (token, id) => (id === 2 ? { falha: 'sessao_invalida' } : { dados: [A_CLASSIFICAR(`AC-000${id}`)] }),
    });
    const ia = iaFalsa();
    const resultado = await criarServicoOcorrencias(repositorio, ia).recuperarSugestoes('token', 7);

    assert.deepEqual(resultado, { reservadas: 3, processadas: 1, interrompido: 'sessao_invalida' });
    assert.equal(ia.chamadas, 1, 'a terceira não é tentada');
    assert.ok(log.some((l) => l.includes('sessão expirou') && l.includes('2 reservada(s)')), log.join('\n'));
  });

  test('decisão do síndico depois da reserva: a ocorrência é pulada, sem chamar a IA', async () => {
    const repositorio = repositorioFalso({
      reservados: [tarefa('AC-0001')],
      estado: () => ({ dados: [{ ...SUGERIDA('AC-0001'), classificacao: 'confirmada', categoria_slug: 'hidraulica' }] }),
    });
    const ia = iaFalsa();
    const resultado = await criarServicoOcorrencias(repositorio, ia).recuperarSugestoes('token', 7);
    assert.deepEqual(resultado, { reservadas: 1, processadas: 1 });
    assert.equal(ia.chamadas, 0);
    assert.equal(repositorio.chamadas.some(([nome]) => nome === 'registrarSugestao'), false);
  });

  test('falha de uma ocorrência vai para o log e o lote segue com as outras', async (t) => {
    const log = capturarLog(t);
    const repositorio = repositorioFalso({
      estado: (token, id) => (id === 1 ? { falha: 'falha_consulta' } : { dados: [A_CLASSIFICAR(`AC-000${id}`)] }),
    });
    const ia = iaFalsa();
    const resultado = await criarServicoOcorrencias(repositorio, ia).recuperarSugestoes('token', 7);
    assert.deepEqual(resultado, { reservadas: 3, processadas: 3 });
    assert.equal(ia.chamadas, 2);
    assert.ok(log.some((l) => l.includes('AC-0001') && l.includes('falha_consulta')), log.join('\n'));
  });

  for (const [nome, reserva] of [
    ['recusa do banco', () => ({ erro: { status: 403, corpo: { code: '42501' } } })],
    ['banco fora do ar', () => ({ falha: 'falha_gravacao' })],
    ['token expirado na reserva', () => ({ falha: 'sessao_invalida' })],
    ['exceção inesperada', () => { throw new Error('quebrou'); }],
  ]) {
    test(`${nome} na reserva: só log, sem chamar a IA e sem rejeitar`, async (t) => {
      const log = capturarLog(t);
      const ia = iaFalsa();
      const resultado = await criarServicoOcorrencias(repositorioFalso({ reserva }), ia).recuperarSugestoes('token', 7);
      assert.equal(resultado.reservadas, 0);
      assert.equal(ia.chamadas, 0);
      assert.equal(log.length, 1);
      assert.match(log[0], /^Lote de sugestões/);
    });
  }

  test('o condomínio é liberado mesmo depois de uma exceção', async () => {
    let vezes = 0;
    const repositorio = repositorioFalso({
      reserva: () => {
        vezes += 1;
        if (vezes === 1) throw new Error('quebrou');
        return { dados: [] };
      },
    });
    const servico = criarServicoOcorrencias(repositorio, iaFalsa());
    const original = console.error;
    console.error = () => {};
    try {
      await servico.recuperarSugestoes('token', 7);
    } finally {
      console.error = original;
    }
    assert.deepEqual(await servico.recuperarSugestoes('token', 7), { reservadas: 0, processadas: 0 });
  });
});

describe('serviço: tarefas de categoria e prioridade no lote (ORB-102)', () => {
  const nomes = (repositorio, nome) => repositorio.chamadas.filter(([n]) => n === nome).map(([, , dados]) => dados.numero);

  test('processa as tarefas na ordem reservada: categoria pelo caminho de sempre e prioridade pela sugestão de prioridade', async (t) => {
    const log = capturarLog(t);
    const repositorio = repositorioFalso({
      reservados: [tarefa('AC-0001'), tarefa('AC-0002', 'categoria', 2), tarefa('AC-0001', 'prioridade'), tarefa('AC-0003', 'prioridade', 2)],
    });
    const ia = iaFalsa();
    const resultado = await criarServicoOcorrencias(repositorio, ia).recuperarSugestoes('token', 7);

    assert.deepEqual(resultado, { reservadas: 4, processadas: 4 });
    assert.deepEqual(repositorio.chamadas[0], ['reservarSugestoes', 'token', 7, 5], 'o limite de 5 soma os dois tipos');
    assert.equal(ia.chamadas, 4);
    assert.equal(ia.maximoAbertas, 1, 'uma chamada à IA de cada vez');
    const gravacoes = repositorio.chamadas.filter(([n]) => n === 'registrarSugestao' || n === 'registrarPrioridade')
      .map(([n, , dados]) => [n, dados.numero]);
    assert.deepEqual(gravacoes, [
      ['registrarSugestao', 'AC-0001'], ['registrarSugestao', 'AC-0002'],
      ['registrarPrioridade', 'AC-0001'], ['registrarPrioridade', 'AC-0003'],
    ]);
    assert.deepEqual(telemetria(log).map((l) => [l.numero, l.origem, l.tentativa]),
      [['AC-0001', 'lote_fila', 1], ['AC-0002', 'lote_fila', 2]]);
    assert.deepEqual(telemetria(log, 'sugestao_prioridade').map((l) => [l.numero, l.origem, l.tentativa, l.resultado]),
      [['AC-0001', 'lote_fila', 1, 'sugerida'], ['AC-0003', 'lote_fila', 2, 'sugerida']]);
  });

  test('falha temporária no lote é gravada com a tentativa, nos dois tipos', async (t) => {
    const log = capturarLog(t);
    const repositorio = repositorioFalso({ reservados: [tarefa('AC-0001'), tarefa('AC-0002', 'prioridade')] });
    const ia = iaFalsa({ retorno: { status: 'timeout', conteudo: null, usage: null, duracaoMs: 10000 } });
    await criarServicoOcorrencias(repositorio, ia).recuperarSugestoes('token', 7);

    assert.equal(repositorio.chamadas.find(([n]) => n === 'registrarSugestao')[2].falha, 'temporaria');
    assert.equal(repositorio.chamadas.find(([n]) => n === 'registrarPrioridade')[2].falha, 'temporaria');
    assert.equal(telemetria(log)[0].falha, 'temporaria');
    assert.equal(telemetria(log, 'sugestao_prioridade')[0].falha, 'temporaria');
  });

  test('falha permanente no lote é gravada como permanente', async (t) => {
    capturarLog(t);
    const repositorio = repositorioFalso({ reservados: [tarefa('AC-0002', 'prioridade')] });
    const ia = iaFalsa({ retorno: { status: 'erro_http', conteudo: null, usage: null, duracaoMs: 200, erro: { http: 400, mensagem: 'pedido inválido' } } });
    await criarServicoOcorrencias(repositorio, ia).recuperarSugestoes('token', 7);
    assert.equal(repositorio.chamadas.find(([n]) => n === 'registrarPrioridade')[2].falha, 'permanente');
  });

  test('tipo desconhecido vai para o log e o lote segue com as outras', async (t) => {
    const log = capturarLog(t);
    const repositorio = repositorioFalso({ reservados: [tarefa('AC-0001', 'perguntas'), tarefa('AC-0002')] });
    const ia = iaFalsa();
    const resultado = await criarServicoOcorrencias(repositorio, ia).recuperarSugestoes('token', 7);

    assert.deepEqual(resultado, { reservadas: 2, processadas: 1 });
    assert.equal(ia.chamadas, 1);
    assert.deepEqual(nomes(repositorio, 'registrarSugestao'), ['AC-0002']);
    assert.ok(log.some((l) => l.includes('AC-0001') && l.includes('perguntas')), log.join('\n'));
  });

  test('token expirado na prioridade: para o lote como na categoria', async (t) => {
    const log = capturarLog(t);
    const repositorio = repositorioFalso({
      reservados: [tarefa('AC-0001', 'prioridade'), tarefa('AC-0002', 'prioridade')],
      buscarPrioridade: async () => ({ falha: 'sessao_invalida' }),
    });
    const ia = iaFalsa();
    const resultado = await criarServicoOcorrencias(repositorio, ia).recuperarSugestoes('token', 7);
    assert.deepEqual(resultado, { reservadas: 2, processadas: 0, interrompido: 'sessao_invalida' });
    assert.equal(ia.chamadas, 0);
    assert.ok(log.some((l) => l.includes('sessão expirou') && l.includes('2 reservada(s)')), log.join('\n'));
  });

  test('prioridade já sugerida quando a tarefa chega (outra rota passou na frente): não chama a IA', async (t) => {
    capturarLog(t);
    const repositorio = repositorioFalso({
      reservados: [tarefa('AC-0001', 'prioridade')],
      buscarPrioridade: async () => ({ dados: [{ ...SEM_PRIORIDADE('AC-0001'), sugestao_prioridade: 'baixa', prioridade_motivo: 'Só conservação.' }] }),
    });
    const ia = iaFalsa();
    assert.deepEqual(await criarServicoOcorrencias(repositorio, ia).recuperarSugestoes('token', 7), { reservadas: 1, processadas: 1 });
    assert.equal(ia.chamadas, 0);
  });
});
