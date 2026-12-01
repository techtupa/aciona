import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { criarServicoOcorrencias, validarCondominio } from '../src/ocorrencias/servico.mjs';

const ENVIO = {
  condominio_id: 1,
  local: '  Hall  ',
  descricao: ' Lâmpada apagada ',
  id_solicitacao: '3f2b8c1a-9d4e-4f6a-8b2c-1a2b3c4d5e6f',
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
  test('valida o identificador do condomínio', () => {
    assert.deepEqual(validarCondominio('12'), { condominioId: 12 });
    for (const texto of [null, '', '0', 'abc']) {
      assert.deepEqual(validarCondominio(texto), { campos: { condominio_id: 'Informe o condomínio.' } });
    }
  });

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
      listarFila: {
        dados: [{
          numero: 'AC-0001', categoria: null, classificacao: 'sugerida', categoria_slug: null,
          sugestao_slug: 'gas', sugestao_nome: 'Gás', sugestao_motivo: 'Cheiro de gás.',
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
      }],
    });
    assert.deepEqual(repositorio.chamadas[1], ['listarFila', 'token', 1, paginacao]);
  });
});

describe('serviço de ocorrências: registro', () => {
  test('com campos inválidos, não chega ao repositório', async () => {
    const repositorio = repositorioFalso({});
    const resultado = await criarServicoOcorrencias(repositorio).registrar('token', {});
    assert.equal(resultado.falha, 'dados_invalidos');
    assert.ok(resultado.campos.local);
    assert.deepEqual(repositorio.chamadas, []);
  });

  test('grava os dados conferidos, com origem formulário, e devolve o número', async () => {
    const repositorio = repositorioFalso({ registrar: { dados: [{ numero: 'AC-0001', ja_existia: false }] } });
    const resultado = await criarServicoOcorrencias(repositorio).registrar('token', ENVIO);
    assert.deepEqual(resultado, { registro: { numero: 'AC-0001', ja_existia: false } });
    assert.deepEqual(repositorio.chamadas, [['registrar', 'token', {
      condominioId: 1,
      local: 'Hall',
      descricao: 'Lâmpada apagada',
      categoria: null,
      origem: 'formulario',
      idSolicitacao: ENVIO.id_solicitacao,
    }]]);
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
