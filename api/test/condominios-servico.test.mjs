import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
  criarServicoCondominios, validarArea, validarBusca, validarCorpoDoResponsavel, validarDesignacao,
} from '../src/condominios/servico.mjs';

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
  assert.deepEqual(chamadas, [['token', PAGINACAO, undefined]]);
});

test('a falha do repositório segue para quem chamou', async () => {
  const servico = criarServicoCondominios({ listarVinculos: async () => ({ falha: 'sessao_invalida' }) });
  assert.deepEqual(await servico.listarMeusCondominios('token', PAGINACAO), { falha: 'sessao_invalida' });
});

describe('pessoas elegíveis', () => {
  const ELEGIVEIS = [
    { usuario_id: 'u1', nome_completo: 'Ana', papel: 'prestador', areas: [{ id: 1, nome: 'Elétrica' }], telefone: '11 90000-0001', email: 'fora@exemplo.test' },
    { usuario_id: 'u2', nome_completo: 'Bia', papel: 'morador', areas: [{ id: 2, nome: 'Hidráulica' }], telefone: null },
  ];

  test('o serviço pede ao repositório recebido e devolve só os campos do contrato (telefone string ou null, nunca e-mail)', async () => {
    const chamadas = [];
    const servico = criarServicoCondominios({
      async listarPessoasElegiveis(...argumentos) {
        chamadas.push(argumentos);
        return { total: 2, dados: ELEGIVEIS };
      },
    });

    assert.deepEqual(await servico.listarPessoasElegiveis('token', 3, { busca: 'an' }, PAGINACAO), {
      total: 2,
      pessoas: [
        { usuario_id: 'u1', nome_completo: 'Ana', papel: 'prestador', areas: [{ id: 1, nome: 'Elétrica' }], telefone: '11 90000-0001' },
        { usuario_id: 'u2', nome_completo: 'Bia', papel: 'morador', areas: [{ id: 2, nome: 'Hidráulica' }], telefone: null },
      ],
    });
    assert.deepEqual(chamadas, [['token', 3, { busca: 'an' }, PAGINACAO]]);
  });

  for (const [nome, retorno, esperado] of [
    ['falha do repositório', { falha: 'sessao_invalida' }, { falha: 'sessao_invalida' }],
    ['recusa 42501 do banco', { erro: { status: 403, corpo: { code: '42501' } } }, { falha: 'sem_acesso' }],
    ['outro erro do banco', { erro: { status: 500, corpo: { code: 'XX000' } } }, { falha: 'falha_consulta' }],
  ]) {
    test(`${nome} vira a falha certa`, async () => {
      const servico = criarServicoCondominios({ listarPessoasElegiveis: async () => retorno });
      assert.deepEqual(await servico.listarPessoasElegiveis('token', 3, { busca: null }, PAGINACAO), esperado);
    });
  }
});

describe('responsáveis por área', () => {
  const LINHAS = [
    {
      area_id: 1, area_nome: 'Elétrica', area_slug: 'eletrica',
      designacao_id: 7, usuario_id: 'u1', nome_completo: 'Ana', papel: 'prestador',
      desde: '2026-12-02T20:00:00+00:00', designado_por: 'u9', designado_por_nome: 'Sérgio', telefone: 'fora',
    },
    {
      area_id: 2, area_nome: 'Hidráulica', area_slug: 'hidraulica',
      designacao_id: null, usuario_id: null, nome_completo: null, papel: null,
      desde: null, designado_por: null, designado_por_nome: null,
    },
  ];

  test('o serviço pede ao repositório recebido e monta área e responsável só com os campos do contrato', async () => {
    const chamadas = [];
    const servico = criarServicoCondominios({
      async listarResponsaveis(...argumentos) {
        chamadas.push(argumentos);
        return { dados: LINHAS };
      },
    });

    assert.deepEqual(await servico.listarResponsaveis('token', 3), {
      areas: [
        {
          area: { id: 1, nome: 'Elétrica', slug: 'eletrica' },
          responsavel: {
            designacao_id: 7, usuario_id: 'u1', nome_completo: 'Ana', papel: 'prestador',
            desde: '2026-12-02T20:00:00+00:00', designado_por: { id: 'u9', nome_completo: 'Sérgio' },
          },
        },
        { area: { id: 2, nome: 'Hidráulica', slug: 'hidraulica' }, responsavel: null },
      ],
    });
    assert.deepEqual(chamadas, [['token', 3]]);
  });

  test('quem designou sem conta vira designado_por nulo', async () => {
    const servico = criarServicoCondominios({
      listarResponsaveis: async () => ({ dados: [{ ...LINHAS[0], designado_por: null, designado_por_nome: null }] }),
    });
    const { areas } = await servico.listarResponsaveis('token', 3);
    assert.equal(areas[0].responsavel.designado_por, null);
  });

  for (const [nome, retorno, esperado] of [
    ['falha do repositório', { falha: 'sessao_invalida' }, { falha: 'sessao_invalida' }],
    ['recusa 42501 do banco', { erro: { status: 403, corpo: { code: '42501' } } }, { falha: 'sem_acesso' }],
    ['outro erro do banco', { erro: { status: 500, corpo: { code: 'XX000' } } }, { falha: 'falha_consulta' }],
  ]) {
    test(`${nome} vira a falha certa`, async () => {
      const servico = criarServicoCondominios({ listarResponsaveis: async () => retorno });
      assert.deepEqual(await servico.listarResponsaveis('token', 3), esperado);
    });
  }
});

describe('definir e desassociar responsável', () => {
  const PESSOA = '5b2f0c1e-3a4d-4c6b-8f7e-9a0b1c2d3e4f';
  const LINHA = {
    designacao_id: 7, usuario_id: PESSOA, nome_completo: 'Ana', papel: 'prestador',
    desde: '2026-12-02T20:00:00+00:00', designado_por: 'u9', designado_por_nome: 'Sérgio', alterado: true, telefone: 'fora',
  };

  test('definir pede ao repositório recebido e devolve só os campos do contrato (telefone string ou null, nunca e-mail)', async () => {
    const chamadas = [];
    const servico = criarServicoCondominios({
      async definirResponsavel(...argumentos) {
        chamadas.push(argumentos);
        return { dados: [LINHA] };
      },
    });

    assert.deepEqual(await servico.definirResponsavel('token', 3, 2, PESSOA, null), {
      responsavel: {
        designacao_id: 7, usuario_id: PESSOA, nome_completo: 'Ana', papel: 'prestador',
        desde: '2026-12-02T20:00:00+00:00', designado_por: { id: 'u9', nome_completo: 'Sérgio' },
      },
      alterado: true,
    });
    assert.deepEqual(chamadas, [['token', 3, 2, PESSOA, null]]);
  });

  test('desassociar pede ao repositório recebido e devolve só alterado', async () => {
    const chamadas = [];
    const servico = criarServicoCondominios({
      async desassociarResponsavel(...argumentos) {
        chamadas.push(argumentos);
        return { dados: [{ alterado: false, outro: 1 }] };
      },
    });
    assert.deepEqual(await servico.desassociarResponsavel('token', 3, 2, 7), { alterado: false });
    assert.deepEqual(chamadas, [['token', 3, 2, 7]]);
  });

  // Um mesmo quadro de erros do banco vale para as duas operações; a pessoa inelegível tem uma resposta só.
  for (const [nome, retorno, esperado] of [
    ['falha do repositório', { falha: 'falha_gravacao' }, { falha: 'falha_gravacao' }],
    ['sessão recusada', { falha: 'sessao_invalida' }, { falha: 'sessao_invalida' }],
    ['42501', { erro: { status: 403, corpo: { code: '42501' } } }, { falha: 'sem_acesso' }],
    ['P0002', { erro: { status: 404, corpo: { code: 'P0002' } } },
      { falha: 'nao_encontrada', mensagem: 'Área ou designação não encontrada.' }],
    ['22023', { erro: { status: 400, corpo: { code: '22023' } } },
      { falha: 'dados_invalidos', campos: { usuario_id: 'Escolha uma pessoa elegível para esta área.' } }],
    ['23514', { erro: { status: 400, corpo: { code: '23514' } } },
      { falha: 'dados_invalidos', campos: { area_id: 'Esta área está inativa e não aceita responsável.' } }],
    ['23505', { erro: { status: 409, corpo: { code: '23505' } } }, { falha: 'responsavel_alterado' }],
    ['outro erro do banco', { erro: { status: 500, corpo: { code: 'XX000' } } }, { falha: 'falha_gravacao' }],
    ['sucesso sem linha', { dados: [] }, { falha: 'falha_gravacao' }],
  ]) {
    test(`${nome} vira a falha certa, no definir e no desassociar`, async () => {
      const servico = criarServicoCondominios({ definirResponsavel: async () => retorno, desassociarResponsavel: async () => retorno });
      assert.deepEqual(await servico.definirResponsavel('token', 3, 2, PESSOA, null), esperado);
      assert.deepEqual(await servico.desassociarResponsavel('token', 3, 2, 7), esperado);
    });
  }
});

describe('validar área, corpo do responsável e designação', () => {
  const PESSOA = '5b2f0c1e-3a4d-4c6b-8f7e-9a0b1c2d3e4f';

  test('área: inteiro positivo sem zero à esquerda', () => {
    assert.deepEqual(validarArea('2'), { areaId: 2 });
    for (const texto of ['', '0', '01', 'x', '1.5', '1000000000', undefined]) {
      assert.deepEqual(validarArea(texto), { campos: { area_id: 'Informe a área.' } });
    }
  });

  test('designação da consulta: inteiro positivo sem zero à esquerda', () => {
    assert.deepEqual(validarDesignacao('7'), { designacaoId: 7 });
    for (const texto of [null, '', '0', '07', 'x', '-1', '1.5', '1000000000']) {
      assert.deepEqual(validarDesignacao(texto), { campos: { designacao_id: 'Informe a designação.' } });
    }
  });

  test('corpo: pessoa em uuid (minúsculo) e designação atual inteira ou null explícito', () => {
    assert.deepEqual(validarCorpoDoResponsavel({ usuario_id: PESSOA.toUpperCase(), designacao_atual_id: null }),
      { usuarioId: PESSOA, designacaoAtualId: null });
    assert.deepEqual(validarCorpoDoResponsavel({ usuario_id: PESSOA, designacao_atual_id: 7 }),
      { usuarioId: PESSOA, designacaoAtualId: 7 });
  });

  test('corpo: campo ausente, nulo onde não pode e tipo errado são recusados, com a mensagem de cada campo', () => {
    const PESSOA_FALTA = 'Informe a pessoa responsável.';
    const VERSAO_FALTA = 'Informe a designação atual, ou null se a área estava sem responsável.';
    assert.deepEqual(validarCorpoDoResponsavel({ designacao_atual_id: null }), { campos: { usuario_id: PESSOA_FALTA } });
    assert.deepEqual(validarCorpoDoResponsavel({ usuario_id: PESSOA }), { campos: { designacao_atual_id: VERSAO_FALTA } });
    assert.deepEqual(validarCorpoDoResponsavel({ usuario_id: null, designacao_atual_id: undefined }),
      { campos: { usuario_id: PESSOA_FALTA, designacao_atual_id: VERSAO_FALTA } });
    for (const corpo of [null, [], 'ana', 7]) {
      assert.deepEqual(validarCorpoDoResponsavel(corpo),
        { campos: { usuario_id: PESSOA_FALTA, designacao_atual_id: VERSAO_FALTA } });
    }
  });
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
