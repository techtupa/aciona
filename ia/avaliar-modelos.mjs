// ORB-87: compara modelos da OpenAI na sugestão de categoria, com os relatos fictícios
// de docs/ia/casos-categoria.json. Só esses relatos vão para o provedor.
//
// Uso:
//   node --env-file=api/.env ia/avaliar-modelos.mjs [--modelos=a,b:esforco,c:-] [--repeticoes=N] [--timeout=ms] [--sondar]
//
//   --modelos     sem a opção, usa OPENAI_MODEL. "modelo:esforco" define o reasoning_effort só
//                 daquele modelo; "modelo:-" não envia o campo; sem ":" usa OPENAI_REASONING_EFFORT.
//   --sondar      1 chamada por modelo, só para ver quais parâmetros cada um aceita. Não grava relatório.
//
// As chamadas são em sequência. Se um modelo recusar temperature ou reasoning_effort, a recusa
// fica registrada no relatório e a chamada é refeita sem o parâmetro. Se recusar json_schema,
// o modelo sai da comparação (também registrado).
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { CATEGORIAS } from './catalogo.mjs';
import {
  montarMensagens, formatoResposta, validarResposta, chamarModelo, SEM_CATEGORIA,
} from './classificacao-categoria.mjs';

// Preços Standard em US$ por 1M de tokens, conferidos em developers.openai.com/api/docs/pricing.
const PRECOS = {
  conferidoEm: '2026-12-01',
  fonte: 'https://developers.openai.com/api/docs/pricing',
  modelos: {
    'gpt-6-luna': { entrada: 0.10, saida: 0.50 },
    'gpt-5-nano': { entrada: 0.05, saida: 0.40 },
    'gpt-4o-mini': { entrada: 0.15, saida: 0.60 },
  },
};

const TEMPERATURA = 0;
const CASOS = new URL('../docs/ia/casos-categoria.json', import.meta.url);
const PASTA_RESULTADOS = new URL('../docs/ia/resultados/', import.meta.url);

function lerArgs(argv) {
  const args = {};
  for (const a of argv) {
    const [chave, ...resto] = a.replace(/^--/, '').split('=');
    args[chave] = resto.length ? resto.join('=') : true;
  }
  return args;
}

function sair(mensagem) {
  console.error(mensagem);
  process.exit(1);
}

const args = lerArgs(process.argv.slice(2));
const chave = process.env.OPENAI_API_KEY;
const baseUrl = process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1';
const esforcoPadrao = process.env.OPENAI_REASONING_EFFORT || null;
const repeticoes = Number(args.repeticoes ?? 1);
const timeoutMs = Number(args.timeout ?? 8000);
const sondar = Boolean(args.sondar);

if (!chave) sair('OPENAI_API_KEY ausente. Rode com --env-file apontando para o .env local.');
if (!Number.isInteger(repeticoes) || repeticoes < 1) sair('--repeticoes precisa ser um inteiro >= 1.');
if (!Number.isInteger(timeoutMs) || timeoutMs < 1) sair('--timeout precisa ser um inteiro em ms.');

const listaModelos = String(args.modelos ?? process.env.OPENAI_MODEL ?? '').split(',').map((s) => s.trim()).filter(Boolean);
if (!listaModelos.length) sair('Nenhum modelo: use --modelos=... ou defina OPENAI_MODEL.');

const modelos = listaModelos.map((item) => {
  const [nome, esforco] = item.split(':');
  return { nome, esforco: esforco === undefined ? esforcoPadrao : (esforco === '-' || esforco === '' ? null : esforco) };
});

const { casos } = JSON.parse(readFileSync(CASOS, 'utf8'));
const casosDaRodada = sondar ? casos.slice(0, 1) : casos;
const formato = formatoResposta(CATEGORIAS);

function paramRecusado(erro) {
  if (!erro || erro.http !== 400) return null;
  const texto = `${erro.param ?? ''} ${erro.mensagem ?? ''}`;
  if (/temperature/.test(texto)) return 'temperature';
  if (/reasoning/.test(texto)) return 'reasoning_effort';
  if (/response_format|json_schema/.test(texto)) return 'response_format';
  return null;
}

async function avaliarModelo(modelo) {
  const config = { temperatura: TEMPERATURA, esforco: modelo.esforco };
  const recusas = [];
  const chamadas = [];
  let chamadasFeitas = 0;
  let excluido = null;

  rodada:
  for (let rep = 1; rep <= repeticoes; rep++) {
    for (const caso of casosDaRodada) {
      let r;
      // Refaz só quando o modelo recusa um parâmetro opcional; cada recusa acontece no máximo uma vez.
      for (;;) {
        chamadasFeitas++;
        r = await chamarModelo({
          baseUrl, chave, modelo: modelo.nome, reasoningEffort: config.esforco,
          mensagens: montarMensagens({ local: caso.local, descricao: caso.descricao, categorias: CATEGORIAS }),
          formato, timeoutMs, temperatura: config.temperatura,
        });
        const param = r.status === 'erro_http' ? paramRecusado(r.erro) : null;
        if (param === 'temperature' && config.temperatura !== null) {
          recusas.push({ param, mensagem: r.erro.mensagem });
          config.temperatura = null;
          continue;
        }
        if (param === 'reasoning_effort' && config.esforco) {
          recusas.push({ param, mensagem: r.erro.mensagem });
          config.esforco = null;
          continue;
        }
        if (param === 'response_format') {
          recusas.push({ param, mensagem: r.erro.mensagem });
          excluido = 'recusou json_schema';
        }
        break;
      }
      if (excluido) break rodada;
      if (r.status === 'erro_http' && [401, 403, 404].includes(r.erro?.http)) {
        excluido = `HTTP ${r.erro.http}: ${r.erro.mensagem}`;
        break rodada;
      }

      const v = r.status === 'ok' ? validarResposta(r.conteudo, CATEGORIAS) : null;
      chamadas.push({
        caso: caso.id, esperado: caso.esperado, rep,
        status: r.status === 'ok' && !v.ok ? 'resposta_invalida' : r.status,
        categoria: v?.ok ? v.categoria : null,
        motivo: v?.ok ? v.motivo : null,
        detalhe: v && !v.ok ? v.motivo_invalido : (r.erro?.mensagem ?? null),
        duracaoMs: r.duracaoMs,
        usage: r.usage,
      });
      process.stderr.write(r.status === 'ok' && v.ok ? '.' : 'x');
    }
  }
  process.stderr.write(` ${modelo.nome}\n`);
  return { modelo, configFinal: config, recusas, chamadas, chamadasFeitas, excluido };
}

function percentil(valores, p) {
  if (!valores.length) return null;
  const ord = [...valores].sort((a, b) => a - b);
  return ord[Math.min(ord.length - 1, Math.ceil((p / 100) * ord.length) - 1)];
}

function media(valores) {
  return valores.length ? valores.reduce((s, v) => s + v, 0) / valores.length : null;
}

function resumir(res) {
  const c = res.chamadas;
  const acertou = (x) => x.status === 'ok' && x.categoria === x.esperado;
  const comCategoria = c.filter((x) => x.esperado !== SEM_CATEGORIA);
  const semCategoria = c.filter((x) => x.esperado === SEM_CATEGORIA);
  const latencias = c.filter((x) => x.status === 'ok' || x.status === 'resposta_invalida').map((x) => x.duracaoMs);
  const comUsage = c.filter((x) => x.usage);
  const entrada = media(comUsage.map((x) => x.usage.prompt_tokens ?? 0));
  const saida = media(comUsage.map((x) => x.usage.completion_tokens ?? 0));
  const raciocinio = media(comUsage.map((x) => x.usage.completion_tokens_details?.reasoning_tokens ?? 0));
  const preco = PRECOS.modelos[res.modelo.nome];
  const custoMil = preco && entrada !== null ? ((entrada * preco.entrada + saida * preco.saida) / 1e6) * 1000 : null;

  // Casos em que as repetições não deram a mesma resposta.
  const porCaso = new Map();
  for (const x of c) {
    const chaveResp = x.status === 'ok' ? x.categoria : x.status;
    if (!porCaso.has(x.caso)) porCaso.set(x.caso, new Set());
    porCaso.get(x.caso).add(chaveResp);
  }
  const instaveis = [...porCaso].filter(([, s]) => s.size > 1).map(([id]) => id);

  return {
    total: c.length,
    acertos: c.filter(acertou).length,
    acertosCategoria: comCategoria.filter(acertou).length, totalCategoria: comCategoria.length,
    acertosSem: semCategoria.filter(acertou).length, totalSem: semCategoria.length,
    invalidas: c.filter((x) => x.status === 'resposta_invalida').length,
    timeouts: c.filter((x) => x.status === 'timeout').length,
    erros: c.filter((x) => x.status === 'erro_http').length,
    mediana: percentil(latencias, 50), p95: percentil(latencias, 95), max: latencias.length ? Math.max(...latencias) : null,
    entrada, saida, raciocinio, custoMil, instaveis,
    erradas: c.filter((x) => !acertou(x)),
  };
}

const fmt = (v, casas = 0) => (v === null || v === undefined ? '—' : Number(v).toFixed(casas));
const pct = (a, b) => (b ? `${a}/${b} (${Math.round((a / b) * 100)}%)` : '—');
const esforcoTxt = (e) => e ?? 'não enviado';
const celula = (t) => String(t ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ');

function montarRelatorio(resultados, data) {
  const linhas = [];
  linhas.push(`# Avaliação dos modelos — sugestão de categoria (${data})`, '');
  linhas.push('ORB-87. Gerado por `ia/avaliar-modelos.mjs` com os relatos fictícios de `docs/ia/casos-categoria.json`.', '');
  linhas.push(`- Casos: ${casosDaRodada.length} (${casosDaRodada.filter((x) => x.esperado === SEM_CATEGORIA).length} esperam \`a_classificar\`)`);
  linhas.push(`- Repetições: ${repeticoes}`);
  linhas.push(`- Timeout por chamada: ${timeoutMs} ms`);
  linhas.push(`- temperature pedida: ${TEMPERATURA}`);
  linhas.push(`- Formato: \`json_schema\` strict, com enum dos 13 slugs + \`a_classificar\``);
  linhas.push(`- Preços (US$ por 1M de tokens, Standard) conferidos em ${PRECOS.conferidoEm}: ${PRECOS.fonte}`, '');

  linhas.push('## Parâmetros por modelo', '');
  linhas.push('| Modelo | reasoning_effort pedido | Enviado no fim | temperature enviada no fim | Recusas | Chamadas feitas |');
  linhas.push('| -- | -- | -- | -- | -- | -- |');
  for (const r of resultados) {
    const recusas = r.recusas.length ? r.recusas.map((x) => `${x.param}: ${celula(x.mensagem)}`).join('<br>') : 'nenhuma';
    linhas.push(`| ${r.modelo.nome} | ${esforcoTxt(r.modelo.esforco)} | ${esforcoTxt(r.configFinal.esforco)} | ${r.configFinal.temperatura ?? 'não enviada'} | ${recusas} | ${r.chamadasFeitas} |`);
  }
  const excluidos = resultados.filter((r) => r.excluido);
  if (excluidos.length) {
    linhas.push('', '**Fora da comparação:**', '');
    for (const r of excluidos) linhas.push(`- ${r.modelo.nome}: ${celula(r.excluido)}`);
  }

  linhas.push('', '## Resumo', '');
  linhas.push('| Modelo | Acertos (total) | Com categoria | `a_classificar` | Inválidas | Timeouts | Erros | Latência mediana / p95 / máx (ms) | Tokens entrada / saída (raciocínio) | US$ por 1.000 chamadas | Casos instáveis |');
  linhas.push('| -- | -- | -- | -- | -- | -- | -- | -- | -- | -- | -- |');
  for (const r of resultados) {
    const s = r.resumo;
    linhas.push(`| ${r.modelo.nome} | ${pct(s.acertos, s.total)} | ${pct(s.acertosCategoria, s.totalCategoria)} | ${pct(s.acertosSem, s.totalSem)} | ${s.invalidas} | ${s.timeouts} | ${s.erros} | ${fmt(s.mediana)} / ${fmt(s.p95)} / ${fmt(s.max)} | ${fmt(s.entrada)} / ${fmt(s.saida)} (${fmt(s.raciocinio)}) | ${s.custoMil === null ? '—' : `$${s.custoMil.toFixed(4)}`} | ${s.instaveis.length ? s.instaveis.join(', ') : 'nenhum'} |`);
  }
  linhas.push('', 'Latência só das chamadas que tiveram resposta HTTP 200. Custo sem desconto de cache. "Casos instáveis" são casos em que as repetições deram respostas diferentes.');

  linhas.push('', '## Casos errados por modelo', '');
  for (const r of resultados) {
    linhas.push(`### ${r.modelo.nome}`, '');
    if (!r.resumo.erradas.length) {
      linhas.push(r.chamadas.length ? 'Nenhum.' : 'Sem chamadas válidas.', '');
      continue;
    }
    linhas.push('| Caso | Rep. | Esperado | Recebido | Motivo / detalhe |', '| -- | -- | -- | -- | -- |');
    for (const x of r.resumo.erradas) {
      const recebido = x.status === 'ok' ? x.categoria : x.status;
      linhas.push(`| ${x.caso} | ${x.rep} | ${x.esperado} | ${recebido} | ${celula(x.motivo ?? x.detalhe)} |`);
    }
    linhas.push('');
  }
  return linhas.join('\n');
}

const totalPrevisto = casosDaRodada.length * modelos.length * repeticoes;
console.error(`Modelos: ${modelos.map((m) => `${m.nome} (reasoning_effort: ${esforcoTxt(m.esforco)})`).join(', ')}`);
console.error(`Chamadas previstas: ${casosDaRodada.length} casos × ${modelos.length} modelos × ${repeticoes} repetições = ${totalPrevisto} (mais 1 por parâmetro recusado). Timeout: ${timeoutMs} ms.`);

const resultados = [];
for (const modelo of modelos) {
  const r = await avaliarModelo(modelo);
  r.resumo = resumir(r);
  resultados.push(r);
}

if (sondar) {
  for (const r of resultados) {
    const x = r.chamadas[0];
    console.log(`\n${r.modelo.nome}`);
    console.log(`  reasoning_effort: pedido ${esforcoTxt(r.modelo.esforco)}, enviado no fim ${esforcoTxt(r.configFinal.esforco)}`);
    console.log(`  temperature: enviada no fim ${r.configFinal.temperatura ?? 'não'}`);
    for (const rec of r.recusas) console.log(`  recusou ${rec.param}: ${rec.mensagem}`);
    if (r.excluido) console.log(`  fora da comparação: ${r.excluido}`);
    if (x) console.log(`  resultado: ${x.status} ${x.categoria ?? x.detalhe ?? ''} (esperado ${x.esperado}), ${x.duracaoMs} ms, tokens ${x.usage?.prompt_tokens ?? '—'}/${x.usage?.completion_tokens ?? '—'}`);
    console.log(`  chamadas feitas: ${r.chamadasFeitas}`);
  }
} else {
  const data = new Date().toISOString().slice(0, 10);
  mkdirSync(PASTA_RESULTADOS, { recursive: true });
  let nome = `${data}-categoria.md`;
  for (let n = 2; existsSync(new URL(nome, PASTA_RESULTADOS)); n++) nome = `${data}-categoria-${n}.md`;
  const relatorio = montarRelatorio(resultados, data);
  writeFileSync(new URL(nome, PASTA_RESULTADOS), `${relatorio}\n`);
  console.log(relatorio);
  console.error(`\nRelatório salvo em docs/ia/resultados/${nome}`);
}
console.error(`Chamadas feitas: ${resultados.reduce((s, r) => s + r.chamadasFeitas, 0)}`);
