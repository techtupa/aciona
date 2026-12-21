import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { reservar } from '../src/demo/cota.mjs';
import { avaliar } from '../src/demo/servico.mjs';

function arquivo(t) {
  const dir = mkdtempSync(join(tmpdir(), 'aciona-quota-'));
  t.after(() => rmSync(dir, { recursive: true }));
  return join(dir, 'uso.sqlite');
}
const pedido = () => ({ id: randomUUID(), etapa: 'triagem', local: 'Hall', descricao: 'Water leak' });

test('cota reaberta por operação, replay, janela móvel e meia-noite de Brasília', t => {
  const db = arquivo(t);
  const inicio = Date.parse('2026-12-21T02:50:00Z');
  const um = randomUUID();
  assert.equal(reservar(db, um, 2, inicio), 200);
  assert.equal(reservar(db, um, 2, inicio), 409);
  for (let i = 1; i < 30; i++) {
    assert.equal(reservar(db, randomUUID(), 2, inicio + Math.floor(i / 6) * 61000), 200);
    if (i === 5) assert.equal(reservar(db, randomUUID(), 1, inicio + 50000), 429);
  }
  assert.equal(reservar(db, randomUUID(), 1, inicio + 599999), 429);
  assert.equal(reservar(db, randomUUID(), 1, inicio + 600000), 200);
});

test('uma vaga restante não dispara meia triagem', t => {
  const db = arquivo(t);
  for (let i=0; i<11; i++) assert.equal(reservar(db, randomUUID(), 1), 200);
  assert.equal(reservar(db, randomUUID(), 2), 429);
  assert.equal(reservar(db, randomUUID(), 1), 200);
});

test('origem, escopo, tamanho e indisponibilidade falham antes do provedor', async t => {
  const cfg = { arquivo: arquivo(t), origem: 'site', ia: { ativa: true, completar: () => assert.fail() } };
  for (const change of [{local:''},{descricao:'a'.repeat(2001)},{etapa:'chat'},{modelo:'x'},{id:1},{complementos:[{}]}]) {
    assert.equal((await avaliar(cfg, 'site', {...pedido(), ...change}, 'en')).status, 400);
  }
  assert.equal((await avaliar(cfg, 'outro', pedido(), 'en')).status, 403);
  assert.equal((await avaliar({...cfg,arquivo:null}, 'site', pedido(), 'en')).status, 503);
  assert.equal((await avaliar({...cfg,arquivo:join(cfg.arquivo,'x','db')}, 'site', pedido(), 'en')).status, 503);
});

test('duas abas, repetição e falhas do provedor não devolvem a reserva nem expõem erros', async t => {
  let count = 0;
  const cfg = { arquivo: arquivo(t), origem: 'site', ia: { ativa:true, completar: async () => {
    count++;
    return {status:'erro_http', erro:'privado'};
  } } };
  const dados = pedido();
  const respostas = await Promise.all([dados, dados, pedido()].map(p => avaliar(cfg,'site',p,'en')));
  assert.deepEqual(respostas.map(x=>x.status), [503,409,503]);
  assert.equal(count,4);
  assert.ok(!JSON.stringify(respostas).includes('privado'));
});

test('idioma da chamada e validação dos resultados estruturados', async t => {
  const cfg = { arquivo: arquivo(t), origem:'site', ia:{ ativa:true, completar: async ({mensagens,formato}) => {
    const nome = formato.json_schema.name;
    assert.equal(mensagens[0].content.includes('Write all user-facing text in English'), nome.includes('perguntas'));
    const conteudo = nome.includes('perguntas') ? {perguntas:['Where?']} :
      nome.includes('categoria') ? {categoria:'hidraulica',motivo:'Cano'} : {prioridade:'alta',motivo:'Dano'};
    return {status:'ok',conteudo:JSON.stringify(conteudo)};
  } } };
  const p = await avaliar(cfg,'site',{...pedido(),etapa:'perguntas'},'en');
  assert.deepEqual(p.dados.perguntas,['Where?']);
  const triagem = await avaliar(cfg,'site',pedido(),'pt-BR');
  assert.equal(triagem.dados.categoria.categoria,'hidraulica');
  assert.equal(triagem.dados.prioridade.prioridade,'alta');
});

test('rota pública recusa credenciais e corpo inválido antes de qualquer chamada', async t => {
  const { createServer } = await import('node:http');
  const { criarRoteador } = await import('../src/http/roteador.mjs');
  const { rotaDemo } = await import('../src/demo/rotas.mjs');
  const { origemPermitida } = await import('../src/config.mjs');
  const servidor = createServer(criarRoteador([rotaDemo]));
  await new Promise(resolve => servidor.listen(0, '127.0.0.1', resolve));
  t.after(() => servidor.close());
  const url = 'http://127.0.0.1:' + servidor.address().port + '/demo/ia';
  for (const [extra, status] of [[{cookie:'test'},403],[{authorization:'test'},403],[{origin:'null'},403],[{},400]]) {
    const r = await fetch(url, { method:'POST', headers:{origin:origemPermitida, 'content-type':'application/json', ...extra}, body:'{}' });
    assert.equal(r.status,status);
    assert.equal(r.headers.get('cache-control'),'no-store');
  }
  const pre = await fetch(url,{method:'OPTIONS',headers:{origin:origemPermitida}});
  assert.equal(pre.status,204);
  assert.equal(pre.headers.get('access-control-allow-origin'),origemPermitida);
});

test('o teto de saída é enviado ao provedor só na integração configurada', async () => {
  const { criarIntegracaoIa } = await import('../src/integracoes/ia.mjs');
  for (const maxTokens of [256,undefined]) {
    let enviado;
    const ia = criarIntegracaoIa({baseUrl:'https://example.invalid',chave:'teste',modelo:'teste',timeoutMs:1000,maxTokens,
      fetch:async (_, op) => { enviado = JSON.parse(op.body); return new Response('{}'); }});
    await ia.completar({mensagens:[],formato:{}});
    assert.equal(enviado.max_completion_tokens,maxTokens);
  }
});
