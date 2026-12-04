// Regras da sugestão de perguntas complementares no serviço de ocorrências, com repositório e IA falsos.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { criarServicoOcorrencias } from '../src/ocorrencias/servico.mjs';

const PEDIDO = {
  condominio_id: 1,
  local: '  Rampa da garagem  ',
  descricao: '  Tem água na rampa da garagem  ',
};

const CAMPOS = {
  condominio_id: 'Informe o condomínio.',
  local: 'Informe o local do problema.',
  descricao: 'Descreva o problema.',
};

function repositorioFalso(retornos) {
  const chamadas = [];
  const metodo = (nome) => async (...argumentos) => {
    chamadas.push([nome, ...argumentos]);
    return retornos[nome];
  };
  return {
    chamadas,
    buscarVinculo: metodo('buscarVinculo'),
  };
}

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
  status: 'ok',
  conteudo: typeof conteudo === 'string' ? conteudo : JSON.stringify(conteudo),
  usage: { prompt_tokens: 320, completion_tokens: 24 },
  duracaoMs: 850,
});

function capturarLog(t) {
  const linhas = [];
  for (const nivel of ['log', 'warn', 'error']) {
    t.mock.method(console, nivel, (...partes) => linhas.push(partes.join(' ')));
  }
  return linhas;
}

describe('serviço: sugestão de perguntas complementares', () => {
  test('relato vago devolve até 2 perguntas, envia só local e descrição com prazo de 5000 ms e emite telemetria', async (t) => {
    const log = capturarLog(t);
    const repositorio = repositorioFalso({ buscarVinculo: { dados: [{ papel: 'morador' }] } });
    const ia = iaFalsa(respostaIa({ perguntas: ['A água continua correndo agora?'] }));

    const resultado = await criarServicoOcorrencias(repositorio, ia).sugerirPerguntas('token-segredo', PEDIDO);

    assert.deepEqual(resultado, {
      resposta: {
        status: 'com_perguntas',
        perguntas: ['A água continua correndo agora?'],
      },
    });
    assert.deepEqual(repositorio.chamadas, [['buscarVinculo', 'token-segredo', 1]]);
    assert.equal(ia.chamadas.length, 1);
    assert.equal(ia.chamadas[0].timeoutMs, 5000);
    assert.equal(
      ia.chamadas[0].mensagens[1].content,
      'Local: <<<Rampa da garagem>>>\nDescrição: <<<Tem água na rampa da garagem>>>',
    );
    assert.equal(ia.chamadas[0].formato.json_schema.name, 'sugestao_perguntas');
    assert.ok(!JSON.stringify(ia.chamadas[0]).includes('token-segredo'));

    assert.equal(log.length, 1);
    assert.deepEqual(JSON.parse(log[0]), {
      evento: 'sugestao_perguntas',
      qtd_perguntas: 1,
      truncada: false,
      modelo: 'modelo-teste',
      status: 'ok',
      motivo_invalido: null,
      tokens_entrada: 320,
      tokens_saida: 24,
      duracao_ms: 850,
      resultado: 'com_perguntas',
    });
    assert.doesNotMatch(log[0], /rampa|água|correndo|token-segredo/i);
  });

  test('usa timeoutPerguntasMs configurado na fábrica', async (t) => {
    capturarLog(t);
    const repositorio = repositorioFalso({ buscarVinculo: { dados: [{ papel: 'morador' }] } });
    const ia = iaFalsa(respostaIa({ perguntas: [] }));

    await criarServicoOcorrencias(repositorio, ia, { timeoutPerguntasMs: 3200 }).sugerirPerguntas('token', PEDIDO);

    assert.equal(ia.chamadas[0].timeoutMs, 3200);
  });

  test('relato completo devolve sem_perguntas e lista vazia', async (t) => {
    const log = capturarLog(t);
    const repositorio = repositorioFalso({ buscarVinculo: { dados: [{ papel: 'morador' }] } });
    const ia = iaFalsa(respostaIa({ perguntas: [] }));

    const resultado = await criarServicoOcorrencias(repositorio, ia).sugerirPerguntas('token', PEDIDO);

    assert.deepEqual(resultado, {
      resposta: { status: 'sem_perguntas', perguntas: [] },
    });
    assert.deepEqual(JSON.parse(log[0]), {
      evento: 'sugestao_perguntas',
      qtd_perguntas: 0,
      truncada: false,
      modelo: 'modelo-teste',
      status: 'ok',
      motivo_invalido: null,
      tokens_entrada: 320,
      tokens_saida: 24,
      duracao_ms: 850,
      resultado: 'sem_perguntas',
    });
  });

  test('mais de 2 perguntas válidas: trunca para as 2 primeiras e marca truncada na telemetria', async (t) => {
    const log = capturarLog(t);
    const repositorio = repositorioFalso({ buscarVinculo: { dados: [{ papel: 'morador' }] } });
    const ia = iaFalsa(respostaIa({
      perguntas: ['Pergunta 1?', 'Pergunta 2?', 'Pergunta 3?'],
    }));

    const resultado = await criarServicoOcorrencias(repositorio, ia).sugerirPerguntas('token', PEDIDO);

    assert.deepEqual(resultado, {
      resposta: { status: 'com_perguntas', perguntas: ['Pergunta 1?', 'Pergunta 2?'] },
    });
    const telemetria = JSON.parse(log[0]);
    assert.equal(telemetria.qtd_perguntas, 2);
    assert.equal(telemetria.truncada, true);
    assert.equal(telemetria.resultado, 'com_perguntas');
  });

  test('IA desligada verifica vínculo, avisa no log e devolve indisponivel sem chamar a IA', async (t) => {
    const log = capturarLog(t);
    const repositorio = repositorioFalso({ buscarVinculo: { dados: [{ papel: 'morador' }] } });
    const ia = iaFalsa(null, { ativa: false });

    const resultado = await criarServicoOcorrencias(repositorio, ia).sugerirPerguntas('token', PEDIDO);

    assert.deepEqual(resultado, {
      resposta: { status: 'indisponivel', perguntas: [] },
    });
    assert.deepEqual(repositorio.chamadas, [['buscarVinculo', 'token', 1]]);
    assert.equal(ia.chamadas.length, 0);
    assert.equal(log.length, 1);
    assert.match(log[0], /IA desligada/);
    assert.doesNotMatch(log[0], /sk-|Bearer/);
  });

  for (const [nome, retornoIa, statusEsperado, motivoInvalido] of [
    ['timeout', { status: 'timeout', conteudo: null, usage: null, duracaoMs: 5000 }, 'timeout', null],
    ['erro HTTP', { status: 'erro_http', conteudo: null, usage: null, duracaoMs: 300, erro: { http: 500, mensagem: 'x' } }, 'erro_http', null],
    ['resposta sem conteúdo', { status: 'resposta_invalida', conteudo: null, usage: null, duracaoMs: 300 }, 'resposta_invalida', null],
    ['JSON quebrado', respostaIa('{"perguntas":'), 'resposta_invalida', 'json_invalido'],
    ['formato inválido', respostaIa({ perguntas: 'texto' }), 'resposta_invalida', 'formato_invalido'],
    ['lista só com itens inválidos', respostaIa({ perguntas: ['   ', 123] }), 'resposta_invalida', 'perguntas_invalidas'],
  ]) {
    test(`${nome} devolve indisponivel e registra telemetria sem bloquear`, async (t) => {
      const log = capturarLog(t);
      const repositorio = repositorioFalso({ buscarVinculo: { dados: [{ papel: 'morador' }] } });
      const ia = iaFalsa(retornoIa);

      const resultado = await criarServicoOcorrencias(repositorio, ia).sugerirPerguntas('token', PEDIDO);

      assert.deepEqual(resultado, {
        resposta: { status: 'indisponivel', perguntas: [] },
      });
      const telemetria = JSON.parse(log.at(-1));
      assert.equal(telemetria.status, statusEsperado);
      assert.equal(telemetria.motivo_invalido, motivoInvalido);
      assert.equal(telemetria.qtd_perguntas, 0);
      assert.equal(telemetria.truncada, false);
      assert.equal(telemetria.resultado, 'indisponivel');
    });
  }

  test('sem vínculo no condomínio devolve sem_acesso sem chamar a IA', async () => {
    const repositorio = repositorioFalso({ buscarVinculo: { dados: [] } });
    const ia = iaFalsa(respostaIa({ perguntas: ['Não deveria chamar'] }));

    const resultado = await criarServicoOcorrencias(repositorio, ia).sugerirPerguntas('token', PEDIDO);

    assert.deepEqual(resultado, { falha: 'sem_acesso' });
    assert.deepEqual(repositorio.chamadas, [['buscarVinculo', 'token', 1]]);
    assert.equal(ia.chamadas.length, 0);
  });

  test('prestador no condomínio devolve sem_acesso sem chamar a IA', async () => {
    const repositorio = repositorioFalso({ buscarVinculo: { dados: [{ papel: 'prestador' }] } });
    const ia = iaFalsa(respostaIa({ perguntas: ['Não deveria chamar'] }));

    const resultado = await criarServicoOcorrencias(repositorio, ia).sugerirPerguntas('token', PEDIDO);

    assert.deepEqual(resultado, { falha: 'sem_acesso' });
    assert.deepEqual(repositorio.chamadas, [['buscarVinculo', 'token', 1]]);
    assert.equal(ia.chamadas.length, 0);
  });

  for (const falha of ['sessao_invalida', 'falha_consulta']) {
    test(`${falha} ao consultar vínculo é repassada sem chamar a IA`, async () => {
      const repositorio = repositorioFalso({ buscarVinculo: { falha } });
      const ia = iaFalsa(respostaIa({ perguntas: [] }));

      const resultado = await criarServicoOcorrencias(repositorio, ia).sugerirPerguntas('token', PEDIDO);

      assert.deepEqual(resultado, { falha });
      assert.equal(ia.chamadas.length, 0);
    });
  }

  for (const [campo, nome, valor, mensagem = CAMPOS[campo]] of [
    ['condominio_id', 'ausente', undefined],
    ['condominio_id', 'em texto', '1'],
    ['condominio_id', 'zero', 0],
    ['condominio_id', 'negativo', -1],
    ['condominio_id', 'fracionado', 1.5],
    ['local', 'ausente', undefined],
    ['local', 'só com espaços', '   '],
    ['local', 'que não é texto', 10],
    ['local', 'com 121 caracteres', 'a'.repeat(121), 'Use no máximo 120 caracteres.'],
    ['descricao', 'ausente', undefined],
    ['descricao', 'só com espaços', ' \n '],
    ['descricao', 'que não é texto', ['x']],
    ['descricao', 'com 2001 caracteres', 'a'.repeat(2001), 'Use no máximo 2000 caracteres.'],
  ]) {
    test(`recusa ${campo} ${nome} sem consultar repositório nem IA`, async () => {
      const repositorio = repositorioFalso({});
      const ia = iaFalsa(respostaIa({ perguntas: [] }));

      const resultado = await criarServicoOcorrencias(repositorio, ia).sugerirPerguntas('token', {
        ...PEDIDO, [campo]: valor,
      });

      assert.deepEqual(resultado, { falha: 'dados_invalidos', campos: { [campo]: mensagem } });
      assert.equal(repositorio.chamadas.length, 0);
      assert.equal(ia.chamadas.length, 0);
    });
  }

  for (const [nome, dados] of [
    ['com todos os campos errados', { descricao: '', local: '', condominio_id: 0 }],
    ['com objeto vazio', {}],
    ['nulo', null],
    ['em lista', []],
  ]) {
    test(`pedido ${nome} devolve erros na ordem do formulário`, async () => {
      const repositorio = repositorioFalso({});
      const ia = iaFalsa(respostaIa({ perguntas: [] }));

      const resultado = await criarServicoOcorrencias(repositorio, ia).sugerirPerguntas('token', dados);

      assert.equal(resultado.falha, 'dados_invalidos');
      assert.deepEqual(Object.entries(resultado.campos), Object.entries(CAMPOS));
      assert.equal(repositorio.chamadas.length, 0);
      assert.equal(ia.chamadas.length, 0);
    });
  }

  test('aceita limites exatos (120 e 2000 caracteres) após trim', async (t) => {
    capturarLog(t);
    const localLimite = 'a'.repeat(120);
    const descricaoLimite = 'b'.repeat(2000);
    const repositorio = repositorioFalso({ buscarVinculo: { dados: [{ papel: 'sindico' }] } });
    const ia = iaFalsa(respostaIa({ perguntas: [] }));

    const resultado = await criarServicoOcorrencias(repositorio, ia).sugerirPerguntas('token', {
      condominio_id: 1,
      local: `  ${localLimite}  `,
      descricao: `\n ${descricaoLimite} \n`,
    });

    assert.deepEqual(resultado, { resposta: { status: 'sem_perguntas', perguntas: [] } });
    assert.equal(ia.chamadas[0].mensagens[1].content, `Local: <<<${localLimite}>>>\nDescrição: <<<${descricaoLimite}>>>`);
  });
});
