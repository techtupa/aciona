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
    registrar: metodo('registrar'),
  };
}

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

  test('com vínculo, devolve o papel, o total e as ocorrências', async () => {
    const paginacao = { pagina: 1, porPagina: 20 };
    const repositorio = repositorioFalso({
      buscarVinculo: { dados: [{ papel: 'sindico' }] },
      listarFila: { dados: [{ numero: 'AC-0001' }], total: 1 },
    });
    const resultado = await criarServicoOcorrencias(repositorio).listarFila('token', 1, paginacao);
    assert.deepEqual(resultado, { papel: 'sindico', total: 1, ocorrencias: [{ numero: 'AC-0001' }] });
    assert.deepEqual(repositorio.chamadas[1], ['listarFila', 'token', 1, paginacao]);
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

  for (const [nome, retorno, esperado] of [
    ['recusa de acesso', { erro: { status: 403, corpo: { code: '42501' } } }, { falha: 'sem_acesso' }],
    ['sessão expirada', { falha: 'sessao_invalida' }, { falha: 'sessao_invalida' }],
    ['registro sem número', { dados: [] }, { falha: 'conflito' }],
  ]) {
    test(`traduz ${nome}`, async () => {
      const servico = criarServicoOcorrencias(repositorioFalso({ registrar: retorno }));
      assert.deepEqual(await servico.registrar('token', ENVIO), esperado);
    });
  }
});
