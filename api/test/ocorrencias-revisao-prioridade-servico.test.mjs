// ORB-135: regras do serviço na revisão de prioridade, com repositório falso.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { criarServicoOcorrencias } from '../src/ocorrencias/servico.mjs';

const SINDICO = { usuario_id: '00000000-0000-0000-0000-0000000000a2', nome_completo: 'Sérgio Síndico' };
const DECISAO = {
  nivel: 'alta',
  nome: 'Alta',
  justificativa: 'Água avançando pelo corredor.',
  autor: SINDICO,
  criado_em: '2026-12-10T10:00:00+00:00',
};
const HISTORICO = [
  { tipo: 'registro', autor: null, criado_em: '2026-12-10T09:00:00+00:00' },
  {
    tipo: 'prioridade',
    prioridade_anterior: { nivel: 'media', nome: 'Média' },
    prioridade_nova: { nivel: 'alta', nome: 'Alta' },
    justificativa: 'Água avançando pelo corredor.',
    autor: SINDICO,
    criado_em: '2026-12-10T10:00:00+00:00',
  },
];
const GRAVADA = {
  numero: 'AC-0042',
  alterado: true,
  sugestao_prioridade: 'media',
  prioridade_motivo: 'Vazamento no corredor.',
  prioridade_desatualizada: false,
  prioridade_vigente: 'alta',
  prioridade_origem: 'sindico',
  decisao: DECISAO,
  versao: 47,
  historico: HISTORICO,
};

function repositorioFalso(revisarPrioridade = { dados: [GRAVADA] }) {
  const chamadas = [];
  return {
    chamadas,
    revisarPrioridade: async (...argumentos) => {
      chamadas.push(['revisarPrioridade', ...argumentos]);
      return revisarPrioridade;
    },
  };
}

const revisar = async (dados, { numero = 'AC-0042', retorno } = {}) => {
  const repositorio = repositorioFalso(retorno);
  const resultado = await criarServicoOcorrencias(repositorio).revisarPrioridade('tk', numero, dados);
  return { resultado, chamadas: repositorio.chamadas };
};

const NIVEL_INVALIDO = 'Escolha uma prioridade válida.';
const JUSTIFICATIVA_VAZIA = 'Informe a justificativa.';
const JUSTIFICATIVA_LONGA = 'Use no máximo 1000 caracteres.';
const VERSAO_INVALIDA = 'Informe a versão atual da prioridade, ou null se ainda não houve decisão.';

describe('serviço: revisão de prioridade', () => {
  test('grava pelo banco sem leitura prévia e devolve alterado, prioridade completa e histórico', async () => {
    const { resultado, chamadas } = await revisar({
      nivel: 'alta',
      justificativa: 'Água avançando pelo corredor.',
      versao: null,
    });
    assert.deepEqual(chamadas, [[
      'revisarPrioridade',
      'tk',
      { numero: 'AC-0042', nivel: 'alta', justificativa: 'Água avançando pelo corredor.', versao: null },
    ]]);
    assert.deepEqual(resultado, {
      resposta: {
        numero: 'AC-0042',
        alterado: true,
        prioridade: {
          sugestao: { estado: 'sugerida', nivel: 'media', nome: 'Média', motivo: 'Vazamento no corredor.' },
          vigente: { nivel: 'alta', nome: 'Alta' },
          origem: 'sindico',
          decisao: DECISAO,
          versao: 47,
        },
        historico: HISTORICO,
      },
    });
  });

  test('aceita versao inteira positiva, apara justificativa e ignora campos extras como autor', async () => {
    const { chamadas } = await revisar({
      nivel: 'urgente',
      justificativa: '\n  Risco elétrico. \t ',
      versao: 47,
      autor_id: 'outro',
    });
    assert.deepEqual(chamadas, [[
      'revisarPrioridade',
      'tk',
      { numero: 'AC-0042', nivel: 'urgente', justificativa: 'Risco elétrico.', versao: 47 },
    ]]);
  });

  test('aceita 1000 caracteres na justificativa contando emoji como 1 caractere', async () => {
    for (const justificativa of ['a'.repeat(1000), '🚨'.repeat(1000), `  ${'a'.repeat(1000)}  `]) {
      const { resultado } = await revisar({ nivel: 'alta', justificativa, versao: null });
      assert.ok(resultado.resposta);
    }
  });

  test('devolve alterado false quando o banco não altera (mesmo nível ou reenvio)', async () => {
    const { resultado } = await revisar(
      { nivel: 'alta', justificativa: 'Mesmo nível.', versao: 47 },
      { retorno: { dados: [{ ...GRAVADA, alterado: false }] } },
    );
    assert.equal(resultado.resposta.alterado, false);
    assert.equal(resultado.resposta.prioridade.versao, 47);
  });

  for (const [nome, dados, campos] of [
    ['corpo nulo', null, { nivel: NIVEL_INVALIDO, justificativa: JUSTIFICATIVA_VAZIA, versao: VERSAO_INVALIDA }],
    ['corpo em lista', ['alta'], { nivel: NIVEL_INVALIDO, justificativa: JUSTIFICATIVA_VAZIA, versao: VERSAO_INVALIDA }],
    ['objeto vazio', {}, { nivel: NIVEL_INVALIDO, justificativa: JUSTIFICATIVA_VAZIA, versao: VERSAO_INVALIDA }],
    ['nível fora dos quatro', { nivel: 'critica', justificativa: 'Ok.', versao: null }, { nivel: NIVEL_INVALIDO }],
    ['nível revisao_humana', { nivel: 'revisao_humana', justificativa: 'Ok.', versao: null }, { nivel: NIVEL_INVALIDO }],
    ['nível não texto', { nivel: 1, justificativa: 'Ok.', versao: null }, { nivel: NIVEL_INVALIDO }],
    ['justificativa vazia', { nivel: 'alta', justificativa: '', versao: null }, { justificativa: JUSTIFICATIVA_VAZIA }],
    ['justificativa só espaços', { nivel: 'alta', justificativa: ' \n\t ', versao: null }, { justificativa: JUSTIFICATIVA_VAZIA }],
    ['justificativa com 1001 caracteres', { nivel: 'alta', justificativa: 'a'.repeat(1001), versao: null }, { justificativa: JUSTIFICATIVA_LONGA }],
    ['versao ausente', { nivel: 'alta', justificativa: 'Ok.' }, { versao: VERSAO_INVALIDA }],
    ['versao zero', { nivel: 'alta', justificativa: 'Ok.', versao: 0 }, { versao: VERSAO_INVALIDA }],
    ['versao negativa', { nivel: 'alta', justificativa: 'Ok.', versao: -1 }, { versao: VERSAO_INVALIDA }],
    ['versao decimal', { nivel: 'alta', justificativa: 'Ok.', versao: 1.5 }, { versao: VERSAO_INVALIDA }],
    ['versao texto', { nivel: 'alta', justificativa: 'Ok.', versao: '47' }, { versao: VERSAO_INVALIDA }],
    ['versao acima do inteiro do banco', { nivel: 'alta', justificativa: 'Ok.', versao: 2147483648 }, { versao: VERSAO_INVALIDA }],
  ]) {
    test(`${nome}: dados_invalidos sem chamar o banco`, async () => {
      const { resultado, chamadas } = await revisar(dados);
      assert.deepEqual(resultado, { falha: 'dados_invalidos', campos });
      assert.equal(chamadas.length, 0);
    });
  }

  test('ordem das chaves em campos quando todos são inválidos', async () => {
    const { resultado } = await revisar({ versao: 'x', justificativa: '', nivel: 'x' });
    assert.deepEqual(
      Object.entries(resultado.campos),
      [
        ['nivel', NIVEL_INVALIDO],
        ['justificativa', JUSTIFICATIVA_VAZIA],
        ['versao', VERSAO_INVALIDA],
      ],
    );
  });

  test('número fora do formato responde nao_encontrada sem chamar o banco', async () => {
    const { resultado, chamadas } = await revisar({ nivel: 'alta', justificativa: 'Ok.', versao: null }, { numero: 'AC-42' });
    assert.deepEqual(resultado, { falha: 'nao_encontrada' });
    assert.equal(chamadas.length, 0);
  });

  for (const [code, message, esperado] of [
    ['P0002', 'Ocorrência AC-0042 não encontrada.', { falha: 'nao_encontrada' }],
    ['42501', 'Só o síndico do condomínio revisa a prioridade.', { falha: 'sem_acesso' }],
    ['23505', 'A prioridade foi alterada. Atualize e revise de novo.', { falha: 'prioridade_alterada' }],
    ['55000', 'A prioridade desta ocorrência não pode ser revisada.', { falha: 'prioridade_nao_revisavel' }],
    ['22023', NIVEL_INVALIDO, { falha: 'dados_invalidos', campos: { nivel: NIVEL_INVALIDO } }],
    ['22023', JUSTIFICATIVA_VAZIA, { falha: 'dados_invalidos', campos: { justificativa: JUSTIFICATIVA_VAZIA } }],
    ['22023', JUSTIFICATIVA_LONGA, { falha: 'dados_invalidos', campos: { justificativa: JUSTIFICATIVA_LONGA } }],
    ['22023', VERSAO_INVALIDA, { falha: 'dados_invalidos', campos: { versao: VERSAO_INVALIDA } }],
    ['XX000', 'erro interno', { falha: 'falha_gravacao' }],
  ]) {
    test(`traduz recusa ${code} (${message})`, async (t) => {
      if (code === 'XX000') t.mock.method(console, 'error', () => {});
      const { resultado, chamadas } = await revisar(
        { nivel: 'alta', justificativa: 'Ok.', versao: null },
        { retorno: { erro: { status: 400, corpo: { code, message } } } },
      );
      assert.deepEqual(resultado, esperado);
      assert.equal(chamadas.length, 1);
    });
  }

  for (const falha of ['sessao_invalida', 'falha_gravacao']) {
    test(`falha ${falha} do repositório volta como veio`, async () => {
      const { resultado } = await revisar({ nivel: 'alta', justificativa: 'Ok.', versao: null }, { retorno: { falha } });
      assert.deepEqual(resultado, { falha });
    });
  }

  test('retorno vazio sem erro vira falha_gravacao', async () => {
    const { resultado } = await revisar({ nivel: 'alta', justificativa: 'Ok.', versao: null }, { retorno: { dados: [] } });
    assert.deepEqual(resultado, { falha: 'falha_gravacao' });
  });
});
