// ORB-116: regras do serviço no encaminhamento, com o repositório falso.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { criarServicoOcorrencias } from '../src/ocorrencias/servico.mjs';

const PESSOA = '00000000-0000-0000-0000-0000000000a7';
const linha = {
  numero: 'AC-0042', condominio_id: 3, status: 'registrada', categoria: null, classificacao: 'a_classificar',
  categoria_slug: null, sugestao_slug: null, sugestao_nome: null, sugestao_motivo: null,
};

function repositorioFalso(retornos = {}) {
  const chamadas = [];
  const metodo = (nome, padrao) => async (...argumentos) => {
    chamadas.push([nome, ...argumentos]);
    return retornos[nome] ?? padrao;
  };
  return {
    chamadas,
    buscarOcorrencia: metodo('buscarOcorrencia', { dados: [linha] }),
    buscarVinculo: metodo('buscarVinculo', { dados: [{ papel: 'sindico' }] }),
    buscarEncaminhamento: metodo('buscarEncaminhamento', { dados: [] }),
    encaminhar: metodo('encaminhar', {
      dados: [{ numero: 'AC-0042', status: 'em_andamento', responsavel: null, encaminhamento: null, alterado: true }],
    }),
  };
}

describe('serviço: encaminhamento', () => {
  test('o papel é conferido pelo vínculo com o condomínio da ocorrência, antes de gravar', async () => {
    const repositorio = repositorioFalso();
    await criarServicoOcorrencias(repositorio).encaminhar('tk', 'AC-0042', { acao: 'delegar', usuario_id: PESSOA });
    assert.deepEqual(repositorio.chamadas, [
      ['buscarOcorrencia', 'tk', 42],
      ['buscarVinculo', 'tk', 3],
      ['encaminhar', 'tk', 'AC-0042', PESSOA],
    ]);
  });

  test('a consulta não devolve o condomínio', async () => {
    const { resposta } = await criarServicoOcorrencias(repositorioFalso()).consultarEncaminhamento('tk', 'AC-0042');
    assert.deepEqual(Object.keys(resposta), ['numero', 'status', 'classificacao', 'responsavel', 'encaminhamento']);
  });

  test('a falha da gravação segue como falha_gravacao, sem virar consulta', async () => {
    const servico = criarServicoOcorrencias(repositorioFalso({ encaminhar: { falha: 'falha_gravacao' } }));
    assert.deepEqual(await servico.encaminhar('tk', 'AC-0042', { acao: 'assumir' }), { falha: 'falha_gravacao' });
  });

  test('o conflito não relê o estado', async () => {
    const repositorio = repositorioFalso({ encaminhar: { erro: { status: 409, corpo: { code: '23505' } } } });
    const resultado = await criarServicoOcorrencias(repositorio).encaminhar('tk', 'AC-0042', { acao: 'assumir' });
    assert.deepEqual(resultado, { falha: 'responsavel_alterado' });
    assert.deepEqual(repositorio.chamadas.map(([nome]) => nome), ['buscarOcorrencia', 'buscarVinculo', 'encaminhar']);
  });
});
