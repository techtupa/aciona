import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { criarServicoCondominios, validarBusca } from '../src/condominios/servico.mjs';

const PAGINACAO = { pagina: 2, porPagina: 5 };

test('o serviço pede os vínculos ao repositório recebido e monta a lista com o papel', async () => {
  const chamadas = [];
  const servico = criarServicoCondominios({
    async listarVinculos(...argumentos) {
      chamadas.push(argumentos);
      return {
        total: 7,
        dados: [
          { papel: 'morador', condominios: { id: 1, nome: 'Vista', sigla: 'VIS' } },
          { papel: 'sindico', condominios: null },
        ],
      };
    },
  });

  assert.deepEqual(await servico.listarMeusCondominios('token', PAGINACAO), {
    total: 7,
    condominios: [{ id: 1, nome: 'Vista', sigla: 'VIS', papel: 'morador' }],
  });
  assert.deepEqual(chamadas, [['token', PAGINACAO]]);
});

test('a falha do repositório segue para quem chamou', async () => {
  const servico = criarServicoCondominios({ listarVinculos: async () => ({ falha: 'sessao_invalida' }) });
  assert.deepEqual(await servico.listarMeusCondominios('token', PAGINACAO), { falha: 'sessao_invalida' });
});

describe('pessoas elegíveis', () => {
  const ELEGIVEIS = [
    { usuario_id: 'u1', nome_completo: 'Ana', papel: 'prestador', areas: [{ id: 1, nome: 'Elétrica' }], telefone: 'fora' },
    { usuario_id: 'u2', nome_completo: 'Bia', papel: 'morador', areas: [{ id: 2, nome: 'Hidráulica' }] },
  ];

  test('o serviço pede ao repositório recebido e devolve só os campos do contrato', async () => {
    const chamadas = [];
    const servico = criarServicoCondominios({
      async listarPessoasElegiveis(...argumentos) {
        chamadas.push(argumentos);
        return { total: 2, dados: ELEGIVEIS };
      },
    });

    assert.deepEqual(await servico.listarPessoasElegiveis('token', 3, 'an', PAGINACAO), {
      total: 2,
      pessoas: [
        { usuario_id: 'u1', nome_completo: 'Ana', papel: 'prestador', areas: [{ id: 1, nome: 'Elétrica' }] },
        { usuario_id: 'u2', nome_completo: 'Bia', papel: 'morador', areas: [{ id: 2, nome: 'Hidráulica' }] },
      ],
    });
    assert.deepEqual(chamadas, [['token', 3, 'an', PAGINACAO]]);
  });

  for (const [nome, retorno, esperado] of [
    ['falha do repositório', { falha: 'sessao_invalida' }, { falha: 'sessao_invalida' }],
    ['recusa 42501 do banco', { erro: { status: 403, corpo: { code: '42501' } } }, { falha: 'sem_acesso' }],
    ['outro erro do banco', { erro: { status: 500, corpo: { code: 'XX000' } } }, { falha: 'falha_consulta' }],
  ]) {
    test(`${nome} vira a falha certa`, async () => {
      const servico = criarServicoCondominios({ listarPessoasElegiveis: async () => retorno });
      assert.deepEqual(await servico.listarPessoasElegiveis('token', 3, null, PAGINACAO), esperado);
    });
  }
});

describe('validarBusca', () => {
  test('sem busca, vale null', () => {
    assert.deepEqual(validarBusca(null), { busca: null });
  });

  test('tira os espaços das pontas', () => {
    assert.deepEqual(validarBusca('  Ana  '), { busca: 'Ana' });
  });

  test('aceita de 1 a 80 caracteres', () => {
    assert.deepEqual(validarBusca('a'), { busca: 'a' });
    assert.deepEqual(validarBusca('a'.repeat(80)), { busca: 'a'.repeat(80) });
  });

  for (const texto of ['', '   ', 'a'.repeat(81)]) {
    test(`recusa busca de ${texto.trim().length} caracteres úteis`, () => {
      assert.deepEqual(validarBusca(texto), { campos: { busca: 'Use de 1 a 80 caracteres.' } });
    });
  }
});
