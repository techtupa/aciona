import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, test } from 'node:test';
import { ORIGEM, iniciarCenario } from './apoio/api.mjs';
import { conferirCors, conferirJson } from './apoio/conferir.mjs';

let cenario;
before(async () => { cenario = await iniciarCenario(); });
beforeEach(() => cenario.supabase.limpar());
after(() => cenario.encerrar());

describe('rota desconhecida', () => {
  for (const [method, caminho] of [
    ['GET', '/'],
    ['GET', '/rota-inexistente'],
    ['GET', '/areas/'],
    ['GET', '/ocorrencias/'],
    ['GET', '/ocorrencias/AC-0001/'],
    ['POST', '/ocorrencias//sugestao-categoria'],
    ['POST', '/ocorrencias//sugestao-prioridade'],
    ['POST', '/ocorrencias/AC-0001/sugestao-prioridade/'],
    ['PATCH', '/ocorrencias//prioridade'],
    ['PATCH', '/ocorrencias/AC-0001/prioridade/'],
    ['PATCH', '/ocorrencias//categoria'],
    ['PATCH', '/ocorrencias/AC-0001/categoria/'],
    ['PATCH', '/ocorrencias/AC-0001/outra'],
    ['PATCH', '/ocorrencias/AC-0001/x/categoria'],
    ['GET', '/health/'],
    ['GET', '/toString'],
    ['POST', '/rota-inexistente'],
    ['OPTIONS', '/rota-inexistente'],
  ]) {
    test(`${method} ${caminho} responde 404 sem CORS`, async () => {
      const resposta = await cenario.api.pedir(caminho, { method });
      assert.equal(resposta.headers.get('allow'), null);
      await conferirJson(resposta, 404, { error: 'not_found' }, { origem: null });
    });
  }
});

const ROTAS = [
  { caminho: '/meus-condominios', metodos: 'GET, OPTIONS', recusados: ['POST', 'PUT', 'DELETE'] },
  { caminho: '/meu-perfil', metodos: 'GET, OPTIONS', recusados: ['POST', 'PUT', 'DELETE'] },
  { caminho: '/condominios/1/pessoas-elegiveis', metodos: 'GET, OPTIONS', recusados: ['POST', 'PUT', 'DELETE'] },
  { caminho: '/condominios/1/responsaveis', metodos: 'GET, OPTIONS', recusados: ['POST', 'PUT', 'DELETE'] },
  { caminho: '/condominios/1/areas/2/responsavel', metodos: 'PUT, DELETE, OPTIONS', recusados: ['GET', 'POST', 'PATCH'] },
  { caminho: '/condominios/1/sugestoes-agrupamento', metodos: 'GET, OPTIONS', recusados: ['POST', 'PUT', 'DELETE'] },
  { caminho: '/condominios/1/sugestoes-agrupamento/analisar', metodos: 'POST, OPTIONS', recusados: ['GET', 'PUT', 'DELETE'] },
  { caminho: '/condominios/1/sugestoes-agrupamento/7/confirmacao', metodos: 'POST, OPTIONS', recusados: ['GET', 'PUT', 'DELETE'] },
  { caminho: '/condominios/1/sugestoes-agrupamento/7/rejeicao', metodos: 'POST, OPTIONS', recusados: ['GET', 'PUT', 'DELETE'] },
  { caminho: '/condominios/1/incidentes', metodos: 'GET, OPTIONS', recusados: ['POST', 'PUT', 'DELETE'] },
  { caminho: '/areas', metodos: 'GET, OPTIONS', recusados: ['POST', 'PUT', 'DELETE'] },
  { caminho: '/ocorrencias', metodos: 'GET, POST, OPTIONS', recusados: ['PUT', 'PATCH', 'DELETE'] },
  { caminho: '/ocorrencias/sugestao-perguntas', metodos: 'POST, OPTIONS', recusados: ['GET', 'PUT', 'PATCH', 'DELETE'] },
  { caminho: '/ocorrencias/AC-0001', metodos: 'GET, OPTIONS', recusados: ['POST', 'PUT', 'PATCH', 'DELETE'] },
  { caminho: '/ocorrencias/AC-0001/sugestao-categoria', metodos: 'POST, OPTIONS', recusados: ['GET', 'PUT', 'PATCH', 'DELETE'] },
  { caminho: '/ocorrencias/AC-0001/sugestao-prioridade', metodos: 'POST, OPTIONS', recusados: ['GET', 'PUT', 'PATCH', 'DELETE'] },
  { caminho: '/ocorrencias/AC-0001/prioridade', metodos: 'PATCH, OPTIONS', recusados: ['GET', 'POST', 'PUT', 'DELETE'] },
  { caminho: '/ocorrencias/AC-0001/categoria', metodos: 'PATCH, OPTIONS', recusados: ['GET', 'POST', 'PUT', 'DELETE'] },
  { caminho: '/ocorrencias/AC-0001/encaminhamento', metodos: 'GET, PUT, OPTIONS', recusados: ['POST', 'PATCH', 'DELETE'] },
  { caminho: '/ocorrencias/AC-0001/conclusao', metodos: 'POST, OPTIONS', recusados: ['GET', 'PUT', 'PATCH', 'DELETE'] },
];

for (const { caminho, metodos, recusados } of ROTAS) {
  describe(`${caminho}: pré-voo e métodos`, () => {
    for (const [nome, origem, liberada] of [
      ['origem permitida', ORIGEM, ORIGEM],
      ['outra origem', 'https://outra.teste', null],
      ['sem origem', null, null],
    ]) {
      test(`OPTIONS com ${nome} responde 204`, async () => {
        const resposta = await cenario.api.pedir(caminho, { method: 'OPTIONS', token: null, origem });
        assert.equal(resposta.status, 204);
        assert.equal(await resposta.text(), '');
        assert.equal(resposta.headers.get('access-control-allow-methods'), metodos);
        assert.equal(resposta.headers.get('access-control-allow-headers'), 'Authorization, Content-Type');
        assert.equal(resposta.headers.get('access-control-max-age'), '600');
        assert.equal(resposta.headers.get('content-type'), null);
        assert.equal(resposta.headers.get('cache-control'), null);
        conferirCors(resposta, liberada);
      });
    }

    for (const method of recusados) {
      test(`${method} responde 405 com Allow: ${metodos}`, async () => {
        const resposta = await cenario.api.pedir(caminho, { method });
        assert.equal(resposta.headers.get('allow'), metodos);
        await conferirJson(resposta, 405, { error: 'method_not_allowed' });
        assert.equal(cenario.supabase.pedidos.length, 0);
      });
    }

    test('405 para outra origem não libera CORS', async () => {
      const resposta = await cenario.api.pedir(caminho, { method: recusados[0], origem: 'https://outra.teste' });
      assert.equal(resposta.headers.get('allow'), metodos);
      await conferirJson(resposta, 405, { error: 'method_not_allowed' }, { origem: null });
    });

    test('HEAD responde 405', async () => {
      const resposta = await cenario.api.pedir(caminho, { method: 'HEAD' });
      assert.equal(resposta.status, 405);
      assert.equal(resposta.headers.get('allow'), metodos);
      conferirCors(resposta, ORIGEM);
    });
  });
}

describe('pedido sem token', () => {
  const consulta = { error: 'nao_autenticado', mensagem: 'Entre na sua conta.' };
  const gravacao = { error: 'nao_autenticado', mensagem: 'Entre na sua conta para registrar.' };

  for (const [method, caminho, corpo] of [
    ['GET', '/meus-condominios', consulta],
    ['GET', '/areas', consulta],
    ['GET', '/ocorrencias?condominio_id=1', consulta],
    ['GET', '/ocorrencias?condominio_id=abc&pagina=0', consulta],
    ['POST', '/ocorrencias', gravacao],
    ['POST', '/ocorrencias/sugestao-perguntas', consulta],
    ['GET', '/ocorrencias/AC-0001', consulta],
    ['POST', '/ocorrencias/AC-0001/sugestao-categoria', consulta],
    ['POST', '/ocorrencias/AC-0001/sugestao-prioridade', consulta],
    ['PATCH', '/ocorrencias/AC-0001/prioridade', consulta],
    ['PATCH', '/ocorrencias/AC-0001/categoria', consulta],
    ['GET', '/ocorrencias/AC-0001/encaminhamento', consulta],
    ['PUT', '/ocorrencias/AC-0001/encaminhamento', consulta],
    ['POST', '/ocorrencias/AC-0001/conclusao', consulta],
    ['GET', '/condominios/1/sugestoes-agrupamento', consulta],
    ['POST', '/condominios/1/sugestoes-agrupamento/analisar', consulta],
    ['POST', '/condominios/1/sugestoes-agrupamento/7/confirmacao', consulta],
    ['POST', '/condominios/1/sugestoes-agrupamento/7/rejeicao', consulta],
    ['GET', '/condominios/1/incidentes', consulta],
  ]) {
    for (const [nome, headers] of [
      ['sem Authorization', {}],
      ['com outro esquema', { Authorization: 'Basic abc' }],
      ['com Bearer vazio', { Authorization: 'Bearer    ' }],
    ]) {
      test(`${method} ${caminho} ${nome} responde 401`, async () => {
        const resposta = await cenario.api.pedir(caminho, { method, token: null, headers });
        await conferirJson(resposta, 401, corpo);
        assert.equal(cenario.supabase.pedidos.length, 0);
      });
    }
  }

  test('401 para outra origem não libera CORS', async () => {
    const resposta = await cenario.api.pedir('/areas', { token: null, origem: 'https://outra.teste' });
    await conferirJson(resposta, 401, consulta, { origem: null });
  });
});

test('o token é repassado sem os espaços sobrando', async () => {
  cenario.supabase.responder({ corpo: [] });
  await cenario.api.pedir('/areas', { token: null, headers: { Authorization: 'Bearer    abc   ' } });
  assert.equal(cenario.supabase.pedidos[0].cabecalhos.authorization, 'Bearer abc');
});
