import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { criarServicoOcorrencias, validarCondominio } from '../src/ocorrencias/servico.mjs';

const ENVIO = {
  condominio_id: 1,
  local: '  Hall  ',
  descricao: ' Lâmpada apagada ',
  id_solicitacao: '3f2b8c1a-9d4e-4f6a-8b2c-1a2b3c4d5e6f',
};

// O que o repositório recebe quando o ENVIO é aceito.
const OCORRENCIA = {
  condominioId: 1,
  local: 'Hall',
  descricao: 'Lâmpada apagada',
  categoria: null,
  origem: 'formulario',
  idSolicitacao: ENVIO.id_solicitacao,
};

const GRAVADO = { dados: [{ numero: 'AC-0001', ja_existia: false }] };

// Mensagem de cada campo, na ordem do formulário.
const CAMPOS = {
  condominio_id: 'Informe o condomínio.',
  local: 'Informe o local do problema.',
  descricao: 'Descreva o problema.',
  categoria: 'Tópico inválido.',
  id_solicitacao: 'Identificador de envio ausente ou inválido.',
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
    buscarVinculo: metodo('buscarVinculo'),
    listarFila: metodo('listarFila'),
    listarProprias: metodo('listarProprias'),
    buscarAndamento: metodo('buscarAndamento'),
    registrar: metodo('registrar'),
  };
}

// A recusa do banco, como o repositório a entrega ao serviço.
const recusaDoBanco = (status, corpo) => ({ erro: { status, corpo } });

describe('serviço de ocorrências: fila', () => {
  for (const [texto, condominioId] of [['12', 12], ['999999999', 999999999]]) {
    test(`aceita o condomínio ${JSON.stringify(texto)}`, () => {
      assert.deepEqual(validarCondominio(texto), { condominioId });
    });
  }

  for (const texto of [null, '', 'abc', '0', '-1', '1.5', '1 or 1', '01', '1000000000']) {
    test(`recusa o condomínio ${JSON.stringify(texto)}`, () => {
      assert.deepEqual(validarCondominio(texto), { campos: { condominio_id: CAMPOS.condominio_id } });
    });
  }

  test('sem vínculo, não consulta a fila', async () => {
    const repositorio = repositorioFalso({ buscarVinculo: { dados: [] } });
    const resultado = await criarServicoOcorrencias(repositorio).listarFila('token', 1, { pagina: 1, porPagina: 20 });
    assert.deepEqual(resultado, { falha: 'sem_acesso' });
    assert.deepEqual(repositorio.chamadas, [['buscarVinculo', 'token', 1]]);
  });

  test('prestador não consulta a fila', async () => {
    const repositorio = repositorioFalso({ buscarVinculo: { dados: [{ papel: 'prestador' }] } });
    const resultado = await criarServicoOcorrencias(repositorio).listarFila('token', 1, { pagina: 1, porPagina: 20 });
    assert.deepEqual(resultado, { falha: 'sem_acesso' });
    assert.deepEqual(repositorio.chamadas, [['buscarVinculo', 'token', 1]]);
  });

  test('morador: página vazia não chama buscarAndamento e devolve o papel dele', async () => {
    const paginacao = { pagina: 1, porPagina: 20 };
    const repositorio = repositorioFalso({
      buscarVinculo: { dados: [{ papel: 'morador' }] },
      listarProprias: { dados: [], total: 0 },
    });
    const resultado = await criarServicoOcorrencias(repositorio).listarFila('token', 1, paginacao);
    assert.deepEqual(resultado, { papel: 'morador', total: 0, ocorrencias: [] });
    assert.deepEqual(repositorio.chamadas, [
      ['buscarVinculo', 'token', 1],
      ['listarProprias', 'token', 1, paginacao],
    ]);
  });

  test('morador: lê a página enxuta, chama buscarAndamento uma vez e devolve sem id nem triagem, na ordem da página', async () => {
    const paginacao = { pagina: 1, porPagina: 20 };
    const repositorio = repositorioFalso({
      buscarVinculo: { dados: [{ papel: 'morador' }] },
      listarProprias: {
        dados: [
          {
            id: 42, numero: 'AC-0042', local: 'Rampa', resumo: 'Água na rampa',
            status: 'resolvida', criado_em: '2026-12-05T00:55:40Z',
          },
          {
            id: 41, numero: 'AC-0041', local: 'Portão', resumo: 'Portão travando',
            status: 'em_andamento', criado_em: '2026-12-04T10:00:00Z',
          },
        ],
        total: 2,
      },
      // Ordem invertida de propósito: o resultado preserva a ordem da página
      buscarAndamento: {
        dados: [
          { id: 41, ultima_atualizacao: '2026-12-04T14:10:00Z', conclusao: null },
          { id: 42, ultima_atualizacao: '2026-12-05T14:40:51Z', conclusao: { nota: 'Limpo.', criado_em: '2026-12-05T14:40:51Z' } },
        ],
      },
    });
    const resultado = await criarServicoOcorrencias(repositorio).listarFila('token', 1, paginacao);
    assert.deepEqual(resultado, {
      papel: 'morador',
      total: 2,
      ocorrencias: [
        {
          numero: 'AC-0042', local: 'Rampa', resumo: 'Água na rampa',
          status: 'resolvida', criado_em: '2026-12-05T00:55:40Z', ultima_atualizacao: '2026-12-05T14:40:51Z',
        },
        {
          numero: 'AC-0041', local: 'Portão', resumo: 'Portão travando',
          status: 'em_andamento', criado_em: '2026-12-04T10:00:00Z', ultima_atualizacao: '2026-12-04T14:10:00Z',
        },
      ],
    });
    assert.deepEqual(repositorio.chamadas, [
      ['buscarVinculo', 'token', 1],
      ['listarProprias', 'token', 1, paginacao],
      ['buscarAndamento', 'token', [42, 41]],
    ]);
  });

  test('morador: id sem linha em buscarAndamento vira falha_consulta', async () => {
    const repositorio = repositorioFalso({
      buscarVinculo: { dados: [{ papel: 'morador' }] },
      listarProprias: {
        dados: [
          { id: 42, numero: 'AC-0042', local: 'Rampa', resumo: 'Água', status: 'registrada', criado_em: '2026-12-05T00:55:40Z' },
          { id: 41, numero: 'AC-0041', local: 'Hall', resumo: 'Luz', status: 'registrada', criado_em: '2026-12-04T00:55:40Z' },
        ],
        total: 2,
      },
      buscarAndamento: { dados: [{ id: 42, ultima_atualizacao: '2026-12-05T00:55:40Z', conclusao: null }] },
    });
    const resultado = await criarServicoOcorrencias(repositorio).listarFila('token', 1, { pagina: 1, porPagina: 20 });
    assert.deepEqual(resultado, { falha: 'falha_consulta' });
  });

  for (const falha of ['sessao_invalida', 'falha_consulta']) {
    test(`morador: ${falha} em buscarAndamento é devolvida como veio`, async () => {
      const repositorio = repositorioFalso({
        buscarVinculo: { dados: [{ papel: 'morador' }] },
        listarProprias: {
          dados: [{ id: 42, numero: 'AC-0042', local: 'Rampa', resumo: 'Água', status: 'registrada', criado_em: '2026-12-05T00:55:40Z' }],
          total: 1,
        },
        buscarAndamento: { falha },
      });
      const resultado = await criarServicoOcorrencias(repositorio).listarFila('token', 1, { pagina: 1, porPagina: 20 });
      assert.deepEqual(resultado, { falha });
    });
  }

  test('com vínculo, devolve o papel, o total e as ocorrências sem chamar buscarAndamento para o síndico', async () => {
    const paginacao = { pagina: 1, porPagina: 20 };
    const repositorio = repositorioFalso({
      buscarVinculo: { dados: [{ papel: 'sindico' }] },
      listarFila: {
        dados: [{
          numero: 'AC-0001', categoria: null, classificacao: 'sugerida', categoria_slug: null,
          sugestao_slug: 'gas', sugestao_nome: 'Gás', sugestao_motivo: 'Cheiro de gás.',
          sugestao_prioridade: 'urgente', prioridade_motivo: 'Cheiro forte de gás.', prioridade_desatualizada: false,
        }],
        total: 1,
      },
    });
    const resultado = await criarServicoOcorrencias(repositorio).listarFila('token', 1, paginacao);
    assert.deepEqual(resultado, {
      papel: 'sindico',
      total: 1,
      ocorrencias: [{
        numero: 'AC-0001',
        categoria: null,
        classificacao: { estado: 'sugerida', sugestao: { slug: 'gas', nome: 'Gás', motivo: 'Cheiro de gás.' }, categoria: null },
        prioridade: { estado: 'sugerida', nivel: 'urgente', nome: 'Urgente', motivo: 'Cheiro forte de gás.' },
        responsavel: null,
      }],
    });
    assert.deepEqual(repositorio.chamadas, [
      ['buscarVinculo', 'token', 1],
      ['listarFila', 'token', 1, paginacao, { semAgrupados: true }],
    ]);
  });
});

describe('serviço de ocorrências: registro', () => {
  for (const [campo, nome, valor, mensagem = CAMPOS[campo]] of [
    ['condominio_id', 'ausente', undefined],
    ['condominio_id', 'em texto', '1'],
    ['condominio_id', 'zero', 0],
    ['condominio_id', 'negativo', -1],
    ['condominio_id', 'fracionado', 1.5],
    ['local', 'vazio', ''],
    ['local', 'só com espaços', '   '],
    ['local', 'com 121 caracteres', 'a'.repeat(121), 'Use no máximo 120 caracteres.'],
    ['descricao', 'vazia', ''],
    ['descricao', 'só com espaços', ' \n '],
    ['descricao', 'com 2001 caracteres', 'a'.repeat(2001), 'Use no máximo 2000 caracteres.'],
    ['categoria', 'vazia', ''],
    ['categoria', 'com maiúsculas', 'Eletrica'],
    ['categoria', 'com 31 caracteres', 'a'.repeat(31)],
    ['categoria', 'que não é texto', 3],
    ['id_solicitacao', 'ausente', undefined],
    ['id_solicitacao', 'fora do formato', 'abc'],
    ['id_solicitacao', 'que não é texto', 123],
  ]) {
    test(`recusa ${campo} ${nome}, sem chegar ao repositório`, async () => {
      const repositorio = repositorioFalso({ registrar: GRAVADO });
      const resultado = await criarServicoOcorrencias(repositorio).registrar('token', { ...ENVIO, [campo]: valor });
      assert.deepEqual(resultado, { falha: 'dados_invalidos', campos: { [campo]: mensagem } });
      assert.deepEqual(repositorio.chamadas, []);
    });
  }

  const { categoria, ...obrigatorios } = CAMPOS;
  for (const [nome, dados, campos] of [
    // chaves na ordem inversa: a ordem das mensagens não pode depender da ordem do envio
    ['com todos os campos errados',
      { id_solicitacao: 'abc', categoria: 1, descricao: '', local: '', condominio_id: 0 }, CAMPOS],
    ['com objeto vazio', {}, obrigatorios],
    ['nulo', null, obrigatorios],
    ['em lista', [], obrigatorios],
  ]) {
    test(`envio ${nome} devolve um erro por campo, na ordem do formulário`, async () => {
      const repositorio = repositorioFalso({ registrar: GRAVADO });
      const resultado = await criarServicoOcorrencias(repositorio).registrar('token', dados);
      assert.equal(resultado.falha, 'dados_invalidos');
      // em pares, porque o deepEqual de objetos não compara a ordem das chaves
      assert.deepEqual(Object.entries(resultado.campos), Object.entries(campos));
      assert.deepEqual(repositorio.chamadas, []);
    });
  }

  for (const [nome, dados] of [
    ['local com 120 caracteres', { local: 'a'.repeat(120) }],
    ['descrição com 2000 caracteres', { descricao: 'a'.repeat(2000) }],
  ]) {
    test(`aceita ${nome} e grava o texto sem os espaços sobrando`, async () => {
      const repositorio = repositorioFalso({ registrar: GRAVADO });
      const comEspacos = Object.fromEntries(Object.entries(dados).map(([campo, texto]) => [campo, `  ${texto} \n`]));
      await criarServicoOcorrencias(repositorio).registrar('token', { ...ENVIO, ...comEspacos });
      assert.deepEqual(repositorio.chamadas, [['registrar', 'token', { ...OCORRENCIA, ...dados }]]);
    });
  }

  test('aceita categoria nula', async () => {
    const repositorio = repositorioFalso({ registrar: GRAVADO });
    await criarServicoOcorrencias(repositorio).registrar('token', { ...ENVIO, categoria: null });
    assert.deepEqual(repositorio.chamadas, [['registrar', 'token', OCORRENCIA]]);
  });

  test('grava os dados conferidos, com origem formulário, e devolve o número', async () => {
    const repositorio = repositorioFalso({ registrar: GRAVADO });
    const resultado = await criarServicoOcorrencias(repositorio).registrar('token', ENVIO);
    assert.deepEqual(resultado, { registro: { numero: 'AC-0001', ja_existia: false } });
    assert.deepEqual(repositorio.chamadas, [['registrar', 'token', OCORRENCIA]]);
  });

  for (const [nome, valor, mensagem] of [
    ['que não é lista (texto)', 'nao é lista', 'Envie uma lista de complementos.'],
    ['que não é lista (número)', 12, 'Envie uma lista de complementos.'],
    ['que não é lista (objeto)', { pergunta: 'Onde?', resposta: 'Aqui.' }, 'Envie uma lista de complementos.'],
    ['com mais de 2 itens', [
      { pergunta: '1?', resposta: 'a' },
      { pergunta: '2?', resposta: 'b' },
      { pergunta: '3?', resposta: 'c' },
    ], 'Envie no máximo 2 complementos.'],
    ['com item nulo', [null], 'Cada complemento precisa de pergunta e resposta.'],
    ['com item em lista', [['Onde?', 'Aqui']], 'Cada complemento precisa de pergunta e resposta.'],
    ['com item em texto', ['Onde?'], 'Cada complemento precisa de pergunta e resposta.'],
    ['sem pergunta', [{ resposta: 'Sim.' }], 'Cada complemento precisa de pergunta e resposta.'],
    ['sem resposta', [{ pergunta: 'Continua?' }], 'Cada complemento precisa de pergunta e resposta.'],
    ['com pergunta que não é texto', [{ pergunta: 1, resposta: 'Sim.' }], 'Cada complemento precisa de pergunta e resposta.'],
    ['com resposta que não é texto', [{ pergunta: 'Continua?', resposta: true }], 'Cada complemento precisa de pergunta e resposta.'],
    ['com pergunta só com espaços', [{ pergunta: ' \n ', resposta: 'Sim.' }], 'Cada complemento precisa de pergunta e resposta.'],
    ['com resposta só com espaços', [{ pergunta: 'Continua?', resposta: '   ' }], 'Cada complemento precisa de pergunta e resposta.'],
    ['com pergunta de 161 caracteres', [{ pergunta: 'p'.repeat(161), resposta: 'Sim.' }], 'Use no máximo 160 caracteres em cada pergunta.'],
    ['com resposta de 501 caracteres', [{ pergunta: 'Onde?', resposta: 'r'.repeat(501) }], 'Use no máximo 500 caracteres em cada resposta.'],
  ]) {
    test(`recusa complementos ${nome}, sem chegar ao repositório`, async () => {
      const repositorio = repositorioFalso({ registrar: GRAVADO });
      const resultado = await criarServicoOcorrencias(repositorio).registrar('token', { ...ENVIO, complementos: valor });
      assert.deepEqual(resultado, { falha: 'dados_invalidos', campos: { complementos: mensagem } });
      assert.deepEqual(repositorio.chamadas, []);
    });
  }

  test('envio com todos os campos errados incluindo complementos mantém a ordem dos campos', async () => {
    const repositorio = repositorioFalso({ registrar: GRAVADO });
    const resultado = await criarServicoOcorrencias(repositorio).registrar('token', {
      complementos: 'x',
      id_solicitacao: 'abc',
      categoria: 1,
      descricao: '',
      local: '',
      condominio_id: 0,
    });
    assert.equal(resultado.falha, 'dados_invalidos');
    assert.deepEqual(
      Object.entries(resultado.campos),
      Object.entries({ ...CAMPOS, complementos: 'Envie uma lista de complementos.' }),
    );
    assert.deepEqual(repositorio.chamadas, []);
  });

  for (const [nome, valor] of [['nulos', null], ['lista vazia', []]]) {
    test(`aceita complementos ${nome} sem acrescentar complementos ao repositório`, async () => {
      const repositorio = repositorioFalso({ registrar: GRAVADO });
      await criarServicoOcorrencias(repositorio).registrar('token', { ...ENVIO, complementos: valor });
      assert.deepEqual(repositorio.chamadas, [['registrar', 'token', OCORRENCIA]]);
    });
  }

  test('aceita 1 complemento válido e preserva a descrição intacta', async () => {
    const repositorio = repositorioFalso({ registrar: GRAVADO });
    const resultado = await criarServicoOcorrencias(repositorio).registrar('token', {
      ...ENVIO,
      complementos: [{ pergunta: '  Onde fica?  ', resposta: '  Na garagem. \n', extra: 'ignorado' }],
    });
    assert.deepEqual(resultado, { registro: { numero: 'AC-0001', ja_existia: false } });
    assert.deepEqual(repositorio.chamadas, [[
      'registrar',
      'token',
      {
        ...OCORRENCIA,
        complementos: [{ pergunta: 'Onde fica?', resposta: 'Na garagem.' }],
      },
    ]]);
  });

  test('aceita 2 complementos nos limites (160 e 500) junto com descrição de 2000 caracteres', async () => {
    const repositorio = repositorioFalso({ registrar: GRAVADO });
    const descricao2000 = 'd'.repeat(2000);
    const pergunta160 = 'p'.repeat(160);
    const resposta500 = 'r'.repeat(500);
    await criarServicoOcorrencias(repositorio).registrar('token', {
      ...ENVIO,
      descricao: `  ${descricao2000}  `,
      complementos: [
        { pergunta: `  ${pergunta160}  `, resposta: ` \n ${resposta500} ` },
        { pergunta: 'Quando começou?', resposta: 'Há 2 horas.' },
      ],
    });
    assert.deepEqual(repositorio.chamadas, [[
      'registrar',
      'token',
      {
        ...OCORRENCIA,
        descricao: descricao2000,
        complementos: [
          { pergunta: pergunta160, resposta: resposta500 },
          { pergunta: 'Quando começou?', resposta: 'Há 2 horas.' },
        ],
      },
    ]]);
  });

  const categoriaRecusada = { falha: 'dados_invalidos', campos: { categoria: CAMPOS.categoria } };
  const condominioRecusado = { falha: 'dados_invalidos', campos: { condominio_id: 'Condomínio não encontrado.' } };
  const textoRecusado = { falha: 'dados_invalidos', mensagem: 'Confira o local e a descrição.' };
  for (const [nome, retorno, esperado] of [
    ['recusa de acesso', recusaDoBanco(403, { code: '42501' }), { falha: 'sem_acesso' }],
    ['categoria inexistente, citada nos detalhes',
      recusaDoBanco(409, { code: '23503', details: 'Key (categoria)=(x) is not present.' }), categoriaRecusada],
    ['categoria inexistente, citada só na mensagem',
      recusaDoBanco(409, { code: '23503', message: 'violates foreign key constraint on categoria' }), categoriaRecusada],
    ['condomínio inexistente',
      recusaDoBanco(409, { code: '23503', details: 'Key (condominio_id)=(99) is not present.' }), condominioRecusado],
    ['chave estrangeira sem detalhes', recusaDoBanco(409, { code: '23503' }), condominioRecusado],
    ['violação de check (23514)', recusaDoBanco(400, { code: '23514' }), textoRecusado],
    ['texto longo demais (22001)', recusaDoBanco(400, { code: '22001' }), textoRecusado],
    ['sessão expirada', { falha: 'sessao_invalida' }, { falha: 'sessao_invalida' }],
    ['registro sem número', { dados: [] }, { falha: 'conflito' }],
  ]) {
    test(`traduz ${nome}`, async () => {
      const servico = criarServicoOcorrencias(repositorioFalso({ registrar: retorno }));
      assert.deepEqual(await servico.registrar('token', ENVIO), esperado);
    });
  }

  for (const [nome, status, corpo] of [
    ['código desconhecido', 400, { code: 'P0001' }],
    ['erro sem corpo em JSON', 500, null],
  ]) {
    test(`traduz ${nome} como falha_gravacao e registra no log`, async (t) => {
      // a função vazia no lugar do console.error mantém a saída dos testes limpa
      const log = t.mock.method(console, 'error', () => {});
      const servico = criarServicoOcorrencias(repositorioFalso({ registrar: recusaDoBanco(status, corpo) }));
      assert.deepEqual(await servico.registrar('token', ENVIO), { falha: 'falha_gravacao' });
      assert.deepEqual(log.mock.calls.map((chamada) => chamada.arguments), [['Erro do banco ao gravar:', status, corpo]]);
    });
  }
});
