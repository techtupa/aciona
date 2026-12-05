// ORB-89, parte 3: conferências pela API de cada passo do roteiro na tela do síndico
// (docs/ia/evidencias/2026-12-03-orb-89-tela.md). Só lê, com as contas fictícias do seed;
// a exceção é o comando "aurora", que tenta um PATCH que deve ser recusado.
//
// Uso (Supabase local e a API já rodando, com o log dela salvo num arquivo):
//   node --env-file=api/.env api/conferir-tela-classificacao.mjs <comando> [números] [--log=arquivo] [--api=url]
//
// Comandos:
//   morador AC-0001 ...   estado de cada número na fila do morador do Vista (não dispara o lote do ORB-98)
//   sindico AC-0001 ...   estado de cada número na fila do síndico do Vista. Busca da página 2 em diante e só
//                         depois na 1, porque a página 1 com a IA ligada dispara o lote (use quando não houver pendentes)
//   aurora AC-0001 ...    a fila do síndico do Aurora não traz os números do Vista, e o PATCH dele neles dá 404
//   log                   linhas de telemetria da sugestão e avisos de IA desligada no log da API
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const {
  SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY,
  TESTE_EMAIL, TESTE_SENHA, TESTE_EMAIL_SINDICO, TESTE_SENHA_SINDICO, TESTE_EMAIL_AURORA, TESTE_SENHA_AURORA,
} = process.env;

const opcoes = Object.fromEntries(process.argv.slice(2).filter((a) => a.startsWith('--')).map((a) => a.slice(2).split('=')));
const [comando, ...numeros] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const API = opcoes.api ?? 'http://127.0.0.1:3000';

async function entrar(email, senha) {
  assert.ok(email && senha, 'Preencha no api/.env as variáveis de e-mail e senha de teste (veja o api/.env.example).');
  const login = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { apikey: SUPABASE_PUBLISHABLE_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: senha }),
    signal: AbortSignal.timeout(10000),
  });
  const sessao = await login.json();
  assert.equal(login.status, 200, `Login de ${email} falhou.`);
  return sessao.access_token;
}

async function pedir(caminho, token, init = {}) {
  const resposta = await fetch(`${API}${caminho}`, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, ...(init.body ? { 'Content-Type': 'application/json' } : {}) },
    signal: AbortSignal.timeout(15000),
  });
  return { status: resposta.status, corpo: await resposta.json().catch(() => null) };
}

async function condominio(token, nome) {
  const { corpo } = await pedir('/meus-condominios', token);
  const achado = corpo?.condominios?.find((c) => c.nome === nome);
  assert.ok(achado, `A conta não tem vínculo com o ${nome}.`);
  return achado.id;
}

// Percorre as páginas na ordem pedida (100 itens por página) até achar todos os números.
async function procurar(token, condominioId, procurados, ordemPaginas) {
  const achados = new Map();
  const primeira = await pedir(`/ocorrencias?condominio_id=${condominioId}&pagina=${ordemPaginas[0]}&por_pagina=100`, token);
  assert.equal(primeira.status, 200, `Fila respondeu ${primeira.status}.`);
  const total = Math.max(1, Math.ceil(primeira.corpo.total / 100));
  const paginas = [ordemPaginas[0], ...ordemPaginas.slice(1).filter((p) => p <= total)];
  for (const pagina of paginas) {
    const r = pagina === ordemPaginas[0] ? primeira : await pedir(`/ocorrencias?condominio_id=${condominioId}&pagina=${pagina}&por_pagina=100`, token);
    for (const item of r.corpo.ocorrencias) if (procurados.includes(item.numero)) achados.set(item.numero, item);
    if (achados.size === procurados.length) break;
  }
  return { achados, total: primeira.corpo.total };
}

const descrever = (item) => {
  if (!item) return 'não aparece na fila';
  const c = item.classificacao;
  const sugestao = c.sugestao ? ` | sugestão: ${c.sugestao.slug} ("${c.sugestao.motivo}")` : ' | sugestão: null';
  const categoria = c.categoria ? ` | categoria: ${c.categoria.slug}` : '';
  return `${c.estado}${sugestao}${categoria}`;
};

function lerLog() {
  assert.ok(opcoes.log, 'Informe --log=<arquivo> com a saída da API.');
  return readFileSync(opcoes.log, 'utf8').split('\n');
}
const telemetria = (linhas) => linhas.flatMap((l) => {
  try {
    const j = JSON.parse(l);
    return j.evento === 'sugestao_categoria' ? [j] : [];
  } catch {
    return [];
  }
});

if (comando === 'morador' || comando === 'sindico') {
  const token = comando === 'morador'
    ? await entrar(TESTE_EMAIL, TESTE_SENHA)
    : await entrar(TESTE_EMAIL_SINDICO, TESTE_SENHA_SINDICO);
  const vista = await condominio(token, 'Vista');
  const ordem = comando === 'morador' ? [1, 2, 3, 4, 5] : [2, 3, 4, 5, 1];
  const { achados } = await procurar(token, vista, numeros, ordem);
  for (const numero of numeros) console.log(`${numero}: ${descrever(achados.get(numero))}`);
  if (opcoes.log) {
    const linhas = telemetria(lerLog());
    for (const numero of numeros) {
      const doNumero = linhas.filter((l) => l.numero === numero);
      console.log(`${numero}: ${doNumero.length} chamada(s) à IA no log${doNumero.map((l) => ` [${l.resultado}${l.origem ? `, ${l.origem}` : ''}]`).join('')}`);
    }
  }
} else if (comando === 'aurora') {
  const token = await entrar(TESTE_EMAIL_AURORA, TESTE_SENHA_AURORA);
  const aurora = await condominio(token, 'Aurora');
  const { condominios } = (await pedir('/meus-condominios', token)).corpo;
  console.log(`Condomínios do síndico do Aurora: ${condominios.map((c) => `${c.nome} (${c.papel})`).join(', ')}`);
  const { achados, total } = await procurar(token, aurora, numeros, [1, 2, 3, 4, 5]);
  console.log(`Fila do Aurora: ${total} ocorrência(s); números do Vista encontrados: ${achados.size}`);
  for (const numero of numeros) {
    const r = await pedir(`/ocorrencias/${encodeURIComponent(numero)}/categoria`, token, { method: 'PATCH', body: JSON.stringify({ categoria: 'outros' }) });
    console.log(`PATCH do Aurora em ${numero}: ${r.status} ${JSON.stringify(r.corpo)}`);
  }
} else if (comando === 'log') {
  const linhas = lerLog();
  for (const l of telemetria(linhas)) console.log(JSON.stringify(l));
  console.log(`Avisos de IA desligada: ${linhas.filter((l) => l.startsWith('IA desligada')).length}`);
} else {
  console.error('Comandos: morador | sindico | aurora | log. Veja o cabeçalho do arquivo.');
  process.exit(1);
}
