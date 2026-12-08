// ORB-87: regras da sugestão e da decisão de categoria, com repositório e IA falsos.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { criarServicoOcorrencias, lerNumero } from '../src/ocorrencias/servico.mjs';

const CATEGORIAS = [
  { slug: 'hidraulica', nome: 'Vazamentos e hidráulica' },
  { slug: 'estrutura', nome: 'Estrutura (trincas e infiltração)' },
  { slug: 'outros', nome: 'Outros' },
];
const A_CLASSIFICAR = {
  numero: 'AC-0042', classificacao: 'a_classificar', categoria: null, categoria_slug: null,
  sugestao_slug: null, sugestao_nome: null, sugestao_motivo: null,
};
const RELATO = { local: 'Rampa da garagem', descricao: 'O ralo transbordou.' };
const SUGERIDA = {
  numero: 'AC-0042', classificacao: 'sugerida', sugestao_slug: 'hidraulica', sugestao_nome: 'Vazamentos e hidráulica',
  sugestao_motivo: 'Ralo transbordando.', categoria_slug: null, categoria_nome: null,
};

// Repositório falso: anota cada chamada e devolve o que o teste definiu.
function repositorioFalso(retornos) {
  const chamadas = [];
  const metodo = (nome) => async (...argumentos) => {
    chamadas.push([nome, ...argumentos]);
    return retornos[nome];
  };
  return {
    chamadas,
    buscarClassificacao: metodo('buscarClassificacao'),
    buscarRelato: metodo('buscarRelato'),
    listarCategorias: metodo('listarCategorias'),
    registrarSugestao: metodo('registrarSugestao'),
    classificar: metodo('classificar'),
  };
}

// IA falsa: devolve o retorno definido e anota as mensagens recebidas.
function iaFalsa(retorno, { ativa = true } = {}) {
  const chamadas = [];
  return {
    ativa,
    modelo: ativa ? 'modelo-teste' : null,
    chamadas,
    async completar(pedido) {
      chamadas.push(pedido);
      return retorno;
    },
  };
}

const respostaIa = (conteudo) => ({
  status: 'ok', conteudo: JSON.stringify(conteudo), usage: { prompt_tokens: 400, completion_tokens: 30 }, duracaoMs: 900,
});

// Silencia e guarda as linhas de log do teste.
function capturarLog(t) {
  const linhas = [];
  for (const nivel of ['log', 'warn', 'error']) {
    t.mock.method(console, nivel, (...partes) => linhas.push(partes.join(' ')));
  }
  return linhas;
}

describe('número da ocorrência', () => {
  test('aceita só o formato que o banco gera', () => {
    assert.equal(lerNumero('AC-0042'), 42);
    assert.equal(lerNumero('AC-12345'), 12345);
    for (const texto of ['AC-42', 'AC-00042', 'ac-0042', 'AC-0000', 'AC-0042x', '42', '', undefined, 'AC-%30042']) {
      assert.equal(lerNumero(texto), null, String(texto));
    }
  });
});

describe('serviço: sugestão de categoria', () => {
  test('grava a sugestão válida da IA e devolve o estado do banco', async (t) => {
    const log = capturarLog(t);
    const repositorio = repositorioFalso({
      buscarClassificacao: { dados: [A_CLASSIFICAR] },
      buscarRelato: { dados: [RELATO] },
      listarCategorias: { dados: CATEGORIAS },
      registrarSugestao: { dados: [SUGERIDA] },
    });
    const ia = iaFalsa(respostaIa({ categoria: 'hidraulica', motivo: 'Ralo transbordando.' }));

    const resultado = await criarServicoOcorrencias(repositorio, ia).sugerirCategoria('token', 'AC-0042');

    assert.deepEqual(resultado, {
      resposta: {
        numero: 'AC-0042',
        classificacao: {
          estado: 'sugerida',
          sugestao: { slug: 'hidraulica', nome: 'Vazamentos e hidráulica', motivo: 'Ralo transbordando.' },
          categoria: null,
        },
      },
    });
    assert.deepEqual(repositorio.chamadas, [
      ['buscarClassificacao', 'token', 42],
      ['buscarRelato', 'token', 42],
      ['listarCategorias', 'token'],
      ['registrarSugestao', 'token', {
        numero: 'AC-0042', slug: 'hidraulica', motivo: 'Ralo transbordando.', modelo: 'modelo-teste', falha: null,
      }],
    ]);
    // só local e descrição vão para a IA, entre os delimitadores
    assert.equal(ia.chamadas.length, 1);
    assert.equal(ia.chamadas[0].mensagens[1].content, 'Local: <<<Rampa da garagem>>>\nDescrição: <<<O ralo transbordou.>>>');
    assert.deepEqual(ia.chamadas[0].formato.json_schema.schema.properties.categoria.enum,
      ['hidraulica', 'estrutura', 'outros', 'a_classificar']);
    // telemetria: uma linha, sem o texto do relato
    assert.equal(log.length, 1);
    assert.deepEqual(JSON.parse(log[0]), {
      evento: 'sugestao_categoria', numero: 'AC-0042', modelo: 'modelo-teste', status: 'ok', motivo_invalido: null,
      tokens_entrada: 400, tokens_saida: 30, duracao_ms: 900, resultado: 'sugerida', falha: null,
    });
    assert.doesNotMatch(log[0], /ralo transbordou/i);
  });

  for (const estado of ['sugerida', 'confirmada', 'corrigida']) {
    test(`ocorrência ${estado} devolve o estado atual sem chamar a IA`, async (t) => {
      capturarLog(t);
      const linha = {
        ...A_CLASSIFICAR, classificacao: estado, sugestao_slug: 'hidraulica', sugestao_nome: 'Vazamentos e hidráulica',
        sugestao_motivo: 'Ralo.', ...(estado === 'sugerida' ? {} : { categoria_slug: 'outros', categoria: 'Outros' }),
      };
      const repositorio = repositorioFalso({ buscarClassificacao: { dados: [linha] } });
      const ia = iaFalsa(respostaIa({ categoria: 'outros', motivo: 'x' }));

      const resultado = await criarServicoOcorrencias(repositorio, ia).sugerirCategoria('token', 'AC-0042');

      assert.deepEqual(resultado.resposta.classificacao, {
        estado,
        sugestao: { slug: 'hidraulica', nome: 'Vazamentos e hidráulica', motivo: 'Ralo.' },
        categoria: estado === 'sugerida' ? null : { slug: 'outros', nome: 'Outros' },
      });
      assert.equal(ia.chamadas.length, 0);
      assert.deepEqual(repositorio.chamadas, [['buscarClassificacao', 'token', 42]]);
    });
  }

  test('IA desligada: segue em a_classificar, avisa no log e não registra tentativa', async (t) => {
    const log = capturarLog(t);
    const repositorio = repositorioFalso({ buscarClassificacao: { dados: [A_CLASSIFICAR] } });
    const ia = iaFalsa(null, { ativa: false });

    const resultado = await criarServicoOcorrencias(repositorio, ia).sugerirCategoria('token', 'AC-0042');

    assert.deepEqual(resultado.resposta, {
      numero: 'AC-0042', classificacao: { estado: 'a_classificar', sugestao: null, categoria: null },
    });
    assert.deepEqual(repositorio.chamadas, [['buscarClassificacao', 'token', 42]]);
    assert.equal(log.length, 1);
    assert.match(log[0], /IA desligada/);
    assert.doesNotMatch(log[0], /sk-|Bearer/);
  });

  // ORB-102: o quarto item é a falha gravada com a tentativa
  for (const [nome, retornoIa, motivoInvalido, falha] of [
    ['timeout', { status: 'timeout', conteudo: null, usage: null, duracaoMs: 5000 }, null, 'temporaria'],
    ['erro HTTP', { status: 'erro_http', conteudo: null, usage: null, duracaoMs: 300, erro: { http: 500, mensagem: 'x' } }, null, 'temporaria'],
    ['resposta sem conteúdo', { status: 'resposta_invalida', conteudo: null, usage: null, duracaoMs: 300 }, null, 'permanente'],
    ['slug fora do catálogo', respostaIa({ categoria: 'piscina', motivo: 'Água verde.' }), 'categoria_fora_do_catalogo', 'permanente'],
    ['JSON quebrado', { ...respostaIa({}), conteudo: '{"categoria":' }, 'json_invalido', 'permanente'],
    ['motivo longo', respostaIa({ categoria: 'outros', motivo: 'a'.repeat(201) }), 'motivo_longo', 'permanente'],
    ['IA em dúvida (a_classificar)', respostaIa({ categoria: 'a_classificar', motivo: 'Pode ser infiltração ou vazamento.' }), null, null],
  ]) {
    test(`${nome}: registra a tentativa sem sugestão e devolve a_classificar`, async (t) => {
      const log = capturarLog(t);
      const repositorio = repositorioFalso({
        buscarClassificacao: { dados: [A_CLASSIFICAR] },
        buscarRelato: { dados: [RELATO] },
        listarCategorias: { dados: CATEGORIAS },
        registrarSugestao: { dados: [{ ...SUGERIDA, classificacao: 'a_classificar', sugestao_slug: null, sugestao_nome: null, sugestao_motivo: null }] },
      });

      const resultado = await criarServicoOcorrencias(repositorio, iaFalsa(retornoIa)).sugerirCategoria('token', 'AC-0042');

      assert.deepEqual(resultado.resposta.classificacao, { estado: 'a_classificar', sugestao: null, categoria: null });
      assert.deepEqual(repositorio.chamadas.at(-1),
        ['registrarSugestao', 'token', { numero: 'AC-0042', slug: null, motivo: null, modelo: 'modelo-teste', falha }]);
      const telemetria = JSON.parse(log.at(-1));
      assert.equal(telemetria.falha, falha);
      assert.equal(telemetria.status, retornoIa.status === 'ok' && motivoInvalido ? 'resposta_invalida' : retornoIa.status);
      assert.equal(telemetria.motivo_invalido, motivoInvalido);
      assert.equal(telemetria.resultado, 'a_classificar');
    });
  }

  test('decisão do síndico no meio tempo: devolve a decisão que o banco manteve', async (t) => {
    capturarLog(t);
    const decidida = { ...SUGERIDA, classificacao: 'corrigida', sugestao_slug: null, sugestao_nome: null, sugestao_motivo: null, categoria_slug: 'outros', categoria_nome: 'Outros' };
    const repositorio = repositorioFalso({
      buscarClassificacao: { dados: [A_CLASSIFICAR] },
      buscarRelato: { dados: [RELATO] },
      listarCategorias: { dados: CATEGORIAS },
      registrarSugestao: { dados: [decidida] },
    });
    const ia = iaFalsa(respostaIa({ categoria: 'hidraulica', motivo: 'Ralo.' }));

    const resultado = await criarServicoOcorrencias(repositorio, ia).sugerirCategoria('token', 'AC-0042');

    assert.deepEqual(resultado.resposta.classificacao, {
      estado: 'corrigida', sugestao: null, categoria: { slug: 'outros', nome: 'Outros' },
    });
  });

  test('falha ao registrar a tentativa não vira erro: segue em a_classificar', async (t) => {
    const log = capturarLog(t);
    const repositorio = repositorioFalso({
      buscarClassificacao: { dados: [A_CLASSIFICAR] },
      buscarRelato: { dados: [RELATO] },
      listarCategorias: { dados: CATEGORIAS },
      registrarSugestao: { falha: 'falha_gravacao' },
    });
    const ia = iaFalsa({ status: 'timeout', conteudo: null, usage: null, duracaoMs: 5000 });

    const resultado = await criarServicoOcorrencias(repositorio, ia).sugerirCategoria('token', 'AC-0042');

    assert.deepEqual(resultado.resposta.classificacao, { estado: 'a_classificar', sugestao: null, categoria: null });
    assert.ok(log.some((linha) => /não registrou/.test(linha)));
  });

  test('falha ao gravar uma sugestão válida responde 503 (o banco não está disponível)', async (t) => {
    capturarLog(t);
    const repositorio = repositorioFalso({
      buscarClassificacao: { dados: [A_CLASSIFICAR] },
      buscarRelato: { dados: [RELATO] },
      listarCategorias: { dados: CATEGORIAS },
      registrarSugestao: { falha: 'falha_gravacao' },
    });
    const ia = iaFalsa(respostaIa({ categoria: 'hidraulica', motivo: 'Ralo.' }));

    assert.deepEqual(await criarServicoOcorrencias(repositorio, ia).sugerirCategoria('token', 'AC-0042'), { falha: 'falha_consulta' });
  });

  test('número fora do formato: 404 sem consultar o banco', async () => {
    const repositorio = repositorioFalso({});
    assert.deepEqual(await criarServicoOcorrencias(repositorio, iaFalsa(null)).sugerirCategoria('token', 'AC-42'), { falha: 'nao_encontrada' });
    assert.equal(repositorio.chamadas.length, 0);
  });

  test('ocorrência que a pessoa não enxerga (ou que não existe): 404', async () => {
    const repositorio = repositorioFalso({ buscarClassificacao: { dados: [] } });
    assert.deepEqual(await criarServicoOcorrencias(repositorio, iaFalsa(null)).sugerirCategoria('token', 'AC-0042'), { falha: 'nao_encontrada' });
  });

  for (const falha of ['sessao_invalida', 'falha_consulta']) {
    test(`${falha} ao consultar é repassada`, async () => {
      for (const quebrado of ['buscarClassificacao', 'buscarRelato', 'listarCategorias']) {
        const retornos = {
          buscarClassificacao: { dados: [A_CLASSIFICAR] }, buscarRelato: { dados: [RELATO] }, listarCategorias: { dados: CATEGORIAS },
          [quebrado]: { falha },
        };
        const ia = iaFalsa(respostaIa({ categoria: 'hidraulica', motivo: 'Ralo.' }));
        assert.deepEqual(await criarServicoOcorrencias(repositorioFalso(retornos), ia).sugerirCategoria('token', 'AC-0042'), { falha }, quebrado);
        assert.equal(ia.chamadas.length, 0, quebrado);
      }
    });
  }
});

describe('serviço: decisão do síndico', () => {
  const CONFIRMADA = { ...SUGERIDA, classificacao: 'confirmada', categoria_slug: 'hidraulica', categoria_nome: 'Vazamentos e hidráulica' };
  // A leitura com o token da pessoa que antecede a gravação: aqui, ela enxerga a ocorrência.
  const VISIVEL = { buscarClassificacao: { dados: [SUGERIDA] } };

  test('grava a categoria escolhida e devolve o estado', async () => {
    const repositorio = repositorioFalso({ ...VISIVEL, classificar: { dados: [CONFIRMADA] } });
    const resultado = await criarServicoOcorrencias(repositorio).classificar('token', 'AC-0042', { categoria: 'hidraulica' });
    assert.deepEqual(resultado.resposta, {
      numero: 'AC-0042',
      classificacao: {
        estado: 'confirmada',
        sugestao: { slug: 'hidraulica', nome: 'Vazamentos e hidráulica', motivo: 'Ralo transbordando.' },
        categoria: { slug: 'hidraulica', nome: 'Vazamentos e hidráulica' },
      },
    });
    assert.deepEqual(repositorio.chamadas, [
      ['buscarClassificacao', 'token', 42],
      ['classificar', 'token', 'AC-0042', 'hidraulica'],
    ]);
  });

  test('quem não enxerga a ocorrência recebe 404, igual a um número que não existe, sem chamar a gravação', async () => {
    // A função do banco ignora a RLS e responderia 42501 (403), revelando que o número existe em outro condomínio.
    const repositorio = repositorioFalso({ buscarClassificacao: { dados: [] } });
    assert.deepEqual(await criarServicoOcorrencias(repositorio).classificar('token', 'AC-0042', { categoria: 'gas' }), { falha: 'nao_encontrada' });
    assert.deepEqual(repositorio.chamadas, [['buscarClassificacao', 'token', 42]]);
  });

  for (const falha of ['sessao_invalida', 'falha_consulta']) {
    test(`${falha} na leitura volta como está, sem chamar a gravação`, async () => {
      const repositorio = repositorioFalso({ buscarClassificacao: { falha } });
      assert.deepEqual(await criarServicoOcorrencias(repositorio).classificar('token', 'AC-0042', { categoria: 'gas' }), { falha });
      assert.deepEqual(repositorio.chamadas.map(([nome]) => nome), ['buscarClassificacao']);
    });
  }

  for (const corpo of [null, [], {}, { categoria: '' }, { categoria: 3 }, { categoria: 'Hidráulica' }, { categoria: 'a'.repeat(31) }]) {
    test(`corpo inválido (${JSON.stringify(corpo)}) responde 400 sem chamar o banco`, async () => {
      const repositorio = repositorioFalso({});
      assert.deepEqual(await criarServicoOcorrencias(repositorio).classificar('token', 'AC-0042', corpo), {
        falha: 'dados_invalidos', campos: { categoria: 'Escolha uma categoria do catálogo.' },
      });
      assert.equal(repositorio.chamadas.length, 0);
    });
  }

  for (const [codigo, esperado] of [
    ['P0002', { falha: 'nao_encontrada' }],
    ['42501', { falha: 'sem_acesso' }],
    ['23503', { falha: 'dados_invalidos', campos: { categoria: 'Escolha uma categoria do catálogo.' } }],
  ]) {
    test(`recusa do banco ${codigo}`, async () => {
      const repositorio = repositorioFalso({ ...VISIVEL, classificar: { erro: { status: 400, corpo: { code: codigo } } } });
      assert.deepEqual(await criarServicoOcorrencias(repositorio).classificar('token', 'AC-0042', { categoria: 'gas' }), esperado);
    });
  }

  test('erro inesperado do banco vira 503 e vai para o log', async (t) => {
    const log = capturarLog(t);
    const repositorio = repositorioFalso({ ...VISIVEL, classificar: { erro: { status: 500, corpo: { code: 'XX000' } } } });
    assert.deepEqual(await criarServicoOcorrencias(repositorio).classificar('token', 'AC-0042', { categoria: 'gas' }), { falha: 'falha_consulta' });
    assert.equal(log.length, 1);
  });

  for (const [falha, esperado] of [['sessao_invalida', 'sessao_invalida'], ['falha_gravacao', 'falha_consulta']]) {
    test(`${falha} ao gravar vira ${esperado}`, async () => {
      const repositorio = repositorioFalso({ ...VISIVEL, classificar: { falha } });
      assert.deepEqual(await criarServicoOcorrencias(repositorio).classificar('token', 'AC-0042', { categoria: 'gas' }), { falha: esperado });
    });
  }

  test('número fora do formato: 404 sem chamar o banco', async () => {
    const repositorio = repositorioFalso({});
    assert.deepEqual(await criarServicoOcorrencias(repositorio).classificar('token', 'AC-42', { categoria: 'gas' }), { falha: 'nao_encontrada' });
    assert.equal(repositorio.chamadas.length, 0);
  });
});
