// ORB-120: regras da consulta do relato completo, com repositório falso.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { setImmediate } from 'node:timers/promises';
import { criarServicoOcorrencias } from '../src/ocorrencias/servico.mjs';

const LINHA = { numero: 'AC-0042', condominio_id: 7, status: 'registrada' };
const RELATO = { descricao: 'O ralo transbordou.', complementos: [] };
const AUTORA = { usuario_id: 'u-marina', nome_completo: 'Marina Moradora' };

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
    buscarRegistro: metodo('buscarRegistro'),
  };
}

const consultar = async (retornos, numero = 'AC-0042') => {
  const repositorio = repositorioFalso({
    buscarCabecalho: { dados: [LINHA] },
    buscarVinculo: { dados: [{ papel: 'sindico' }] },
    buscarRelatoCompleto: { dados: [RELATO] },
    buscarRegistro: { dados: [{ registrado_por: AUTORA }] },
    ...retornos,
  });
  const resultado = await criarServicoOcorrencias(repositorio).consultarDetalhe('token', numero);
  return { resultado, chamadas: repositorio.chamadas };
};

describe('consultarDetalhe', () => {
  test('o síndico recebe o cabeçalho, o relato e quem registrou, com o papel conferido no condomínio da ocorrência', async () => {
    const { resultado, chamadas } = await consultar({});
    assert.deepEqual(resultado, { resposta: { ...LINHA, ...RELATO, registrado_por: AUTORA } });
    // O papel é conferido antes; o relato e o registro saem juntos, sem ordem entre si.
    assert.deepEqual(chamadas.slice(0, 2), [['buscarCabecalho', 'token', 42], ['buscarVinculo', 'token', 7]]);
    assert.deepEqual(chamadas.slice(2).sort(), [['buscarRegistro', 'token', 42], ['buscarRelatoCompleto', 'token', 42]]);
  });

  for (const [nome, linhas] of [['sem quem registrou', [{ registrado_por: null }]], ['sem linha do banco', []]]) {
    test(`${nome}, registrado_por é null`, async () => {
      const { resultado } = await consultar({ buscarRegistro: { dados: linhas } });
      assert.deepEqual(resultado, { resposta: { ...LINHA, ...RELATO, registrado_por: null } });
    });
  }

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

  test('pede quem registrou sem esperar o relato', async () => {
    const relato = Promise.withResolvers();
    const repositorio = repositorioFalso({
      buscarCabecalho: { dados: [LINHA] },
      buscarVinculo: { dados: [{ papel: 'sindico' }] },
      buscarRelatoCompleto: relato.promise,
      buscarRegistro: { dados: [] },
    });
    const consulta = criarServicoOcorrencias(repositorio).consultarDetalhe('token', 'AC-0042');
    await setImmediate();
    const pedidas = repositorio.chamadas.map(([metodo]) => metodo);
    relato.resolve({ dados: [RELATO] });
    await consulta;
    assert.ok(pedidas.includes('buscarRegistro'));
  });

  for (const [nome, relato, esperado] of [
    ['a falha do relato', { falha: 'sessao_invalida' }, 'sessao_invalida'],
    ['o relato vazio', { dados: [] }, 'nao_encontrada'],
  ]) {
    test(`${nome} vale mais que a falha do registro, mesmo chegando depois`, async () => {
      const { resultado } = await consultar({
        buscarRelatoCompleto: setImmediate(relato),
        buscarRegistro: { falha: 'falha_consulta' },
      });
      assert.deepEqual(resultado, { falha: esperado });
    });
  }

  for (const leitura of ['buscarCabecalho', 'buscarVinculo', 'buscarRelatoCompleto', 'buscarRegistro']) {
    test(`a falha de ${leitura} é devolvida como veio`, async () => {
      const { resultado } = await consultar({ [leitura]: { falha: 'sessao_invalida' } });
      assert.deepEqual(resultado, { falha: 'sessao_invalida' });
    });
  }
});
