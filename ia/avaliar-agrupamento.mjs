// ORB-91 (PR 2): avalia o prompt da sugestão de agrupamento com os grupos fictícios de docs/ia/casos-agrupamento.json,
// num modelo só. Só esses relatos vão para o provedor. Irmão de ia/avaliar-prioridade.mjs: usa o mesmo prompt, schema,
// validação e integração da API (src/agrupamento/sugestao-agrupamento.mjs), para medir o que ela vai enviar.
//
// Uso:
//   node --env-file=api/.env ia/avaliar-agrupamento.mjs [--repeticoes=N] [--timeout=ms]
//   node ia/avaliar-agrupamento.mjs --simular     (sem IA: confere o roteiro com a resposta esperada, sem gravar nada)
//
// Uma chamada por caso e repetição, em sequência; o total previsto aparece antes da primeira. Erro de autenticação
// para a rodada. O resultado vai para docs/ia/resultados/<data>-agrupamento.md.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { criarIntegracaoIa } from '../api/src/integracoes/ia.mjs';
import { formatoResposta, montarMensagens, validarResposta } from '../api/src/agrupamento/sugestao-agrupamento.mjs';

const CASOS = new URL('../docs/ia/casos-agrupamento.json', import.meta.url);
const PASTA_RESULTADOS = new URL('../docs/ia/resultados/', import.meta.url);
// Os horários dos casos contam a partir daqui (08/12/2026 20:00 em Brasília), para o prompt sair igual em toda rodada.
const AGORA = Date.parse('2026-12-08T23:00:00Z');

function sair(mensagem) {
  console.error(mensagem);
  process.exit(1);
}

const args = Object.fromEntries(process.argv.slice(2).map((a) => {
  const [chave, ...resto] = a.replace(/^--/, '').split('=');
  return [chave, resto.length ? resto.join('=') : true];
}));
const simular = Boolean(args.simular);
const chave = process.env.OPENAI_API_KEY;
const baseUrl = process.env.OPENAI_BASE_URL;
const modelo = simular ? 'simulado' : process.env.OPENAI_MODEL;
const esforco = process.env.OPENAI_REASONING_EFFORT || null;
const repeticoes = Number(args.repeticoes ?? 1);
const timeoutMs = Number(args.timeout ?? 10000);

if (!simular && (!chave || !baseUrl || !modelo)) sair('OPENAI_API_KEY, OPENAI_BASE_URL e OPENAI_MODEL são obrigatórias. Rode com --env-file=api/.env.');
if (!Number.isInteger(repeticoes) || repeticoes < 1) sair('--repeticoes precisa ser um inteiro >= 1.');
if (!Number.isInteger(timeoutMs) || timeoutMs < 1) sair('--timeout precisa ser um inteiro em ms.');

const { casos } = JSON.parse(readFileSync(CASOS, 'utf8'));
for (const caso of casos) {
  const letras = new Set(caso.relatos.map((r) => r.letra));
  if (caso.relatos.length < 2 || letras.size !== caso.relatos.length) sair(`Caso ${caso.id}: pelo menos 2 relatos, com letras distintas.`);
  for (const grupo of [caso.esperado, ...(caso.aceitos ?? [])].filter(Boolean)) {
    if (grupo.length < 2 || !grupo.every((l) => letras.has(l))) sair(`Caso ${caso.id}: grupo esperado com letra que não existe.`);
  }
}

// Protocolos fictícios por caso (AC-9101, AC-9102...), do mais antigo ao mais novo, como a candidatos_agrupamento.
function candidatosDoCaso(caso, indice) {
  return caso.relatos
    .map((r, i) => ({
      letra: r.letra,
      numero: `AC-9${String(indice + 1).padStart(2, '0')}${i + 1}`,
      local: r.local,
      descricao: r.descricao,
      categoria: r.categoria,
      em_sugestao_pendente: Boolean(r.pendente),
      criado_em: new Date(AGORA - r.horas * 3600 * 1000).toISOString(),
    }))
    .sort((a, b) => a.criado_em.localeCompare(b.criado_em));
}

const igual = (a, b) => a.length === b.length && [...a].sort().join() === [...b].sort().join();

const ia = simular
  ? { completar: async () => ({ status: 'ok', conteudo: null, usage: null, duracaoMs: 0 }) }
  : criarIntegracaoIa({ baseUrl, chave, modelo, reasoningEffort: esforco, timeoutMs });
const total = casos.length * repeticoes;
console.error(`Modelo: ${modelo} (reasoning_effort: ${esforco ?? 'não enviado'}). Chamadas previstas: ${casos.length} casos × ${repeticoes} = ${simular ? 0 : total}. Timeout: ${timeoutMs} ms.`);

const chamadas = [];
rodada:
for (let rep = 1; rep <= repeticoes; rep++) {
  for (const [indice, caso] of casos.entries()) {
    const candidatos = candidatosDoCaso(caso, indice);
    const numeros = candidatos.map((c) => c.numero);
    const letraDo = Object.fromEntries(candidatos.map((c) => [c.numero, c.letra]));
    const numeroDa = Object.fromEntries(candidatos.map((c) => [c.letra, c.numero]));
    let r = await ia.completar({ mensagens: montarMensagens(candidatos), formato: formatoResposta(numeros) });
    if (simular) {
      const grupo = caso.esperado ?? [];
      r = { ...r, conteudo: JSON.stringify({ agrupar: grupo.length > 0, relatos: grupo.map((l) => numeroDa[l]), titulo: grupo.length ? 'Simulado' : '', motivo: grupo.length ? 'Simulado.' : '' }) };
    }
    if (r.status === 'erro_http' && [401, 403, 404].includes(r.erro?.http)) {
      console.error(`\nHTTP ${r.erro.http}: a rodada parou.`);
      break rodada;
    }
    const pendentes = candidatos.filter((c) => c.em_sugestao_pendente).map((c) => c.numero);
    const v = r.status === 'ok' ? validarResposta(r.conteudo, numeros, pendentes) : null;
    const recebido = v?.ok ? (v.agrupar ? v.relatos.map((n) => letraDo[n]) : null) : undefined;
    const certos = [caso.esperado, ...(caso.aceitos ?? [])];
    let avaliacao;
    if (recebido === undefined) avaliacao = 'sem_resposta';
    else if (certos.some((g) => (g === null ? recebido === null : recebido !== null && igual(g, recebido)))) avaliacao = 'certo';
    else if (caso.esperado === null) avaliacao = 'agrupou_sem_relacao';
    else if (recebido === null) avaliacao = 'nao_agrupou';
    else avaliacao = 'grupo_diferente';
    chamadas.push({
      caso: caso.id, rep, avaliacao,
      esperado: caso.esperado, recebido,
      titulo: v?.ok && v.agrupar ? v.titulo : null,
      motivo: v?.ok ? (v.agrupar ? v.motivo : null) : (v?.motivo_invalido ?? r.status),
      duracaoMs: r.duracaoMs, usage: r.usage,
    });
    process.stderr.write(avaliacao === 'certo' ? '.' : 'x');
  }
}
process.stderr.write('\n');

const fmt = (v, casas = 0) => (v === null || v === undefined || Number.isNaN(v) ? '—' : Number(v).toFixed(casas));
const pct = (a, b) => (b ? `${a}/${b} (${Math.round((a / b) * 100)}%)` : '—');
const celula = (t) => String(t ?? '').replace(/\\/g, '\\\\').replace(/\|/g, '\\|').replace(/\n/g, ' ');
const media = (v) => (v.length ? v.reduce((s, x) => s + x, 0) / v.length : null);
const grupo = (g) => (g === undefined ? 'sem resposta' : g === null ? 'nenhum' : [...g].sort().join(', '));
function percentil(v, p) {
  if (!v.length) return null;
  const o = [...v].sort((a, b) => a - b);
  return o[Math.min(o.length - 1, Math.ceil((p / 100) * o.length) - 1)];
}

const data = new Date().toISOString().slice(0, 10);
const conta = (a) => chamadas.filter((x) => x.avaliacao === a).length;
const latencias = chamadas.filter((x) => x.avaliacao !== 'sem_resposta').map((x) => x.duracaoMs);
const comUsage = chamadas.filter((x) => x.usage);
const l = [];
l.push(`# Avaliação do prompt — sugestão de agrupamento (${data})`, '');
l.push('ORB-91 (PR 2). Gerado por `ia/avaliar-agrupamento.mjs` com os grupos fictícios de `docs/ia/casos-agrupamento.json`.', '');
l.push(`- Modelo: ${modelo}, reasoning_effort: ${esforco ?? 'não enviado'}, temperature: não enviada`);
l.push(`- Casos: ${casos.length}; repetições: ${repeticoes}; chamadas: ${simular ? 0 : chamadas.length}; timeout: ${timeoutMs} ms`);
l.push('- Formato: `json_schema` strict, com o enum dos protocolos candidatos', '');
l.push('## Resumo', '');
l.push('| Medida | Resultado |', '| -- | -- |');
l.push(`| Certos | ${pct(conta('certo'), chamadas.length)} |`);
l.push(`| Agrupou relatos sem relação | ${conta('agrupou_sem_relacao')} |`);
l.push(`| Não agrupou um grupo esperado | ${conta('nao_agrupou')} |`);
l.push(`| Grupo diferente do esperado | ${conta('grupo_diferente')} |`);
l.push(`| Sem resposta válida (inválida, timeout ou erro) | ${conta('sem_resposta')} |`);
l.push(`| Latência mediana / p95 / máx (ms) | ${fmt(percentil(latencias, 50))} / ${fmt(percentil(latencias, 95))} / ${fmt(latencias.length ? Math.max(...latencias) : null)} |`);
l.push(`| Tokens entrada / saída (média) | ${fmt(media(comUsage.map((x) => x.usage.prompt_tokens ?? 0)))} / ${fmt(media(comUsage.map((x) => x.usage.completion_tokens ?? 0)))} |`, '');
l.push('## Por caso', '');
l.push('| Caso | Rep. | Esperado | Recebido | Avaliação | Título | Motivo |', '| -- | -- | -- | -- | -- | -- | -- |');
for (const x of chamadas) {
  l.push(`| ${x.caso} | ${x.rep} | ${grupo(x.esperado)} | ${grupo(x.recebido)} | ${x.avaliacao} | ${celula(x.titulo)} | ${celula(x.motivo)} |`);
}
l.push('');

if (simular) {
  console.log(l.join('\n'));
} else {
  if (!existsSync(PASTA_RESULTADOS)) mkdirSync(PASTA_RESULTADOS, { recursive: true });
  let destino = new URL(`${data}-agrupamento.md`, PASTA_RESULTADOS);
  for (let n = 2; existsSync(destino); n++) destino = new URL(`${data}-agrupamento-${n}.md`, PASTA_RESULTADOS);
  writeFileSync(destino, l.join('\n'));
  console.error(`Resultado em ${destino.pathname}`);
}
