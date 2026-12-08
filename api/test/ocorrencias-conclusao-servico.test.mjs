// ORB-133: regras do serviço na conclusão, com o repositório falso. A API não lê a ocorrência antes de
// gravar: o responsável prestador não a enxerga pela RLS, e quem pode concluir é decidido pelo banco.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { criarServicoOcorrencias } from '../src/ocorrencias/servico.mjs';

const CONCLUSAO = {
  nota: 'Lâmpada trocada.',
  autor: { usuario_id: '00000000-0000-0000-0000-0000000000a2', nome_completo: 'Sérgio Síndico' },
  criado_em: '2026-12-08T19:00:00+00:00',
};
const HISTORICO = [
  { tipo: 'registro', autor: null, criado_em: '2026-12-08T10:00:00+00:00' },
  { tipo: 'conclusao', ...CONCLUSAO },
];
const GRAVADA = { numero: 'AC-0042', status: 'resolvida', conclusao: CONCLUSAO, historico: HISTORICO, alterado: true };

function repositorioFalso(concluir = { dados: [GRAVADA] }) {
  const chamadas = [];
  return {
    chamadas,
    concluir: async (...argumentos) => {
      chamadas.push(['concluir', ...argumentos]);
      return concluir;
    },
  };
}

const concluir = async (dados, { numero = 'AC-0042', retorno } = {}) => {
  const repositorio = repositorioFalso(retorno);
  const resultado = await criarServicoOcorrencias(repositorio).concluir('tk', numero, dados);
  return { resultado, chamadas: repositorio.chamadas };
};

const NOTA_VAZIA = { falha: 'dados_invalidos', campos: { nota: 'Descreva o que foi feito.' } };
const NOTA_LONGA = { falha: 'dados_invalidos', campos: { nota: 'Use no máximo 1000 caracteres.' } };

describe('serviço: conclusão', () => {
  test('grava direto pelo banco, sem ler a ocorrência antes, e devolve o que o banco gravou', async () => {
    const { resultado, chamadas } = await concluir({ nota: 'Lâmpada trocada.' });
    assert.deepEqual(chamadas, [['concluir', 'tk', 'AC-0042', 'Lâmpada trocada.']]);
    assert.deepEqual(resultado, { resposta: GRAVADA });
  });

  test('a nota vai sem os espaços e as quebras de linha das pontas', async () => {
    const { chamadas } = await concluir({ nota: '\n  Lâmpada trocada.\t ' });
    assert.equal(chamadas[0][3], 'Lâmpada trocada.');
  });

  test('o autor enviado no corpo é ignorado: o banco usa o token', async () => {
    const { chamadas } = await concluir({ nota: 'Ok.', autor_id: 'outra-pessoa', autor: 'outra' });
    assert.deepEqual(chamadas, [['concluir', 'tk', 'AC-0042', 'Ok.']]);
  });

  test('mil caracteres passam, contados como o banco conta (um emoji é um caractere)', async () => {
    for (const nota of ['a'.repeat(1000), '💡'.repeat(1000), ` ${'a'.repeat(1000)} `]) {
      const { resultado } = await concluir({ nota });
      assert.ok(resultado.resposta, `${nota.length} unidades de texto`);
    }
  });

  for (const [nome, dados, esperado] of [
    ['sem corpo', null, NOTA_VAZIA],
    ['corpo em lista', ['Ok.'], NOTA_VAZIA],
    ['sem nota', {}, NOTA_VAZIA],
    ['nota que não é texto', { nota: 42 }, NOTA_VAZIA],
    ['nota vazia', { nota: '' }, NOTA_VAZIA],
    ['nota só com espaços', { nota: ' \n\t ' }, NOTA_VAZIA],
    ['nota com 1001 caracteres', { nota: 'a'.repeat(1001) }, NOTA_LONGA],
  ]) {
    test(`${nome}: dados_invalidos sem chamar o banco`, async () => {
      const { resultado, chamadas } = await concluir(dados);
      assert.deepEqual(resultado, esperado);
      assert.equal(chamadas.length, 0);
    });
  }

  test('número fora do formato: nao_encontrada sem chamar o banco', async () => {
    const { resultado, chamadas } = await concluir({ nota: 'Ok.' }, { numero: 'AC-42' });
    assert.deepEqual(resultado, { falha: 'nao_encontrada' });
    assert.equal(chamadas.length, 0);
  });

  for (const [code, mensagem, esperado] of [
    ['P0002', 'Ocorrência AC-0042 não encontrada.', { falha: 'nao_encontrada' }],
    ['42501', 'Só o síndico ou o responsável concluem a ocorrência.', { falha: 'sem_acesso' }],
    ['23505', 'Esta ocorrência já foi concluída. Atualize e tente de novo.', { falha: 'ocorrencia_concluida' }],
    ['22023', 'Descreva o que foi feito.', NOTA_VAZIA],
    ['22023', 'Use no máximo 1000 caracteres.', NOTA_LONGA],
    ['XX000', 'erro interno', { falha: 'falha_gravacao' }],
  ]) {
    test(`a recusa ${code} (${mensagem}) vira ${esperado.falha}, sem reler o estado`, async () => {
      const { resultado, chamadas } = await concluir({ nota: 'Ok.' }, {
        retorno: { erro: { status: 400, corpo: { code, message: mensagem } } },
      });
      assert.deepEqual(resultado, esperado);
      assert.equal(chamadas.length, 1);
    });
  }

  for (const falha of ['sessao_invalida', 'falha_gravacao']) {
    test(`a falha ${falha} do repositório é devolvida como veio`, async () => {
      const { resultado } = await concluir({ nota: 'Ok.' }, { retorno: { falha } });
      assert.deepEqual(resultado, { falha });
    });
  }

  test('sucesso sem a linha esperada vira falha_gravacao', async () => {
    const { resultado } = await concluir({ nota: 'Ok.' }, { retorno: { dados: [] } });
    assert.deepEqual(resultado, { falha: 'falha_gravacao' });
  });
});
