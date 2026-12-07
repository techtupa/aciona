// ORB-120: regras da consulta do relato completo, com repositório falso.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { criarServicoOcorrencias } from '../src/ocorrencias/servico.mjs';

const LINHA = { numero: 'AC-0042', condominio_id: 7, status: 'registrada' };
const RELATO = { descricao: 'O ralo transbordou.', complementos: [] };

// Repositório falso: anota cada chamada e devolve o que o teste definiu.
function repositorioFalso(retornos) {
  const chamadas = [];
  const metodo = (nome) => async (...argumentos) => {
    chamadas.push([nome, ...argumentos]);
    return retornos[nome];
  };
  return {
    chamadas,
    buscarCabecalho: metodo('buscarCabecalho'),
    buscarVinculo: metodo('buscarVinculo'),
    buscarRelatoCompleto: metodo('buscarRelatoCompleto'),
  };
}

const consultar = async (retornos, numero = 'AC-0042') => {
  const repositorio = repositorioFalso({
    buscarCabecalho: { dados: [LINHA] },
    buscarVinculo: { dados: [{ papel: 'sindico' }] },
    buscarRelatoCompleto: { dados: [RELATO] },
    ...retornos,
  });
  const resultado = await criarServicoOcorrencias(repositorio).consultarDetalhe('token', numero);
  return { resultado, chamadas: repositorio.chamadas };
};

describe('consultarDetalhe', () => {
  test('o síndico recebe o cabeçalho com o relato, e o papel é conferido no condomínio da ocorrência', async () => {
    const { resultado, chamadas } = await consultar({});
    assert.deepEqual(resultado, { resposta: { ...LINHA, ...RELATO } });
    assert.deepEqual(chamadas, [
      ['buscarCabecalho', 'token', 42],
      ['buscarVinculo', 'token', 7],
      ['buscarRelatoCompleto', 'token', 42],
    ]);
  });

  for (const [nome, vinculos] of [
    ['morador', [{ papel: 'morador' }]], ['prestador', [{ papel: 'prestador' }]], ['sem vínculo', []],
  ]) {
    test(`${nome} que enxerga a linha recebe sem_acesso, sem ler o relato`, async () => {
      const { resultado, chamadas } = await consultar({ buscarVinculo: { dados: vinculos } });
      assert.deepEqual(resultado, { falha: 'sem_acesso' });
      assert.deepEqual(chamadas.map(([metodo]) => metodo), ['buscarCabecalho', 'buscarVinculo']);
    });
  }

  test('quem não enxerga a ocorrência recebe nao_encontrada, sem conferir o vínculo', async () => {
    const { resultado, chamadas } = await consultar({ buscarCabecalho: { dados: [] } });
    assert.deepEqual(resultado, { falha: 'nao_encontrada' });
    assert.equal(chamadas.length, 1);
  });

  test('número fora do formato recebe nao_encontrada sem consultar nada', async () => {
    const { resultado, chamadas } = await consultar({}, 'AC-42');
    assert.deepEqual(resultado, { falha: 'nao_encontrada' });
    assert.equal(chamadas.length, 0);
  });

  test('relato vazio na última leitura é nao_encontrada', async () => {
    const { resultado } = await consultar({ buscarRelatoCompleto: { dados: [] } });
    assert.deepEqual(resultado, { falha: 'nao_encontrada' });
  });

  for (const leitura of ['buscarCabecalho', 'buscarVinculo', 'buscarRelatoCompleto']) {
    test(`a falha de ${leitura} é devolvida como veio`, async () => {
      const { resultado } = await consultar({ [leitura]: { falha: 'sessao_invalida' } });
      assert.deepEqual(resultado, { falha: 'sessao_invalida' });
    });
  }
});
