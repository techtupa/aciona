import assert from 'node:assert/strict';
import { test } from 'node:test';
import { criarServicoCondominios } from '../src/condominios/servico.mjs';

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
