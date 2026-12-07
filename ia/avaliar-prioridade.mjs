// ORB-95: avalia o prompt da prioridade sugerida com os relatos fictícios de
// docs/ia/casos-prioridade.json, num modelo só. Só esses relatos vão para o provedor.
// Irmão de ia/avaliar-modelos.mjs (categoria): usa o mesmo prompt, schema, validação e integração
// da API, para medir exatamente o que ela vai enviar. temperature não vai, como na API.
//
// Uso:
//   node --env-file=api/.env ia/avaliar-prioridade.mjs [--repeticoes=N] [--timeout=ms]
//
// Modelo e reasoning_effort vêm de OPENAI_MODEL e OPENAI_REASONING_EFFORT. As chamadas são em
// sequência; o total previsto aparece antes da primeira. Erro de autenticação para a rodada.
// ORB-119: o caso com 'categoria' manda o nome dela e o sinal do peso, como a API (ia/catalogo.mjs).
// Na avaliação a categoria é a certa; em produção ela pode vir de uma sugestão errada da IA.
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { criarIntegracaoIa } from '../api/src/integracoes/ia.mjs';
import {
  NIVEIS, REVISAO_HUMANA, formatoResposta, montarMensagens, validarResposta,
} from '../api/src/ocorrencias/sugestao-prioridade.mjs';
import { CATEGORIAS, PESOS_PRIORIDADE } from './catalogo.mjs';

// Preços Standard em US$ por 1M de tokens, os mesmos de ia/avaliar-modelos.mjs (conferidos em 2026-12-01).
const PRECOS = { 'gpt-6-luna': { entrada: 0.10, saida: 0.50 } };

const CASOS = new URL('../docs/ia/casos-prioridade.json', import.meta.url);
const PASTA_RESULTADOS = new URL('../docs/ia/resultados/', import.meta.url);
const ROTULOS = [...NIVEIS.map((n) => n.slug), REVISAO_HUMANA];

function sair(mensagem) {
  console.error(mensagem);
  process.exit(1);
}

const args = Object.fromEntries(process.argv.slice(2).map((a) => {
  const [chave, ...resto] = a.replace(/^--/, '').split('=');
  return [chave, resto.length ? resto.join('=') : true];
}));
const chave = process.env.OPENAI_API_KEY;
const baseUrl = process.env.OPENAI_BASE_URL;
const modelo = process.env.OPENAI_MODEL;
const esforco = process.env.OPENAI_REASONING_EFFORT || null;
const repeticoes = Number(args.repeticoes ?? 1);
const timeoutMs = Number(args.timeout ?? 10000);

if (!chave || !baseUrl || !modelo) sair('OPENAI_API_KEY, OPENAI_BASE_URL e OPENAI_MODEL são obrigatórias. Rode com --env-file=api/.env.');
if (!Number.isInteger(repeticoes) || repeticoes < 1) sair('--repeticoes precisa ser um inteiro >= 1.');
if (!Number.isInteger(timeoutMs) || timeoutMs < 1) sair('--timeout precisa ser um inteiro em ms.');

const { casos } = JSON.parse(readFileSync(CASOS, 'utf8'));
for (const caso of casos) {
  if (!ROTULOS.includes(caso.esperado)) sair(`Caso ${caso.id}: esperado "${caso.esperado}" fora da escala.`);
  if (caso.complementos !== undefined && !Array.isArray(caso.complementos)) sair(`Caso ${caso.id}: complementos precisa ser uma lista.`);
  if (caso.categoria != null && !(caso.categoria in PESOS_PRIORIDADE)) sair(`Caso ${caso.id}: categoria "${caso.categoria}" fora do catálogo.`);
}
const NOMES = Object.fromEntries(CATEGORIAS.map((c) => [c.slug, c.nome]));
const categoriaDoCaso = (caso) => (caso.categoria == null ? null : { nome: NOMES[caso.categoria], peso: PESOS_PRIORIDADE[caso.categoria] });

const ia = criarIntegracaoIa({ baseUrl, chave, modelo, reasoningEffort: esforco, timeoutMs });
const formato = formatoResposta();
const total = casos.length * repeticoes;
console.error(`Modelo: ${modelo} (reasoning_effort: ${esforco ?? 'não enviado'}). Chamadas previstas: ${casos.length} casos × ${repeticoes} = ${total}. Timeout: ${timeoutMs} ms.`);

const chamadas = [];
rodada:
for (let rep = 1; rep <= repeticoes; rep++) {
  for (const caso of casos) {
    const r = await ia.completar({ mensagens: montarMensagens({ ...caso, categoria: categoriaDoCaso(caso) }), formato });
    if (r.status === 'erro_http' && [401, 403, 404].includes(r.erro?.http)) {
      console.error(`\nHTTP ${r.erro.http}: a rodada parou.`);
      break rodada;
    }
    const v = r.status === 'ok' ? validarResposta(r.conteudo) : null;
    chamadas.push({
      caso: caso.id, esperado: caso.esperado, rep, complementos: caso.complementos?.length ?? 0,
      peso: caso.categoria == null ? null : PESOS_PRIORIDADE[caso.categoria],
      recebido: v?.ok ? v.prioridade : (r.status === 'ok' ? 'resposta_invalida' : r.status),
      motivo: v?.ok ? v.motivo : (v?.motivo_invalido ?? r.erro?.mensagem ?? null),
      duracaoMs: r.duracaoMs, usage: r.usage,
    });
    process.stderr.write(v?.ok ? '.' : 'x');
  }
}
process.stderr.write('\n');

// Distância na escala: 1 = nível vizinho. Revisão humana não tem posição, então conta como erro à parte.
const posicao = (rotulo) => NIVEIS.findIndex((n) => n.slug === rotulo);
const distancia = (a, b) => (posicao(a) < 0 || posicao(b) < 0 ? null : Math.abs(posicao(a) - posicao(b)));

const fmt = (v, casas = 0) => (v === null || v === undefined || Number.isNaN(v) ? '—' : Number(v).toFixed(casas));
const pct = (a, b) => (b ? `${a}/${b} (${Math.round((a / b) * 100)}%)` : '—');
const celula = (t) => String(t ?? '').replace(/\\/g, '\\\\').replace(/\|/g, '\\|').replace(/\n/g, ' ');
const media = (v) => (v.length ? v.reduce((s, x) => s + x, 0) / v.length : null);
function percentil(v, p) {
  if (!v.length) return null;
  const o = [...v].sort((a, b) => a - b);
  return o[Math.min(o.length - 1, Math.ceil((p / 100) * o.length) - 1)];
}

function montarRelatorio(data) {
  const acertos = chamadas.filter((x) => x.recebido === x.esperado);
  const vizinhos = chamadas.filter((x) => distancia(x.esperado, x.recebido) === 1);
  const urgentesPerdidos = chamadas.filter((x) => x.esperado === 'urgente' && x.recebido !== 'urgente');
  const urgentesAMais = chamadas.filter((x) => x.recebido === 'urgente' && x.esperado !== 'urgente');
  const revisao = chamadas.filter((x) => x.esperado === REVISAO_HUMANA);
  const comComplementos = chamadas.filter((x) => x.complementos > 0);
  const falhas = chamadas.filter((x) => !ROTULOS.includes(x.recebido));
  const latencias = chamadas.filter((x) => x.recebido !== 'timeout' && x.recebido !== 'erro_http').map((x) => x.duracaoMs);
  const comUsage = chamadas.filter((x) => x.usage);
  const entrada = media(comUsage.map((x) => x.usage.prompt_tokens ?? 0));
  const saida = media(comUsage.map((x) => x.usage.completion_tokens ?? 0));
  const preco = PRECOS[modelo];
  const custoMil = preco && entrada !== null ? ((entrada * preco.entrada + saida * preco.saida) / 1e6) * 1000 : null;

  const porCaso = new Map();
  for (const x of chamadas) porCaso.set(x.caso, (porCaso.get(x.caso) ?? new Set()).add(x.recebido));
  const instaveis = [...porCaso].filter(([, s]) => s.size > 1).map(([id]) => id);

  const l = [];
  l.push(`# Avaliação do prompt — prioridade sugerida (${data})`, '');
  l.push('ORB-95 e ORB-119. Gerado por `ia/avaliar-prioridade.mjs` com os relatos fictícios de `docs/ia/casos-prioridade.json`.');
  l.push('Escala do card: ' + NIVEIS.map((n) => `\`${n.slug}\``).join(', ') + `, mais \`${REVISAO_HUMANA}\`. Os casos com complementos mandam as perguntas e respostas complementares junto do relato, como a API. Os casos com categoria mandam o nome dela e o sinal do peso, como dica (ORB-119).`, '');
  l.push(`- Modelo: ${modelo}, reasoning_effort: ${esforco ?? 'não enviado'}, temperature: não enviada`);
  l.push(`- Casos: ${casos.length}; repetições: ${repeticoes}; chamadas: ${chamadas.length}; timeout: ${timeoutMs} ms`);
  l.push('- Formato: `json_schema` strict, com enum dos níveis + `revisao_humana`', '');

  l.push('## Resumo', '');
  l.push('| Medida | Resultado |', '| -- | -- |');
  l.push(`| Acertos | ${pct(acertos.length, chamadas.length)} |`);
  l.push(`| Erros de um nível só | ${vizinhos.length} |`);
  l.push(`| \`urgente\` que não veio como \`urgente\` | ${urgentesPerdidos.length} |`);
  l.push(`| \`urgente\` sem ser esperado | ${urgentesAMais.length} |`);
  l.push(`| \`revisao_humana\` acertada | ${pct(revisao.filter((x) => x.recebido === REVISAO_HUMANA).length, revisao.length)} |`);
  l.push(`| Acertos nos casos com complementos | ${pct(comComplementos.filter((x) => x.recebido === x.esperado).length, comComplementos.length)} |`);
  l.push(`| Sem resposta válida (inválida, timeout ou erro) | ${falhas.length} |`);
  l.push(`| Latência mediana / p95 / máx (ms) | ${fmt(percentil(latencias, 50))} / ${fmt(percentil(latencias, 95))} / ${fmt(latencias.length ? Math.max(...latencias) : null)} |`);
  l.push(`| Tokens entrada / saída (média) | ${fmt(entrada)} / ${fmt(saida)} |`);
  l.push(`| US$ por 1.000 chamadas | ${custoMil === null ? '—' : `$${custoMil.toFixed(4)}`} |`);
  l.push(`| Casos instáveis entre repetições | ${instaveis.length ? instaveis.join(', ') : 'nenhum'} |`, '');

  l.push('## Esperado × recebido', '');
  const colunas = [...ROTULOS, 'sem resposta'];
  l.push(`| Esperado \\ Recebido | ${colunas.join(' | ')} |`, `| -- | ${colunas.map(() => '--').join(' | ')} |`);
  for (const esperado of ROTULOS) {
    const linha = chamadas.filter((x) => x.esperado === esperado);
    const conta = (rotulo) => linha.filter((x) => (rotulo === 'sem resposta' ? !ROTULOS.includes(x.recebido) : x.recebido === rotulo)).length;
    l.push(`| ${esperado} | ${colunas.map(conta).join(' | ')} |`);
  }

  l.push('', '## Acertos por peso da categoria (ORB-119)', '');
  l.push('| Peso | Acertos | Nível acima do esperado |', '| -- | -- | -- |');
  for (const peso of [null, 0, 1, 2]) {
    const grupo = chamadas.filter((x) => x.peso === peso);
    const acima = grupo.filter((x) => posicao(x.recebido) >= 0 && posicao(x.esperado) >= 0 && posicao(x.recebido) < posicao(x.esperado));
    l.push(`| ${peso === null ? 'sem categoria' : peso} | ${pct(grupo.filter((x) => x.recebido === x.esperado).length, grupo.length)} | ${acima.length} |`);
  }

  l.push('', '## Respostas por caso', '');
  l.push('| Caso | Rep. | Esperado | Recebido | Motivo |', '| -- | -- | -- | -- | -- |');
  for (const x of chamadas) {
    const marca = x.recebido === x.esperado ? '' : ' ✗';
    l.push(`| ${x.caso} | ${x.rep} | ${x.esperado} | ${x.recebido}${marca} | ${celula(x.motivo)} |`);
  }
  return l.join('\n');
}

const data = new Date().toISOString().slice(0, 10);
mkdirSync(PASTA_RESULTADOS, { recursive: true });
let nome = `${data}-prioridade.md`;
for (let n = 2; existsSync(new URL(nome, PASTA_RESULTADOS)); n++) nome = `${data}-prioridade-${n}.md`;
const relatorio = montarRelatorio(data);
writeFileSync(new URL(nome, PASTA_RESULTADOS), `${relatorio}\n`);
console.log(relatorio);
console.error(`\nRelatório salvo em docs/ia/resultados/${nome}. Chamadas feitas: ${chamadas.length}.`);
