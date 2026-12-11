// ORB-120: regras da consulta do relato completo, com repositório falso.
// ORB-133: com o histórico e a conclusão. ORB-135: com em_incidente e prioridade.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { setImmediate } from 'node:timers/promises';
import { criarServicoOcorrencias } from '../src/ocorrencias/servico.mjs';

const LINHA = { numero: 'AC-0042', condominio_id: 7, status: 'registrada' };
const RELATO = { descricao: 'O ralo transbordou.', complementos: [] };
const AUTORA = { usuario_id: 'u-marina', nome_completo: 'Marina Moradora' };
const SINDICO = { usuario_id: 'u-sergio', nome_completo: 'Sérgio Síndico' };
const DECISAO = {
  nivel: 'alta', nome: 'Alta', justificativa: 'Água avançando.', autor: SINDICO, criado_em: '2026-12-08T12:00:00+00:00',
};
const PRIORIDADE = {
  sugestao: { estado: 'sugerida', nivel: 'media', nome: 'Média', motivo: 'Vazamento no ralo.' },
  vigente: { nivel: 'alta', nome: 'Alta' },
  origem: 'sindico',
  decisao: DECISAO,
  versao: 47,
};
const CONCLUSAO = { nota: 'Ralo desentupido.', autor: AUTORA, criado_em: '2026-12-08T19:00:00+00:00' };
const CONCLUSAO_MORADOR = { nota: 'Ralo desentupido.', criado_em: '2026-12-08T19:00:00+00:00' };
const ANDAMENTO = { id: 42, ultima_atualizacao: '2026-12-08T19:00:00+00:00', conclusao: CONCLUSAO_MORADOR };
const HISTORICO = [{ tipo: 'registro', autor: AUTORA, criado_em: '2026-12-08T10:00:00+00:00' }, { tipo: 'conclusao', ...CONCLUSAO }];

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
    buscarHistorico: metodo('buscarHistorico'),
    buscarPrioridadeVigente: metodo('buscarPrioridadeVigente'),
    buscarAndamento: metodo('buscarAndamento'),
  };
}

const consultar = async (retornos, numero = 'AC-0042') => {
  const repositorio = repositorioFalso({
    buscarCabecalho: { dados: [LINHA] },
    buscarVinculo: { dados: [{ papel: 'sindico' }] },
    buscarRelatoCompleto: { dados: [RELATO] },
    buscarRegistro: { dados: [{ registrado_por: AUTORA }] },
    buscarHistorico: { dados: [{ historico: HISTORICO, conclusao: CONCLUSAO }] },
    buscarPrioridadeVigente: {
      dados: [{
        prioridade_vigente: 'alta', prioridade_origem: 'sindico', peso_vigente: 3, decisao: DECISAO, versao: 47,
        sugestao_prioridade: 'media', prioridade_motivo: 'Vazamento no ralo.', prioridade_desatualizada: false, em_incidente: false,
      }],
    },
    buscarAndamento: { dados: [ANDAMENTO] },
    ...retornos,
  });
  const resultado = await criarServicoOcorrencias(repositorio).consultarDetalhe('token', numero);
  return { resultado, chamadas: repositorio.chamadas };
};

describe('consultarDetalhe', () => {
  test('o síndico recebe o cabeçalho, o relato, quem registrou, o histórico, em_incidente e a prioridade', async () => {
    const { resultado, chamadas } = await consultar({});
    assert.deepEqual(resultado, {
      resposta: {
        papel: 'sindico', ...LINHA, ...RELATO, registrado_por: AUTORA, historico: HISTORICO, conclusao: CONCLUSAO,
        em_incidente: false, prioridade: PRIORIDADE,
      },
    });
    // O papel é conferido antes; relato, registro, histórico e prioridade vigente saem juntos.
    assert.deepEqual(chamadas.slice(0, 2), [['buscarCabecalho', 'token', 42], ['buscarVinculo', 'token', 7]]);
    assert.deepEqual(chamadas.slice(2).sort(), [
      ['buscarHistorico', 'token', 42],
      ['buscarPrioridadeVigente', 'token', 42],
      ['buscarRegistro', 'token', 42],
      ['buscarRelatoCompleto', 'token', 42],
    ]);
  });

  test('sem linha do histórico, historico e conclusao vêm null', async () => {
    const { resultado } = await consultar({ buscarHistorico: { dados: [] } });
    assert.deepEqual(resultado, {
      resposta: {
        papel: 'sindico', ...LINHA, ...RELATO, registrado_por: AUTORA, historico: null, conclusao: null,
        em_incidente: false, prioridade: PRIORIDADE,
      },
    });
  });

  test('sem prioridade vigente nem decisão, devolve indisponivel e em_incidente conforme o banco', async () => {
    const { resultado } = await consultar({
      buscarPrioridadeVigente: {
        dados: [{
          prioridade_vigente: null, prioridade_origem: null, peso_vigente: 0, decisao: null, versao: null,
          sugestao_prioridade: 'media', prioridade_motivo: 'Vazamento no ralo.', prioridade_desatualizada: false, em_incidente: true,
        }],
      },
    });
    assert.deepEqual(resultado.resposta.em_incidente, true);
    assert.deepEqual(resultado.resposta.prioridade, {
      sugestao: { estado: 'sugerida', nivel: 'media', nome: 'Média', motivo: 'Vazamento no ralo.' },
      vigente: null,
      origem: null,
      decisao: null,
      versao: null,
    });
  });

  for (const [nome, linhas] of [['sem quem registrou', [{ registrado_por: null }]], ['sem linha do banco', []]]) {
    test(`${nome}, registrado_por é null`, async () => {
      const { resultado } = await consultar({ buscarRegistro: { dados: linhas } });
      assert.deepEqual(resultado, {
        resposta: {
          papel: 'sindico', ...LINHA, ...RELATO, registrado_por: null, historico: HISTORICO, conclusao: CONCLUSAO,
          em_incidente: false, prioridade: PRIORIDADE,
        },
      });
    });
  }

  test('o morador recebe cabeçalho, papel, ultima_atualizacao e conclusao, sem ler relato, registro nem histórico', async () => {
    const { resultado, chamadas } = await consultar({ buscarVinculo: { dados: [{ papel: 'morador' }] } });
    assert.deepEqual(resultado, {
      resposta: {
        papel: 'morador', ...LINHA, ultima_atualizacao: ANDAMENTO.ultima_atualizacao, conclusao: CONCLUSAO_MORADOR,
      },
    });
    assert.deepEqual(chamadas, [
      ['buscarCabecalho', 'token', 42],
      ['buscarVinculo', 'token', 7],
      ['buscarAndamento', 'token', [42]],
    ]);
  });

  test('morador: função de andamento sem linha vira nao_encontrada', async () => {
    const { resultado } = await consultar({
      buscarVinculo: { dados: [{ papel: 'morador' }] },
      buscarAndamento: { dados: [] },
    });
    assert.deepEqual(resultado, { falha: 'nao_encontrada' });
  });

  for (const falha of ['sessao_invalida', 'falha_consulta']) {
    test(`morador: ${falha} em buscarAndamento é devolvida como veio`, async () => {
      const { resultado } = await consultar({
        buscarVinculo: { dados: [{ papel: 'morador' }] },
        buscarAndamento: { falha },
      });
      assert.deepEqual(resultado, { falha });
    });
  }

  for (const [nome, vinculos] of [['prestador', [{ papel: 'prestador' }]], ['sem vínculo', []]]) {
    test(`${nome} depois do cabeçalho recebe nao_encontrada, sem ler mais nada`, async () => {
      const { resultado, chamadas } = await consultar({ buscarVinculo: { dados: vinculos } });
      assert.deepEqual(resultado, { falha: 'nao_encontrada' });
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

  test('pede quem registrou, histórico e prioridade sem esperar o relato', async () => {
    const relato = Promise.withResolvers();
    const repositorio = repositorioFalso({
      buscarCabecalho: { dados: [LINHA] },
      buscarVinculo: { dados: [{ papel: 'sindico' }] },
      buscarRelatoCompleto: relato.promise,
      buscarRegistro: { dados: [] },
      buscarHistorico: { dados: [] },
      buscarPrioridadeVigente: { dados: [] },
    });
    const consulta = criarServicoOcorrencias(repositorio).consultarDetalhe('token', 'AC-0042');
    await setImmediate();
    const pedidas = repositorio.chamadas.map(([metodo]) => metodo);
    relato.resolve({ dados: [RELATO] });
    await consulta;
    assert.ok(pedidas.includes('buscarRegistro'));
    assert.ok(pedidas.includes('buscarHistorico'));
    assert.ok(pedidas.includes('buscarPrioridadeVigente'));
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

  for (const leitura of [
    'buscarCabecalho', 'buscarVinculo', 'buscarRelatoCompleto', 'buscarRegistro', 'buscarHistorico', 'buscarPrioridadeVigente',
  ]) {
    test(`a falha de ${leitura} é devolvida como veio`, async () => {
      const { resultado } = await consultar({ [leitura]: { falha: 'sessao_invalida' } });
      assert.deepEqual(resultado, { falha: 'sessao_invalida' });
    });
  }
});
