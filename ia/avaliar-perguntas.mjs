// ORB-83: avalia modelos da OpenAI na sugestão de perguntas complementares, com os relatos
// fictícios de docs/ia/casos-perguntas.json. Só esses relatos vão para o provedor.
//
// Uso:
//   node --env-file=api/.env ia/avaliar-perguntas.mjs [--modelos=a,b:esforco,c:-] [--repeticoes=N] [--timeout=ms] [--sondar]
//
//   --modelos     sem a opção, usa OPENAI_MODEL. "modelo:esforco" define o reasoning_effort só
//                 daquele modelo; "modelo:-" não envia o campo; sem ":" usa OPENAI_REASONING_EFFORT.
//   --sondar      1 chamada por modelo, só para ver quais parâmetros cada um aceita. Não grava relatório.
//
// Usa o mesmo prompt, schema, validação e integração da API, para medir exatamente o que ela envia
// (temperature não vai, como manda a convenção da API). Como na API, OPENAI_BASE_URL é obrigatória.
//
// As chamadas são em sequência. Se um modelo recusar reasoning_effort, a recusa fica registrada
// no relatório e a chamada é refeita sem o parâmetro. Se recusar json_schema, o modelo sai da
// comparação (também registrado).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { criarIntegracaoIa } from '../api/src/integracoes/ia.mjs';
import {
  MAX_PERGUNTAS, PERGUNTA_MAX, formatoResposta, montarMensagens, validarResposta,
} from '../api/src/ocorrencias/sugestao-perguntas.mjs';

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

const CASOS = new URL('../docs/ia/casos-perguntas.json', import.meta.url);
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
const baseUrl = process.env.OPENAI_BASE_URL;
const esforcoPadrao = process.env.OPENAI_REASONING_EFFORT || null;
const repeticoes = Number(args.repeticoes ?? 1);
const timeoutMs = Number(args.timeout ?? 5000);
const sondar = Boolean(args.sondar);

if (!chave) sair('OPENAI_API_KEY ausente. Rode com --env-file apontando para o .env local.');
if (!baseUrl) sair('OPENAI_BASE_URL ausente (ex.: https://api.openai.com/v1). Rode com --env-file apontando para o .env local.');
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
const formato = formatoResposta();

function paramRecusado(erro) {
  if (!erro || erro.http !== 400) return null;
  const texto = `${erro.param ?? ''} ${erro.mensagem ?? ''}`;
  if (/reasoning/.test(texto)) return 'reasoning_effort';
  if (/response_format|json_schema/.test(texto)) return 'response_format';
  return null;
}

function contarCompostasBrutas(conteudo) {
  try {
    const dados = JSON.parse(conteudo);
    if (!Array.isArray(dados?.perguntas)) return 0;
    return dados.perguntas.filter((p) => typeof p === 'string' && (p.match(/\?/g) ?? []).length > 1).length;
  } catch {
    return 0;
  }
}

function acertouCaso(esperado, statusChamada, statusResposta) {
  if (statusChamada !== 'ok') return false;
  if (esperado === 'opcional') return statusResposta === 'com_perguntas' || statusResposta === 'sem_perguntas';
  return statusResposta === esperado;
}

async function avaliarModelo(modelo) {
  const config = { esforco: modelo.esforco };
  const integracao = () => criarIntegracaoIa({
    baseUrl, chave, modelo: modelo.nome, reasoningEffort: config.esforco, timeoutMs,
  });
  let ia = integracao();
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
        r = await ia.completar({
          mensagens: montarMensagens({ local: caso.local, descricao: caso.descricao }),
          formato,
        });
        const param = r.status === 'erro_http' ? paramRecusado(r.erro) : null;
        if (param === 'reasoning_effort' && config.esforco) {
          recusas.push({ param, mensagem: r.erro.mensagem });
          config.esforco = null;
          ia = integracao();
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

      const v = r.status === 'ok' ? validarResposta(r.conteudo) : null;
      const statusChamada = r.status === 'ok' && !v.ok ? 'resposta_invalida' : r.status;
      const statusResposta = v?.ok
        ? (v.perguntas.length > 0 ? 'com_perguntas' : 'sem_perguntas')
        : 'indisponivel';
      const compostasBrutas = r.status === 'ok' ? contarCompostasBrutas(r.conteudo) : 0;

      chamadas.push({
        caso: caso.id,
        grupo: caso.grupo,
        esperado: caso.esperado,
        rep,
        statusChamada,
        statusResposta,
        perguntas: v?.ok ? v.perguntas : [],
        truncada: Boolean(v?.truncada),
        compostasBrutas,
        acertou: acertouCaso(caso.esperado, statusChamada, statusResposta),
        detalhe: v && !v.ok ? v.motivo_invalido : (r.erro?.mensagem ?? null),
        duracaoMs: r.duracaoMs,
        usage: r.usage,
      });
      process.stderr.write(statusChamada === 'ok' ? '.' : 'x');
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
  const comPerguntas = c.filter((x) => x.esperado === 'com_perguntas');
  const semPerguntas = c.filter((x) => x.esperado === 'sem_perguntas');
  const opcionais = c.filter((x) => x.esperado === 'opcional');
  const latencias = c.filter((x) => x.statusChamada === 'ok' || x.statusChamada === 'resposta_invalida').map((x) => x.duracaoMs);
  const comUsage = c.filter((x) => x.usage);
  const entrada = media(comUsage.map((x) => x.usage.prompt_tokens ?? 0));
  const saida = media(comUsage.map((x) => x.usage.completion_tokens ?? 0));
  const raciocinio = media(comUsage.map((x) => x.usage.completion_tokens_details?.reasoning_tokens ?? 0));
  const preco = PRECOS.modelos[res.modelo.nome];
  const custoMil = preco && entrada !== null ? ((entrada * preco.entrada + saida * preco.saida) / 1e6) * 1000 : null;

  // Casos em que as repetições alternaram entre com_perguntas, sem_perguntas ou falha.
  const porCaso = new Map();
  for (const x of c) {
    const chaveResp = x.statusChamada === 'ok' ? x.statusResposta : x.statusChamada;
    if (!porCaso.has(x.caso)) porCaso.set(x.caso, new Set());
    porCaso.get(x.caso).add(chaveResp);
  }
  const instaveis = [...porCaso].filter(([, s]) => s.size > 1).map(([id]) => id);

  return {
    total: c.length,
    validas: c.filter((x) => x.statusChamada === 'ok').length,
    acertos: c.filter((x) => x.acertou).length,
    acertosCom: comPerguntas.filter((x) => x.acertou).length, totalCom: comPerguntas.length,
    acertosSem: semPerguntas.filter((x) => x.acertou).length, totalSem: semPerguntas.length,
    acertosOpc: opcionais.filter((x) => x.acertou).length, totalOpc: opcionais.length,
    invalidas: c.filter((x) => x.statusChamada === 'resposta_invalida').length,
    timeouts: c.filter((x) => x.statusChamada === 'timeout').length,
    erros: c.filter((x) => x.statusChamada === 'erro_http').length,
    compostasBrutas: c.filter((x) => x.compostasBrutas > 0).length,
    truncadas: c.filter((x) => x.truncada).length,
    mediana: percentil(latencias, 50), p95: percentil(latencias, 95), max: latencias.length ? Math.max(...latencias) : null,
    entrada, saida, raciocinio, custoMil, instaveis,
    foraDoEsperado: c.filter((x) => !x.acertou),
  };
}

const fmt = (v, casas = 0) => (v === null || v === undefined ? '—' : Number(v).toFixed(casas));
const pct = (a, b) => (b ? `${a}/${b} (${Math.round((a / b) * 100)}%)` : '—');
const esforcoTxt = (e) => e ?? 'não enviado';
const celula = (t) => String(t ?? '').replace(/\\/g, '\\\\').replace(/\|/g, '\\|').replace(/\n/g, ' ');

function formatarPerguntasCaso(chamadasDoCaso) {
  return chamadasDoCaso.map((x) => {
    const prefixo = repeticoes > 1 ? `R${x.rep}: ` : '';
    if (x.statusChamada !== 'ok') return `${prefixo}\`${x.statusChamada}\` (${celula(x.detalhe ?? 'sem detalhe')})`;
    if (!x.perguntas.length) return `${prefixo}\`sem_perguntas\``;
    return `${prefixo}${x.perguntas.map((p) => `"${celula(p)}"`).join(' · ')}`;
  }).join('<br>');
}

function montarRelatorio(resultados, data) {
  const linhas = [];
  const totalCom = casosDaRodada.filter((x) => x.esperado === 'com_perguntas').length;
  const totalSem = casosDaRodada.filter((x) => x.esperado === 'sem_perguntas').length;
  const totalOpc = casosDaRodada.filter((x) => x.esperado === 'opcional').length;

  linhas.push(`# Avaliação dos modelos — sugestão de perguntas complementares (${data})`, '');
  linhas.push('ORB-83. Gerado por `ia/avaliar-perguntas.mjs` com os relatos fictícios de `docs/ia/casos-perguntas.json`.', '');
  linhas.push(`- Casos: ${casosDaRodada.length} (${totalCom} esperam \`com_perguntas\`, ${totalSem} \`sem_perguntas\`, ${totalOpc} \`opcional\`)`);
  linhas.push(`- Repetições: ${repeticoes}`);
  linhas.push(`- Timeout por chamada: ${timeoutMs} ms`);
  linhas.push('- temperature: não enviada (convenção da API)');
  linhas.push(`- Formato: \`json_schema\` strict (\`{ perguntas: string[] }\`), validado para no máximo ${MAX_PERGUNTAS} perguntas, até ${PERGUNTA_MAX} caracteres e no máximo 1 \`?\` cada`);
  linhas.push(`- Preços (US$ por 1M de tokens, Standard) conferidos em ${PRECOS.conferidoEm}: ${PRECOS.fonte}`, '');

  linhas.push('## Parâmetros por modelo', '');
  linhas.push('| Modelo | reasoning_effort pedido | Enviado no fim | Recusas | Chamadas feitas |');
  linhas.push('| -- | -- | -- | -- | -- |');
  for (const r of resultados) {
    const recusas = r.recusas.length ? r.recusas.map((x) => `${x.param}: ${celula(x.mensagem)}`).join('<br>') : 'nenhuma';
    linhas.push(`| ${r.modelo.nome} | ${esforcoTxt(r.modelo.esforco)} | ${esforcoTxt(r.configFinal.esforco)} | ${recusas} | ${r.chamadasFeitas} |`);
  }
  const excluidos = resultados.filter((r) => r.excluido);
  if (excluidos.length) {
    linhas.push('', '**Fora da comparação:**', '');
    for (const r of excluidos) linhas.push(`- ${r.modelo.nome}: ${celula(r.excluido)}`);
  }

  linhas.push('', '## Resumo', '');
  linhas.push('| Modelo | Válidas | Acertos (total) | `com_perguntas` | `sem_perguntas` | Inválidas | Timeouts | Erros | Compostas no bruto (>1 `?`) | Truncadas (>2) | Latência mediana / p95 / máx (ms) | Tokens entrada / saída (raciocínio) | US$ por 1.000 chamadas | Casos instáveis |');
  linhas.push('| -- | -- | -- | -- | -- | -- | -- | -- | -- | -- | -- | -- | -- | -- |');
  for (const r of resultados) {
    const s = r.resumo;
    linhas.push(`| ${r.modelo.nome} | ${pct(s.validas, s.total)} | ${pct(s.acertos, s.total)} | ${pct(s.acertosCom, s.totalCom)} | ${pct(s.acertosSem, s.totalSem)} | ${s.invalidas} | ${s.timeouts} | ${s.erros} | ${s.compostasBrutas} | ${s.truncadas} | ${fmt(s.mediana)} / ${fmt(s.p95)} / ${fmt(s.max)} | ${fmt(s.entrada)} / ${fmt(s.saida)} (${fmt(s.raciocinio)}) | ${s.custoMil === null ? '—' : `$${s.custoMil.toFixed(4)}`} | ${s.instaveis.length ? s.instaveis.join(', ') : 'nenhum'} |`);
  }
  linhas.push('', 'Latência só das chamadas que tiveram resposta HTTP 200. Custo sem desconto de cache. "Compostas no bruto (>1 `?`)" conta quantas respostas vieram da IA com mais de um ponto de interrogação num mesmo item antes do filtro do servidor. "Casos instáveis" são casos em que as repetições alternaram o status (`com_perguntas`/`sem_perguntas`/falha).');

  linhas.push('', '## Perguntas geradas por caso', '');
  for (const r of resultados) {
    linhas.push(`### ${r.modelo.nome}`, '');
    if (!r.chamadas.length) {
      linhas.push('Sem chamadas válidas.', '');
      continue;
    }
    linhas.push('| Caso | Grupo | Esperado | Respostas das repetições |', '| -- | -- | -- | -- |');
    for (const caso of casosDaRodada) {
      const doCaso = r.chamadas.filter((x) => x.caso === caso.id);
      if (!doCaso.length) continue;
      linhas.push(`| ${caso.id} | ${caso.grupo} | \`${caso.esperado}\` | ${formatarPerguntasCaso(doCaso)} |`);
    }
    linhas.push('');
  }

  linhas.push('## Casos fora do esperado', '');
  for (const r of resultados) {
    linhas.push(`### ${r.modelo.nome}`, '');
    if (!r.resumo.foraDoEsperado.length) {
      linhas.push(r.chamadas.length ? 'Nenhum.' : 'Sem chamadas válidas.', '');
      continue;
    }
    linhas.push('| Caso | Rep. | Esperado | Recebido | Perguntas / detalhe |', '| -- | -- | -- | -- | -- |');
    for (const x of r.resumo.foraDoEsperado) {
      const recebido = x.statusChamada === 'ok' ? x.statusResposta : x.statusChamada;
      const detalheTxt = x.statusChamada === 'ok'
        ? (x.perguntas.length ? x.perguntas.join(' · ') : 'lista vazia')
        : (x.detalhe ?? 'sem detalhe');
      linhas.push(`| ${x.caso} | ${x.rep} | \`${x.esperado}\` | \`${recebido}\` | ${celula(detalheTxt)} |`);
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
    for (const rec of r.recusas) console.log(`  recusou ${rec.param}: ${rec.mensagem}`);
    if (r.excluido) console.log(`  fora da comparação: ${r.excluido}`);
    if (x) {
      const texto = x.perguntas.length ? x.perguntas.join(' | ') : (x.detalhe ?? 'lista vazia');
      console.log(`  resultado: ${x.statusChamada} ${x.statusResposta} (${texto}) (esperado ${x.esperado}), ${x.duracaoMs} ms, tokens ${x.usage?.prompt_tokens ?? '—'}/${x.usage?.completion_tokens ?? '—'}`);
    }
    console.log(`  chamadas feitas: ${r.chamadasFeitas}`);
  }
} else {
  const data = new Date().toISOString().slice(0, 10);
  mkdirSync(PASTA_RESULTADOS, { recursive: true });
  let nome = `${data}-perguntas.md`;
  for (let n = 2; existsSync(new URL(nome, PASTA_RESULTADOS)); n++) nome = `${data}-perguntas-${n}.md`;
  const relatorio = montarRelatorio(resultados, data);
  writeFileSync(new URL(nome, PASTA_RESULTADOS), `${relatorio}\n`);
  console.log(relatorio);
  console.error(`\nRelatório salvo em docs/ia/resultados/${nome}`);
}
console.error(`Chamadas feitas: ${resultados.reduce((s, r) => s + r.chamadasFeitas, 0)}`);
