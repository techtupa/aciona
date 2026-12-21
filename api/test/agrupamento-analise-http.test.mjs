// ORB-91 (PR 2): contrato do POST .../sugestoes-agrupamento/analisar com a IA ligada, com o Supabase e a IA falsos.
// A API guarda a última análise de cada condomínio no processo: cada teste usa um condomínio próprio.
import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, test } from 'node:test';
import { iniciarCenario } from './apoio/api.mjs';
import { SEM_ACESSO, conferirJson, conferirPedido } from './apoio/conferir.mjs';
import { iniciarSupabaseFalso } from './apoio/supabase-falso.mjs';

const IA = (url) => ({ OPENAI_BASE_URL: `${url}/v1`, OPENAI_API_KEY: 'sk-chave-ficticia-da-ia', OPENAI_MODEL: 'modelo-teste' });
const BASE = '0123456789abcdef0123456789abcdef';
const CANDIDATOS = [
  { numero: 'AC-0360', local: 'Garagem, rampa', descricao: 'Água entrando pela rampa.', categoria: null, criado_em: '2026-12-08T12:00:00+00:00', em_sugestao_pendente: false },
  { numero: 'AC-0361', local: 'Garagem, vaga 12', descricao: 'Alagamento perto da vaga 12.', categoria: null, criado_em: '2026-12-08T16:00:00+00:00', em_sugestao_pendente: false },
  { numero: 'AC-0363', local: 'Salão de festas', descricao: 'Pia vazando.', categoria: null, criado_em: '2026-12-08T17:00:00+00:00', em_sugestao_pendente: false },
];
const SUGESTAO = {
  id: 9, titulo: 'Alagamento na garagem', motivo: 'Água na garagem.', base: BASE, criado_em: '2026-12-08T18:00:00+00:00',
  relatos: [{ numero: 'AC-0360', local: 'Garagem, rampa', resumo: 'Água entrando pela rampa.', status: 'registrada', criado_em: '2026-12-08T12:00:00+00:00' }],
};
const GRUPO = { agrupar: true, relatos: ['AC-0360', 'AC-0361'], titulo: 'Alagamento na garagem', motivo: 'Água na garagem.' };
const respostaIa = (dados = GRUPO) => ({
  para: '/chat/completions',
  corpo: { choices: [{ message: { content: JSON.stringify(dados) } }], usage: { prompt_tokens: 900, completion_tokens: 40 } },
});

describe('POST /condominios/:condominio_id/sugestoes-agrupamento/analisar com a IA ligada', () => {
  let cenario;
  let ia;
  before(async () => {
    ia = await iniciarSupabaseFalso();
    cenario = await iniciarCenario(IA(ia.url));
  });
  beforeEach(() => {
    cenario.supabase.limpar();
    ia.limpar();
  });
  after(async () => {
    await cenario.encerrar();
    await ia.encerrar();
  });

  const pedir = (condominio) => cenario.api.pedir(`/condominios/${condominio}/sugestoes-agrupamento/analisar`, { method: 'POST' });
  const responderBanco = (...respostas) => cenario.supabase.responder(...respostas);

  test('agrupamento pede título e motivo em inglês e conserva os protocolos', async () => {
    responderBanco({ corpo: CANDIDATOS }, { corpo: [{ sugestao_id: 9, alterado: true }] }, { corpo: [] });
    ia.responder(respostaIa({ ...GRUPO, titulo: 'Garage flood', motivo: 'Water on the ramp.' }));
    await cenario.api.pedir('/condominios/75/sugestoes-agrupamento/analisar', {
      method: 'POST', headers: { 'Accept-Language': 'en' },
    });
    assert.match(JSON.parse(ia.pedidos[0].corpo).messages[0].content, /in English/);
    const grupo = JSON.parse(cenario.supabase.pedidos[1].corpo);
    assert.equal(grupo.p_titulo, 'Garage flood');
    assert.equal(grupo.p_motivo, 'Water on the ramp.');
    assert.deepEqual(grupo.p_numeros, GRUPO.relatos);
  });

  test('com relato novo: lê os candidatos, chama a IA, grava pela registrar e devolve as pendentes', async () => {
    responderBanco(
      { para: 'candidatos_agrupamento', corpo: CANDIDATOS },
      { para: 'registrar_sugestao_agrupamento', corpo: [{ sugestao_id: 9, alterado: true }] },
      { para: 'sugestoes_pendentes', corpo: [SUGESTAO] },
    );
    ia.responder(respostaIa());
    await conferirJson(await pedir('11'), 200, { analisada: true, sugestoes: [SUGESTAO] });

    const [candidatos, registrar, pendentes] = cenario.supabase.pedidos;
    conferirPedido(candidatos, 'rpc/candidatos_agrupamento?p_condominio_id=11');
    conferirPedido(registrar, 'rpc/registrar_sugestao_agrupamento', { metodo: 'POST' });
    assert.deepEqual(JSON.parse(registrar.corpo), {
      p_condominio_id: 11, p_numeros: ['AC-0360', 'AC-0361'], p_titulo: 'Alagamento na garagem', p_motivo: 'Água na garagem.',
    });
    conferirPedido(pendentes, 'rpc/sugestoes_pendentes?p_condominio_id=11');

    assert.equal(ia.pedidos.length, 1);
    assert.equal(ia.pedidos[0].caminho, '/v1/chat/completions');
    const corpoIa = JSON.parse(ia.pedidos[0].corpo);
    assert.deepEqual(corpoIa.response_format.json_schema.schema.properties.relatos.items.enum, ['AC-0360', 'AC-0361', 'AC-0363']);
    assert.ok(corpoIa.messages[1].content.includes('Descrição: <<<Pia vazando.>>>'));
  });

  test('sem relato novo, a segunda abertura não chama a IA e responde analisada false', async () => {
    responderBanco(
      { para: 'candidatos_agrupamento', corpo: CANDIDATOS },
      { para: 'registrar_sugestao_agrupamento', corpo: [{ sugestao_id: 9, alterado: true }] },
      { para: 'sugestoes_pendentes', corpo: [SUGESTAO] },
      { para: 'candidatos_agrupamento', corpo: CANDIDATOS },
      { para: 'sugestoes_pendentes', corpo: [SUGESTAO] },
    );
    ia.responder(respostaIa());
    await conferirJson(await pedir('12'), 200, { analisada: true, sugestoes: [SUGESTAO] });
    await conferirJson(await pedir('12'), 200, { analisada: false, sugestoes: [SUGESTAO] });
    assert.equal(ia.pedidos.length, 1);
  });

  for (const [indice, [nome, retornoIa]] of Object.entries([
    ['429', { para: '/chat/completions', status: 429, corpo: { error: { message: 'limite' } } }],
    ['500', { para: '/chat/completions', status: 500, corpo: { error: { message: 'erro' } } }],
    ['resposta fora do formato', respostaIa({ ...GRUPO, relatos: ['AC-0360', 'AC-9999'] })],
    ['conexão derrubada', { para: '/chat/completions', derrubar: true }],
  ])) {
    test(`IA com ${nome}: 200 com analisada false e as pendentes, sem gravar`, async () => {
      responderBanco(
        { para: 'candidatos_agrupamento', corpo: CANDIDATOS },
        { para: 'sugestoes_pendentes', corpo: [SUGESTAO] },
      );
      ia.responder(retornoIa);
      await conferirJson(await pedir(String(20 + Number(indice))), 200, { analisada: false, sugestoes: [SUGESTAO] });
      assert.ok(!cenario.supabase.pedidos.some((p) => p.caminho.includes('registrar')));
    });
  }

  test('a registrar recusa com 23505 (mudou no meio): 200 com analisada true e as pendentes', async () => {
    responderBanco(
      { para: 'candidatos_agrupamento', corpo: CANDIDATOS },
      { para: 'registrar_sugestao_agrupamento', status: 409, corpo: { code: '23505', message: 'As sugestões mudaram.' } },
      { para: 'sugestoes_pendentes', corpo: [] },
    );
    ia.responder(respostaIa());
    await conferirJson(await pedir('13'), 200, { analisada: true, sugestoes: [] });
  });

  test('quem não é síndico (42501 nos candidatos) responde 403, sem chamar a IA', async () => {
    responderBanco({ para: 'candidatos_agrupamento', status: 403, corpo: { code: '42501', message: 'recusa' } });
    await conferirJson(await pedir('14'), 403, SEM_ACESSO);
    assert.equal(ia.pedidos.length, 0);
  });

  test('a telemetria sai no log, sem o texto dos relatos', async () => {
    responderBanco(
      { para: 'candidatos_agrupamento', corpo: CANDIDATOS },
      { para: 'registrar_sugestao_agrupamento', corpo: [{ sugestao_id: 9, alterado: true }] },
      { para: 'sugestoes_pendentes', corpo: [SUGESTAO] },
    );
    ia.responder(respostaIa());
    const antes = cenario.api.lerSaida().length;
    await pedir('15');
    const saida = cenario.api.lerSaida().slice(antes);
    const linha = saida.split('\n').find((l) => l.includes('"evento":"sugestao_agrupamento"'));
    assert.ok(linha, saida);
    assert.equal(JSON.parse(linha).condominio_id, 15);
    for (const proibido of ['rampa', 'Pia vazando', 'AC-036', 'Alagamento', 'sk-chave']) {
      assert.ok(!saida.includes(proibido), proibido);
    }
  });
});
