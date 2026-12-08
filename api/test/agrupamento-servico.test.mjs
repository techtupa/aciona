// ORB-91: regras do serviço do agrupamento de relatos, com o repositório falso. Quem pode ver e decidir é o
// banco (42501); a API só confere o formato do que chega e traduz as recusas.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { criarServicoAgrupamento, validarBase, validarSugestao } from '../src/agrupamento/servico.mjs';

const BASE = 'a'.repeat(32);
const RELATO = { numero: 'AC-0040', local: 'Garagem', resumo: 'Água no piso', status: 'registrada', criado_em: '2026-12-08T10:00:00+00:00' };
const SUGESTAO = {
  id: 7, titulo: 'Alagamento na garagem', motivo: 'Três relatos de água.', base: BASE,
  criado_em: '2026-12-08T11:00:00+00:00', relatos: [RELATO],
};
const INCIDENTE = { id: 3, titulo: 'Alagamento na garagem', motivo: 'Três relatos de água.', criado_em: '2026-12-08T12:00:00+00:00', relatos: [RELATO] };
const CONFIRMADO_POR = { usuario_id: '00000000-0000-0000-0000-0000000000a2', nome_completo: 'Sérgio Síndico' };

function repositorioFalso(respostas) {
  const chamadas = [];
  const metodo = (nome) => async (...argumentos) => {
    chamadas.push([nome, ...argumentos]);
    return respostas[nome];
  };
  return {
    chamadas,
    listarSugestoes: metodo('listarSugestoes'),
    listarIncidentes: metodo('listarIncidentes'),
    confirmar: metodo('confirmar'),
    rejeitar: metodo('rejeitar'),
  };
}

const recusa = (code, message = 'recusa') => ({ erro: { status: 400, corpo: { code, message } } });
const NAO_ENCONTRADA = { falha: 'nao_encontrada', mensagem: 'Sugestão não encontrada.' };

describe('serviço do agrupamento: formato do que chega', () => {
  test('a sugestão do caminho é um id positivo', () => {
    assert.deepEqual(validarSugestao('7'), { sugestaoId: 7 });
    for (const texto of ['0', '01', 'abc', '1.5', '1000000000', undefined]) {
      assert.deepEqual(validarSugestao(texto), { falha: NAO_ENCONTRADA }, String(texto));
    }
  });

  test('a base é o md5 que a sugestão trouxe', () => {
    assert.deepEqual(validarBase({ base: BASE }), { base: BASE });
    for (const corpo of [null, [], {}, { base: '' }, { base: 7 }, { base: 'A'.repeat(32) }, { base: 'a'.repeat(31) }]) {
      assert.deepEqual(validarBase(corpo), { campos: { base: 'Informe a base da sugestão.' } }, JSON.stringify(corpo));
    }
  });
});

describe('serviço do agrupamento: leituras', () => {
  test('as sugestões pendentes, só com os campos do contrato', async () => {
    const repositorio = repositorioFalso({
      listarSugestoes: { dados: [{ ...SUGESTAO, extra: 1, relatos: [{ ...RELATO, descricao: 'tudo' }] }] },
    });
    const resultado = await criarServicoAgrupamento(repositorio).listarSugestoes('tk', 1);
    assert.deepEqual(resultado, { sugestoes: [SUGESTAO] });
    assert.deepEqual(repositorio.chamadas, [['listarSugestoes', 'tk', 1]]);
  });

  test('analisar, no PR 1, não chama a IA: devolve analisada false com as pendentes', async () => {
    const repositorio = repositorioFalso({ listarSugestoes: { dados: [SUGESTAO] } });
    const resultado = await criarServicoAgrupamento(repositorio).analisar('tk', 1);
    assert.deepEqual(resultado, { analisada: false, sugestoes: [SUGESTAO] });
    assert.deepEqual(repositorio.chamadas, [['listarSugestoes', 'tk', 1]]);
  });

  test('os incidentes, com quem confirmou, só com os campos do contrato', async () => {
    const repositorio = repositorioFalso({
      listarIncidentes: {
        dados: [
          { ...INCIDENTE, confirmado_por: { ...CONFIRMADO_POR, telefone: '11 90000-0000' } },
          { ...INCIDENTE, id: 2, confirmado_por: null },
        ],
      },
    });
    const resultado = await criarServicoAgrupamento(repositorio).listarIncidentes('tk', 1);
    assert.deepEqual(resultado, {
      incidentes: [
        { id: 3, titulo: INCIDENTE.titulo, motivo: INCIDENTE.motivo, criado_em: INCIDENTE.criado_em, confirmado_por: CONFIRMADO_POR, relatos: [RELATO] },
        { id: 2, titulo: INCIDENTE.titulo, motivo: INCIDENTE.motivo, criado_em: INCIDENTE.criado_em, confirmado_por: null, relatos: [RELATO] },
      ],
    });
  });

  for (const metodo of ['listarSugestoes', 'analisar', 'listarIncidentes']) {
    const repo = metodo === 'listarIncidentes' ? 'listarIncidentes' : 'listarSugestoes';
    test(`${metodo}: 42501 vira sem_acesso, e o resto vira falha_consulta`, async () => {
      for (const [retorno, esperado] of [
        [recusa('42501'), { falha: 'sem_acesso' }],
        [recusa('XX000'), { falha: 'falha_consulta' }],
        [{ falha: 'sessao_invalida' }, { falha: 'sessao_invalida' }],
        [{ falha: 'falha_consulta' }, { falha: 'falha_consulta' }],
      ]) {
        const resultado = await criarServicoAgrupamento(repositorioFalso({ [repo]: retorno }))[metodo]('tk', 1);
        assert.deepEqual(resultado, esperado);
      }
    });
  }
});

describe('serviço do agrupamento: confirmar e rejeitar', () => {
  test('confirmar devolve alterado e o incidente, só com os campos do contrato', async () => {
    const repositorio = repositorioFalso({
      confirmar: { dados: [{ alterado: true, incidente: { ...INCIDENTE, extra: 1 } }] },
    });
    const resultado = await criarServicoAgrupamento(repositorio).confirmar('tk', 1, 7, BASE);
    assert.deepEqual(resultado, { resposta: { alterado: true, incidente: INCIDENTE } });
    assert.deepEqual(repositorio.chamadas, [['confirmar', 'tk', 1, 7, BASE]]);
  });

  test('rejeitar devolve o id, o estado e alterado', async () => {
    const repositorio = repositorioFalso({ rejeitar: { dados: [{ id: 7, estado: 'rejeitada', alterado: false }] } });
    const resultado = await criarServicoAgrupamento(repositorio).rejeitar('tk', 1, 7, BASE);
    assert.deepEqual(resultado, { resposta: { id: 7, estado: 'rejeitada', alterado: false } });
    assert.deepEqual(repositorio.chamadas, [['rejeitar', 'tk', 1, 7, BASE]]);
  });

  for (const metodo of ['confirmar', 'rejeitar']) {
    for (const [nome, retorno, esperado] of [
      ['42501', recusa('42501'), { falha: 'sem_acesso' }],
      ['P0002', recusa('P0002'), NAO_ENCONTRADA],
      ['23505', recusa('23505'), { falha: 'sugestao_alterada' }],
      ['22023', recusa('22023'), { falha: 'dados_invalidos', campos: { base: 'Informe a base da sugestão.' } }],
      ['erro desconhecido', recusa('XX000'), { falha: 'falha_gravacao' }],
      ['falha de rede', { falha: 'falha_gravacao' }, { falha: 'falha_gravacao' }],
      ['sessão expirada', { falha: 'sessao_invalida' }, { falha: 'sessao_invalida' }],
      ['sucesso sem a linha', { dados: [] }, { falha: 'falha_gravacao' }],
    ]) {
      test(`${metodo}: ${nome} vira ${esperado.falha}`, async () => {
        const resultado = await criarServicoAgrupamento(repositorioFalso({ [metodo]: retorno }))[metodo]('tk', 1, 7, BASE);
        assert.deepEqual(resultado, esperado);
      });
    }
  }
});
