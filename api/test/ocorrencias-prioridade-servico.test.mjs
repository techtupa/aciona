// ORB-95: regras da prioridade sugerida, com repositório e IA falsos.
// ORB-119: a leitura traz a categoria que vale, com o peso, e a gravação registra a categoria usada.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { criarServicoOcorrencias } from '../src/ocorrencias/servico.mjs';

const SEM_SUGESTAO = { numero: 'AC-0042', sugestao_prioridade: null, prioridade_motivo: null, prioridade_desatualizada: false };
const BASE = 'a'.repeat(32);
const VAZAMENTO = {
  local: 'Garagem, subsolo 1',
  descricao: 'Um cano estourou perto da vaga 12 e a água continua espalhando pelo piso.',
  complementos: [{ pergunta: 'Alguém está em risco?', resposta: 'Não, a garagem está vazia.' }],
  base: BASE,
  categoria: 'hidraulica',
  categoria_nome: 'Vazamentos e hidráulica',
  peso_prioridade: 1,
};
// sem categoria decidida nem sugerida: o banco devolve a categoria nula e o peso neutro
const LAMPADA = {
  local: 'Hall da Torre A', descricao: 'A lâmpada do hall está apagada desde ontem.', complementos: [], base: BASE,
  categoria: null, categoria_nome: null, peso_prioridade: 0,
};
const gravada = (nivel, motivo) => ({ numero: 'AC-0042', sugestao_prioridade: nivel, prioridade_motivo: motivo, prioridade_desatualizada: false });

function repositorioFalso(retornos) {
  const chamadas = [];
  const metodo = (nome) => async (...argumentos) => {
    chamadas.push([nome, ...argumentos]);
    return retornos[nome];
  };
  return {
    chamadas,
    buscarPrioridade: metodo('buscarPrioridade'),
    buscarRelatoPrioridade: metodo('buscarRelatoPrioridade'),
    registrarPrioridade: metodo('registrarPrioridade'),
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
  status: 'ok', conteudo: JSON.stringify(conteudo), usage: { prompt_tokens: 500, completion_tokens: 40 }, duracaoMs: 1100,
});

function capturarLog(t) {
  const linhas = [];
  for (const nivel of ['log', 'warn', 'error']) {
    t.mock.method(console, nivel, (...partes) => linhas.push(partes.join(' ')));
  }
  return linhas;
}

const INDISPONIVEL = { estado: 'indisponivel', nivel: null, nome: null, motivo: null };

describe('serviço: prioridade sugerida', () => {
  test('vazamento ativo: grava alta com o motivo, a base e a categoria lidas, e devolve com o nome de exibição', async (t) => {
    const log = capturarLog(t);
    const repositorio = repositorioFalso({
      buscarPrioridade: { dados: [SEM_SUGESTAO] },
      buscarRelatoPrioridade: { dados: [VAZAMENTO] },
      registrarPrioridade: { dados: [gravada('alta', 'Água espalhando pelo piso.')] },
    });
    const ia = iaFalsa(respostaIa({ prioridade: 'alta', motivo: 'Água espalhando pelo piso.' }));
    const r = await criarServicoOcorrencias(repositorio, ia).sugerirPrioridade('tk', 'AC-0042');

    assert.deepEqual(r.resposta, {
      numero: 'AC-0042',
      prioridade: { estado: 'sugerida', nivel: 'alta', nome: 'Alta', motivo: 'Água espalhando pelo piso.' },
    });
    assert.deepEqual(repositorio.chamadas.map((c) => c[0]), ['buscarPrioridade', 'buscarRelatoPrioridade', 'registrarPrioridade']);
    assert.deepEqual(repositorio.chamadas[0], ['buscarPrioridade', 'tk', 42]);
    assert.deepEqual(repositorio.chamadas[1], ['buscarRelatoPrioridade', 'tk', 42]);
    assert.deepEqual(repositorio.chamadas[2], ['registrarPrioridade', 'tk', {
      numero: 'AC-0042', nivel: 'alta', motivo: 'Água espalhando pelo piso.', modelo: 'modelo-teste', base: BASE,
      categoria: 'hidraulica', falha: null,
    }]);
    assert.equal(log.length, 1);
  });

  test('local, descrição, complementos e a categoria (ORB-119) vão para a IA, sem número, token nem base', async (t) => {
    capturarLog(t);
    const ia = iaFalsa(respostaIa({ prioridade: 'alta', motivo: 'Água espalhando.' }));
    await criarServicoOcorrencias(repositorioFalso({
      buscarPrioridade: { dados: [SEM_SUGESTAO] },
      buscarRelatoPrioridade: { dados: [VAZAMENTO] },
      registrarPrioridade: { dados: [gravada('alta', 'Água espalhando.')] },
    }), ia).sugerirPrioridade('token-secreto', 'AC-0042');

    assert.equal(ia.chamadas.length, 1);
    const enviado = JSON.stringify(ia.chamadas[0].mensagens);
    assert.match(enviado, /Pergunta 1: <<<Alguém está em risco\?>>>/);
    assert.match(enviado, /Resposta 1: <<<Não, a garagem está vazia.>>>/);
    for (const proibido of ['token-secreto', 'AC-0042', BASE]) assert.equal(enviado.includes(proibido), false, proibido);
    // ORB-119: a categoria que vale vai como dica, com o sinal do peso; o slug e o número do peso, não
    assert.match(enviado, /Categoria: <<<Vazamentos e hidráulica>>>/);
    assert.match(enviado, /Sinal da categoria: verificar dano ativo ou interrupção sem alternativa/);
    assert.equal(enviado.includes('hidraulica'), false, 'slug');
    assert.equal(ia.chamadas[0].formato.json_schema.name, 'sugestao_prioridade');
    // o prazo é o da integração (10 s), igual à categoria
    assert.equal(ia.chamadas[0].timeoutMs, undefined);
  });

  test('lâmpada apagada sem categoria: media aparece como "Média", com acento, e o prompt vai sem a dica', async (t) => {
    capturarLog(t);
    const ia = iaFalsa(respostaIa({ prioridade: 'media', motivo: 'Lâmpada apagada no hall.' }));
    const r = await criarServicoOcorrencias(repositorioFalso({
      buscarPrioridade: { dados: [SEM_SUGESTAO] },
      buscarRelatoPrioridade: { dados: [LAMPADA] },
      registrarPrioridade: { dados: [gravada('media', 'Lâmpada apagada no hall.')] },
    }), ia).sugerirPrioridade('tk', 'AC-0042');
    assert.deepEqual(r.resposta.prioridade, { estado: 'sugerida', nivel: 'media', nome: 'Média', motivo: 'Lâmpada apagada no hall.' });
    assert.equal(JSON.stringify(ia.chamadas[0].mensagens).includes('Categoria'), false);
  });

  test('os quatro níveis têm nome de exibição, e urgente é só mais um rótulo', async (t) => {
    capturarLog(t);
    const nomes = { urgente: 'Urgente', alta: 'Alta', media: 'Média', baixa: 'Baixa' };
    for (const [nivel, nome] of Object.entries(nomes)) {
      const repositorio = repositorioFalso({ buscarPrioridade: { dados: [gravada(nivel, 'Motivo.')] } });
      const r = await criarServicoOcorrencias(repositorio, iaFalsa(null)).sugerirPrioridade('tk', 'AC-0042');
      assert.deepEqual(r.resposta.prioridade, { estado: 'sugerida', nivel, nome, motivo: 'Motivo.' }, nivel);
      assert.deepEqual(repositorio.chamadas.map((c) => c[0]), ['buscarPrioridade'], nivel);
    }
  });

  test('informação insuficiente: revisão humana no lugar do nível, com o motivo dizendo o que falta', async (t) => {
    capturarLog(t);
    const r = await criarServicoOcorrencias(repositorioFalso({
      buscarPrioridade: { dados: [SEM_SUGESTAO] },
      buscarRelatoPrioridade: { dados: [{ local: 'Prédio', descricao: 'Tem um problema no prédio.', complementos: [], base: BASE }] },
      registrarPrioridade: { dados: [gravada('revisao_humana', 'O relato não diz qual é o problema.')] },
    }), iaFalsa(respostaIa({ prioridade: 'revisao_humana', motivo: 'O relato não diz qual é o problema.' })))
      .sugerirPrioridade('tk', 'AC-0042');
    assert.deepEqual(r.resposta.prioridade, {
      estado: 'revisao_humana', nivel: null, nome: null, motivo: 'O relato não diz qual é o problema.',
    });
  });

  test('já sugerida: devolve o estado atual sem chamar a IA', async (t) => {
    capturarLog(t);
    const repositorio = repositorioFalso({ buscarPrioridade: { dados: [gravada('baixa', 'Só aparência.')] } });
    const ia = iaFalsa(respostaIa({ prioridade: 'urgente', motivo: 'x' }));
    const r = await criarServicoOcorrencias(repositorio, ia).sugerirPrioridade('tk', 'AC-0042');
    assert.equal(r.resposta.prioridade.estado, 'sugerida');
    assert.equal(ia.chamadas.length, 0);
  });

  test('relato alterado depois da análise: desatualizada, sem nível nem motivo, e sem chamar a IA', async (t) => {
    capturarLog(t);
    const repositorio = repositorioFalso({
      buscarPrioridade: { dados: [{ ...gravada('media', 'Lâmpada apagada.'), prioridade_desatualizada: true }] },
    });
    const ia = iaFalsa(respostaIa({ prioridade: 'alta', motivo: 'x' }));
    const r = await criarServicoOcorrencias(repositorio, ia).sugerirPrioridade('tk', 'AC-0042');
    assert.deepEqual(r.resposta.prioridade, { estado: 'desatualizada', nivel: null, nome: null, motivo: null });
    assert.equal(ia.chamadas.length, 0);
  });

  test('relato alterado enquanto a IA respondia: o banco descarta, e a resposta é indisponível', async (t) => {
    capturarLog(t);
    const r = await criarServicoOcorrencias(repositorioFalso({
      buscarPrioridade: { dados: [SEM_SUGESTAO] },
      buscarRelatoPrioridade: { dados: [LAMPADA] },
      registrarPrioridade: { dados: [SEM_SUGESTAO] },
    }), iaFalsa(respostaIa({ prioridade: 'media', motivo: 'Lâmpada apagada.' }))).sugerirPrioridade('tk', 'AC-0042');
    assert.deepEqual(r.resposta.prioridade, INDISPONIVEL);
  });

  test('saída inválida da IA: só registra a tentativa e devolve indisponível', async (t) => {
    const casos = [
      ['nivel_fora_da_escala', respostaIa({ prioridade: 'critica', motivo: 'x' })],
      ['motivo_ausente', respostaIa({ prioridade: 'alta', motivo: '' })],
      ['json_invalido', { status: 'ok', conteudo: '{"prioridade":', usage: null, duracaoMs: 300 }],
    ];
    for (const [motivoInvalido, retorno] of casos) {
      const log = capturarLog(t);
      const repositorio = repositorioFalso({
        buscarPrioridade: { dados: [SEM_SUGESTAO] },
        buscarRelatoPrioridade: { dados: [LAMPADA] },
        registrarPrioridade: { dados: [SEM_SUGESTAO] },
      });
      const r = await criarServicoOcorrencias(repositorio, iaFalsa(retorno)).sugerirPrioridade('tk', 'AC-0042');
      assert.deepEqual(r.resposta.prioridade, INDISPONIVEL, motivoInvalido);
      assert.deepEqual(repositorio.chamadas[2], ['registrarPrioridade', 'tk', {
        numero: 'AC-0042', nivel: null, motivo: null, modelo: 'modelo-teste', base: BASE, categoria: null, falha: 'permanente',
      }], motivoInvalido);
      const telemetria = JSON.parse(log.at(-1));
      assert.equal(telemetria.status, 'resposta_invalida', motivoInvalido);
      assert.equal(telemetria.motivo_invalido, motivoInvalido);
      t.mock.restoreAll();
    }
  });

  test('timeout ou erro do provedor: indisponível, nunca erro para quem chama', async (t) => {
    for (const status of ['timeout', 'erro_http']) {
      capturarLog(t);
      const repositorio = repositorioFalso({
        buscarPrioridade: { dados: [SEM_SUGESTAO] },
        buscarRelatoPrioridade: { dados: [LAMPADA] },
        registrarPrioridade: { dados: [SEM_SUGESTAO] },
      });
      const r = await criarServicoOcorrencias(repositorio, iaFalsa({ status, conteudo: null, usage: null, duracaoMs: 10000 }))
        .sugerirPrioridade('tk', 'AC-0042');
      assert.deepEqual(r.resposta.prioridade, INDISPONIVEL, status);
      assert.equal(repositorio.chamadas[2][2].falha, 'temporaria', status);
      assert.equal(repositorio.chamadas[2][2].nivel, null, status);
      t.mock.restoreAll();
    }
  });

  test('IA desligada: indisponível, sem ler o relato e sem registrar tentativa', async (t) => {
    const log = capturarLog(t);
    const repositorio = repositorioFalso({ buscarPrioridade: { dados: [SEM_SUGESTAO] } });
    const r = await criarServicoOcorrencias(repositorio, iaFalsa(null, { ativa: false })).sugerirPrioridade('tk', 'AC-0042');
    assert.deepEqual(r.resposta, { numero: 'AC-0042', prioridade: INDISPONIVEL });
    assert.deepEqual(repositorio.chamadas.map((c) => c[0]), ['buscarPrioridade']);
    assert.match(log.join('\n'), /IA desligada/);
  });

  test('o banco não registrou a tentativa: continua 200 indisponível, e o erro vai para o log', async (t) => {
    const log = capturarLog(t);
    const r = await criarServicoOcorrencias(repositorioFalso({
      buscarPrioridade: { dados: [SEM_SUGESTAO] },
      buscarRelatoPrioridade: { dados: [LAMPADA] },
      registrarPrioridade: { falha: 'falha_gravacao' },
    }), iaFalsa({ status: 'timeout', conteudo: null, usage: null, duracaoMs: 10000 })).sugerirPrioridade('tk', 'AC-0042');
    assert.deepEqual(r.resposta.prioridade, INDISPONIVEL);
    assert.match(log.join('\n'), /não registrou a tentativa/);
  });

  test('falha ao gravar uma sugestão válida: 503 falha_consulta', async (t) => {
    capturarLog(t);
    for (const gravacao of [{ falha: 'falha_gravacao' }, { erro: { status: 500, corpo: { code: 'XX000' } } }]) {
      const r = await criarServicoOcorrencias(repositorioFalso({
        buscarPrioridade: { dados: [SEM_SUGESTAO] },
        buscarRelatoPrioridade: { dados: [LAMPADA] },
        registrarPrioridade: gravacao,
      }), iaFalsa(respostaIa({ prioridade: 'media', motivo: 'Lâmpada apagada.' }))).sugerirPrioridade('tk', 'AC-0042');
      assert.deepEqual(r, { falha: 'falha_consulta' });
    }
  });

  test('número fora do formato, inexistente ou que a pessoa não enxerga: não encontrada', async (t) => {
    capturarLog(t);
    const vazio = repositorioFalso({ buscarPrioridade: { dados: [] } });
    for (const numero of ['AC-42', 'ac-0042', '', undefined]) {
      assert.deepEqual(await criarServicoOcorrencias(vazio, iaFalsa(null)).sugerirPrioridade('tk', numero), { falha: 'nao_encontrada' });
    }
    assert.equal(vazio.chamadas.length, 0, 'formato errado não consulta o banco');
    // o prestador, o síndico de outro condomínio e a conta bloqueada não enxergam a ocorrência (RLS)
    assert.deepEqual(await criarServicoOcorrencias(vazio, iaFalsa(null)).sugerirPrioridade('tk', 'AC-0042'), { falha: 'nao_encontrada' });
    // a ocorrência sumiu entre as duas leituras
    const sumiu = repositorioFalso({ buscarPrioridade: { dados: [SEM_SUGESTAO] }, buscarRelatoPrioridade: { dados: [] } });
    assert.deepEqual(await criarServicoOcorrencias(sumiu, iaFalsa(respostaIa({}))).sugerirPrioridade('tk', 'AC-0042'), { falha: 'nao_encontrada' });
  });

  test('banco indisponível ou sessão expirada nas leituras', async (t) => {
    capturarLog(t);
    for (const falha of ['falha_consulta', 'sessao_invalida']) {
      const r1 = await criarServicoOcorrencias(repositorioFalso({ buscarPrioridade: { falha } }), iaFalsa(null)).sugerirPrioridade('tk', 'AC-0042');
      assert.deepEqual(r1, { falha }, falha);
      const r2 = await criarServicoOcorrencias(repositorioFalso({
        buscarPrioridade: { dados: [SEM_SUGESTAO] }, buscarRelatoPrioridade: { falha },
      }), iaFalsa(respostaIa({}))).sugerirPrioridade('tk', 'AC-0042');
      assert.deepEqual(r2, { falha }, falha);
    }
  });

  test('telemetria: uma linha por chamada, sem o texto do relato, das perguntas nem das respostas', async (t) => {
    const log = capturarLog(t);
    await criarServicoOcorrencias(repositorioFalso({
      buscarPrioridade: { dados: [SEM_SUGESTAO] },
      buscarRelatoPrioridade: { dados: [VAZAMENTO] },
      registrarPrioridade: { dados: [gravada('alta', 'Água espalhando pelo piso.')] },
    }), iaFalsa(respostaIa({ prioridade: 'alta', motivo: 'Água espalhando pelo piso.' }))).sugerirPrioridade('tk', 'AC-0042');

    assert.equal(log.length, 1);
    assert.deepEqual(JSON.parse(log[0]), {
      evento: 'sugestao_prioridade',
      numero: 'AC-0042',
      qtd_complementos: 1,
      peso_prioridade: 1,
      modelo: 'modelo-teste',
      status: 'ok',
      motivo_invalido: null,
      tokens_entrada: 500,
      tokens_saida: 40,
      duracao_ms: 1100,
      resultado: 'sugerida',
      falha: null,
    });
    for (const texto of ['cano', 'Garagem', 'risco', 'vazia', 'Água espalhando', 'hidráulica']) assert.equal(log[0].includes(texto), false, texto);
  });

  test('telemetria: a prioridade pedida pela rota de categoria leva origem "rota_categoria" (ORB-119)', async (t) => {
    const log = capturarLog(t);
    await criarServicoOcorrencias(repositorioFalso({
      buscarPrioridade: { dados: [SEM_SUGESTAO] },
      buscarRelatoPrioridade: { dados: [VAZAMENTO] },
      registrarPrioridade: { dados: [gravada('alta', 'Água espalhando pelo piso.')] },
    }), iaFalsa(respostaIa({ prioridade: 'alta', motivo: 'Água espalhando pelo piso.' })))
      .sugerirPrioridade('tk', 'AC-0042', { origem: 'rota_categoria' });

    assert.equal(log.length, 1);
    assert.equal(JSON.parse(log[0]).origem, 'rota_categoria');
  });
});

describe('serviço: prioridade na fila', () => {
  test('cada item ganha prioridade, sem mudar classificacao nem a ordem', async () => {
    const linha = (numero, prioridade) => ({
      numero, categoria: null, local: 'Hall', resumo: 'Relato', status: 'registrada', origem: 'formulario',
      criado_em: '2026-12-05T12:00:00Z', classificacao: 'a_classificar', categoria_slug: null,
      sugestao_slug: null, sugestao_nome: null, sugestao_motivo: null, ...prioridade,
    });
    const repositorio = {
      buscarVinculo: async () => ({ dados: [{ papel: 'sindico' }] }),
      listarFila: async () => ({
        total: 4,
        dados: [
          linha('AC-0004', { sugestao_prioridade: 'baixa', prioridade_motivo: 'Só aparência.', prioridade_desatualizada: false }),
          linha('AC-0003', { sugestao_prioridade: 'urgente', prioridade_motivo: 'Cheiro de gás.', prioridade_desatualizada: false }),
          linha('AC-0002', { sugestao_prioridade: 'media', prioridade_motivo: 'Lâmpada.', prioridade_desatualizada: true }),
          linha('AC-0001', { sugestao_prioridade: null, prioridade_motivo: null, prioridade_desatualizada: false }),
        ],
      }),
    };
    const r = await criarServicoOcorrencias(repositorio, iaFalsa(null)).listarFila('tk', 1, { pagina: 1, porPagina: 20 });

    assert.deepEqual(r.ocorrencias.map((o) => o.numero), ['AC-0004', 'AC-0003', 'AC-0002', 'AC-0001'], 'urgente não sobe na fila');
    assert.deepEqual(r.ocorrencias.map((o) => o.prioridade), [
      { estado: 'sugerida', nivel: 'baixa', nome: 'Baixa', motivo: 'Só aparência.' },
      { estado: 'sugerida', nivel: 'urgente', nome: 'Urgente', motivo: 'Cheiro de gás.' },
      { estado: 'desatualizada', nivel: null, nome: null, motivo: null },
      INDISPONIVEL,
    ]);
    assert.deepEqual(Object.keys(r.ocorrencias[0]), [
      'numero', 'categoria', 'local', 'resumo', 'status', 'origem', 'criado_em',
      'classificacao', 'prioridade', 'prioridade_vigente', 'responsavel',
    ]);
    assert.deepEqual(r.ocorrencias[0].classificacao, { estado: 'a_classificar', sugestao: null, categoria: null });
  });
});
