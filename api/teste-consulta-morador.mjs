// Roteiro ponta a ponta do ORB-146 (história ORB-124) contra a API local ou publicada.
// Valida a consulta do morador pelo protocolo (lista e detalhe): campos permitidos, ausência de campos de triagem,
// classificação sem alterar ultima_atualizacao, encaminhamento, conclusão pelo ORB-21, ordenação por última
// atualização, isolamento entre pessoas/condomínios/papéis e, no banco local (via psql com TESTE_DB_URL),
// resolvida sem solução registrada, conta bloqueada e vínculo removido (destrutivos por último, com restauração).
// Termina com código 1 se algum caso falhar.
//
// Por padrão sobe a própria API (server.mjs, numa porta livre), sem IA. Com TESTE_API_URL preenchida, chama a API
// já publicada (útil para a rodada em produção). Em ambiente não local ou sem TESTE_DB_URL, os casos 9, 10 e 11
// (que usam psql) são pulados como NÃO EXECUTADO.
//
// Uso local (Supabase local ligado; a API não precisa estar rodando):
//   TESTE_DB_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres \
//     node --env-file=api/.env api/teste-consulta-morador.mjs
// Uso em produção:
//   TESTE_API_URL=https://api.exemplo.com node --env-file=api/.env.producao api/teste-consulta-morador.mjs
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { fileURLToPath } from 'node:url';

const {
  SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, TESTE_API_URL, TESTE_DB_URL,
  TESTE_EMAIL, TESTE_SENHA, TESTE_EMAIL_SINDICO, TESTE_SENHA_SINDICO,
  TESTE_EMAIL_MORADOR_AURORA, TESTE_SENHA_MORADOR_AURORA,
  TESTE_EMAIL_PRESTADOR, TESTE_SENHA_PRESTADOR,
} = process.env;

assert.ok(SUPABASE_URL && SUPABASE_PUBLISHABLE_KEY, 'Informe SUPABASE_URL e SUPABASE_PUBLISHABLE_KEY.');

const ehLocal = (endereco) => Boolean(endereco) && ['127.0.0.1', 'localhost'].includes(new URL(endereco).hostname);
const supabaseLocal = ehLocal(SUPABASE_URL);
const podeUsarPsql = supabaseLocal && Boolean(TESTE_DB_URL);
if (TESTE_DB_URL) {
  assert.ok(ehLocal(TESTE_DB_URL), 'TESTE_DB_URL precisa ser local.');
}

const condominioId = Number(process.env.TESTE_CONDOMINIO_ID ?? '1');
const condominioAuroraId = Number(process.env.TESTE_CONDOMINIO_AURORA_ID ?? '2');
const SERVIDOR = fileURLToPath(new URL('./server.mjs', import.meta.url));
// A API sobe sem nenhuma variável OPENAI_*: ao abrir a fila, o lote chamaria a IA.
const SEM_IA = Object.fromEntries(Object.entries(process.env).filter(([nome]) => !nome.startsWith('OPENAI_')));

const emailMoradorAurora = TESTE_EMAIL_MORADOR_AURORA || (supabaseLocal ? 'morador.aurora@teste.local' : '');
const senhaMoradorAurora = TESTE_SENHA_MORADOR_AURORA || (supabaseLocal ? TESTE_SENHA : '');
const emailPrestador = TESTE_EMAIL_PRESTADOR || (supabaseLocal ? 'prestador.ativo@teste.local' : '');
const senhaPrestador = TESTE_SENHA_PRESTADOR || (supabaseLocal ? TESTE_SENHA : '');

// Contas do supabase/seed.sql (usadas apenas nos casos locais via psql)
const MARINA_ID = '00000000-0000-0000-0000-0000000000a1';

// ---------- API local (processo filho) ou API publicada ----------

async function portaLivre() {
  const sonda = createServer().listen(0, '127.0.0.1');
  await once(sonda, 'listening');
  const { port } = sonda.address();
  sonda.close();
  await once(sonda, 'close');
  return port;
}

async function conectarApi() {
  if (TESTE_API_URL) {
    const base = TESTE_API_URL.replace(/\/$/, '');
    return {
      origem: base,
      pedir: (caminho, { method = 'GET', token, corpo } = {}) => fetch(`${base}${caminho}`, {
        method,
        headers: {
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...(corpo !== undefined ? { 'Content-Type': 'application/json' } : {}),
        },
        body: corpo !== undefined ? JSON.stringify(corpo) : undefined,
        signal: AbortSignal.timeout(20000),
      }),
      encerrar: () => {},
    };
  }

  const porta = await portaLivre();
  const processo = spawn(process.execPath, [SERVIDOR], {
    env: { ...SEM_IA, PORT: String(porta) },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  process.on('exit', () => processo.kill());
  let saida = '';
  const ler = (texto) => { saida += texto; };
  processo.stdout.setEncoding('utf8').on('data', ler);
  processo.stderr.setEncoding('utf8').on('data', ler);

  await new Promise((resolve, reject) => {
    const prazo = setTimeout(() => reject(new Error('A API não subiu em 10 s.')), 10000);
    const conferir = setInterval(() => {
      if (saida.includes(`listening on port ${porta}`)) {
        clearTimeout(prazo);
        clearInterval(conferir);
        resolve();
      }
    }, 50);
    processo.once('exit', (codigo) => {
      clearTimeout(prazo);
      clearInterval(conferir);
      reject(new Error(`A API encerrou ao subir (código ${codigo}).`));
    });
  });

  return {
    origem: `http://127.0.0.1:${porta} (server.mjs local)`,
    pedir: (caminho, { method = 'GET', token, corpo } = {}) => fetch(`http://127.0.0.1:${porta}${caminho}`, {
      method,
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(corpo !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: corpo !== undefined ? JSON.stringify(corpo) : undefined,
      signal: AbortSignal.timeout(20000),
    }),
    encerrar: () => processo.kill(),
  };
}

// ---------- psql local (com fallback para o contêiner do Supabase) ----------

let modoPsql;
function descobrirPsql() {
  if (modoPsql) return modoPsql;
  try {
    execFileSync('psql', ['--version'], { stdio: 'pipe' });
    modoPsql = { tipo: 'local' };
    return modoPsql;
  } catch {
    const config = readFileSync(fileURLToPath(new URL('../supabase/config.toml', import.meta.url)), 'utf8');
    const projeto = config.match(/^project_id\s*=\s*"([^"]+)"/m)?.[1];
    assert.ok(projeto, 'Não encontrei psql no PATH nem project_id em supabase/config.toml.');
    modoPsql = { tipo: 'docker', conteiner: `supabase_db_${projeto}` };
    return modoPsql;
  }
}

function sql(comando) {
  const modo = descobrirPsql();
  if (modo.tipo === 'local') {
    return execFileSync('psql', ['-d', TESTE_DB_URL, '-XAtqc', comando], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  }
  return execFileSync('docker', ['exec', modo.conteiner, 'psql', '-U', 'postgres', '-d', 'postgres', '-XAtqc', comando], {
    encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();
}

// ---------- Apoio ----------

async function entrar(email, senha) {
  assert.ok(email && senha, 'Preencha as variáveis de e-mail e senha de teste (veja api/.env.example).');
  const login = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { apikey: SUPABASE_PUBLISHABLE_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: senha }),
    signal: AbortSignal.timeout(10000),
  });
  const sessao = await login.json();
  assert.equal(login.status, 200, `Login de ${email} falhou: ${sessao.msg ?? sessao.error_description ?? 'sem detalhe'}`);
  return sessao.access_token;
}

async function json(resposta) {
  return { status: resposta.status, corpo: await resposta.json().catch(() => null) };
}

let passaram = 0;
let falharam = 0;
let naoExecutados = 0;

async function caso(nome, verificar) {
  try {
    const info = await verificar();
    passaram += 1;
    console.log(`PASSOU         ${nome}${info ? ` (${info})` : ''}`);
  } catch (erro) {
    falharam += 1;
    console.error(`FALHOU         ${nome} — ${erro.message.replaceAll('\n', ' | ')}`);
  }
}

function pular(nome, motivo) {
  naoExecutados += 1;
  console.log(`NÃO EXECUTADO  ${nome} (${motivo})`);
}

// ---------- Roteiro ----------

console.log(`Roteiro ORB-146 — ${new Date().toISOString()}`);
const api = await conectarApi();
console.log(`API: ${api.origem} | Supabase: ${SUPABASE_URL} | Vista: ${condominioId} | Aurora: ${condominioAuroraId}\n`);

const tokens = {};
const protocolos = [];

const pedir = async (caminho, opcoes = {}) => json(await api.pedir(caminho, opcoes));

async function registrar(token, descricao, local = 'Hall do bloco A') {
  const { status, corpo } = await pedir('/ocorrencias', {
    method: 'POST',
    token,
    corpo: {
      condominio_id: condominioId,
      local,
      descricao: `Teste ORB-146: ${descricao}`,
      id_solicitacao: randomUUID(),
    },
  });
  assert.equal(status, 201, `POST /ocorrencias deveria responder 201 (veio ${status}).`);
  protocolos.push(corpo.numero);
  return corpo.numero;
}

async function listarMorador(token, idCondominio = condominioId) {
  return pedir(`/ocorrencias?condominio_id=${idCondominio}`, { token });
}

async function detalhe(numero, token) {
  return pedir(`/ocorrencias/${numero}`, { token });
}

const CAMPOS_INTERNOS_LISTA = ['categoria', 'classificacao', 'prioridade', 'origem', 'responsavel', 'id'];
const CAMPOS_INTERNOS_DETALHE = ['descricao', 'complementos', 'registrado_por', 'historico'];
const NAO_ENCONTRADA = { error: 'nao_encontrada', mensagem: 'Ocorrência não encontrada.' };
const SEM_ACESSO = { error: 'sem_acesso', mensagem: 'Sua conta não tem acesso a este condomínio.' };

await caso('0. logins e estado de partida', async () => {
  tokens.morador = await entrar(TESTE_EMAIL, TESTE_SENHA);
  tokens.sindico = await entrar(TESTE_EMAIL_SINDICO, TESTE_SENHA_SINDICO);
  const listaVista = await listarMorador(tokens.morador, condominioId);
  assert.equal(listaVista.status, 200);
  assert.equal(listaVista.corpo.papel, 'morador');

  const resumo = [`Vista total inicial=${listaVista.corpo.total}`];
  if (emailMoradorAurora && senhaMoradorAurora) {
    tokens.moradorAurora = await entrar(emailMoradorAurora, senhaMoradorAurora);
    const listaAurora = await listarMorador(tokens.moradorAurora, condominioAuroraId);
    assert.equal(listaAurora.status, 200);
    assert.equal(listaAurora.corpo.papel, 'morador');
    resumo.push(`Aurora total inicial=${listaAurora.corpo.total}`);
  } else {
    resumo.push('moradora do Aurora não configurada');
  }
  if (emailPrestador && senhaPrestador) {
    tokens.prestador = await entrar(emailPrestador, senhaPrestador);
  } else {
    resumo.push('prestador ativo não configurado');
  }
  return resumo.join(', ');
});

let relatoPrincipal;
let ultimaInicial;

await caso('1. Marina registra relato: lista mostra Registrada sem campos internos e detalhe responde 200 (sem 403)', async () => {
  relatoPrincipal = await registrar(tokens.morador, 'lâmpada do hall queimada desde ontem.');
  const lista = await listarMorador(tokens.morador);
  assert.equal(lista.status, 200);
  const item = lista.corpo.ocorrencias.find((o) => o.numero === relatoPrincipal);
  assert.ok(item, `${relatoPrincipal} deveria aparecer na lista da Marina.`);
  assert.equal(item.status, 'registrada');
  assert.equal(item.ultima_atualizacao, item.criado_em);
  for (const proibido of CAMPOS_INTERNOS_LISTA) {
    assert.equal(Object.hasOwn(item, proibido), false, `Lista do morador não deveria expor "${proibido}".`);
  }

  const det = await detalhe(relatoPrincipal, tokens.morador);
  assert.equal(det.status, 200, `Detalhe próprio deveria responder 200 (veio ${det.status}).`);
  assert.equal(det.corpo.papel, 'morador');
  assert.equal(det.corpo.status, 'registrada');
  assert.equal(det.corpo.conclusao, null);
  assert.equal(det.corpo.ultima_atualizacao, det.corpo.criado_em);
  for (const proibido of [...CAMPOS_INTERNOS_LISTA, ...CAMPOS_INTERNOS_DETALHE]) {
    assert.equal(Object.hasOwn(det.corpo, proibido), false, `Detalhe do morador não deveria expor "${proibido}".`);
  }
  ultimaInicial = item.ultima_atualizacao;
  return relatoPrincipal;
});

await caso('2. síndico classifica a categoria: ultima_atualizacao não muda', async () => {
  const clf = await pedir(`/ocorrencias/${relatoPrincipal}/categoria`, {
    method: 'PATCH',
    token: tokens.sindico,
    corpo: { categoria: 'eletrica' },
  });
  assert.equal(clf.status, 200);
  const lista = await listarMorador(tokens.morador);
  const item = lista.corpo.ocorrencias.find((o) => o.numero === relatoPrincipal);
  const det = await detalhe(relatoPrincipal, tokens.morador);
  assert.equal(item.ultima_atualizacao, ultimaInicial);
  assert.equal(det.corpo.ultima_atualizacao, ultimaInicial);
  return relatoPrincipal;
});

let ultimaAposEncaminhamento;

await caso('3. síndico encaminha (Em atendimento): ultima_atualizacao avança', async () => {
  const enc = await pedir(`/ocorrencias/${relatoPrincipal}/encaminhamento`, {
    method: 'PUT',
    token: tokens.sindico,
    corpo: { acao: 'assumir' },
  });
  assert.equal(enc.status, 200);
  const lista = await listarMorador(tokens.morador);
  const item = lista.corpo.ocorrencias.find((o) => o.numero === relatoPrincipal);
  const det = await detalhe(relatoPrincipal, tokens.morador);
  assert.equal(item.status, 'em_andamento');
  assert.equal(det.corpo.status, 'em_andamento');
  assert.equal(item.ultima_atualizacao, det.corpo.ultima_atualizacao);
  assert.ok(Date.parse(item.ultima_atualizacao) > Date.parse(ultimaInicial), 'ultima_atualizacao deveria avançar.');
  ultimaAposEncaminhamento = item.ultima_atualizacao;
  return relatoPrincipal;
});

let relatoPosterior;

await caso('4. síndico conclui pelo ORB-21: detalhe mostra Resolvida, nota e data sem autor, e ultima_atualizacao igual', async () => {
  // Registra antes da conclusão um segundo relato para conferir a ordenação no caso 5.
  relatoPosterior = await registrar(tokens.morador, 'portão de pedestres fazendo barulho.', 'Portão de pedestres');
  const nota = 'Lâmpada trocada e reator conferido.';
  const conc = await pedir(`/ocorrencias/${relatoPrincipal}/conclusao`, {
    method: 'POST',
    token: tokens.sindico,
    corpo: { nota: `  ${nota}  ` },
  });
  assert.equal(conc.status, 200);
  const det = await detalhe(relatoPrincipal, tokens.morador);
  assert.equal(det.status, 200);
  assert.equal(det.corpo.status, 'resolvida');
  assert.ok(det.corpo.conclusao, 'conclusao deveria estar presente.');
  assert.equal(det.corpo.conclusao.nota, nota);
  assert.equal(typeof det.corpo.conclusao.criado_em, 'string');
  assert.equal(Object.hasOwn(det.corpo.conclusao, 'autor'), false, 'conclusao não deveria expor autor ao morador.');
  assert.equal(det.corpo.ultima_atualizacao, det.corpo.conclusao.criado_em);
  assert.ok(Date.parse(det.corpo.ultima_atualizacao) >= Date.parse(ultimaAposEncaminhamento));
  return relatoPrincipal;
});

await caso('5. ordem da lista: resolvida por último aparece acima de relato registrado depois dela', async () => {
  const lista = await listarMorador(tokens.morador);
  assert.equal(lista.status, 200);
  const idxResolvida = lista.corpo.ocorrencias.findIndex((o) => o.numero === relatoPrincipal);
  const idxPosterior = lista.corpo.ocorrencias.findIndex((o) => o.numero === relatoPosterior);
  assert.ok(idxResolvida >= 0 && idxPosterior >= 0, 'Os dois relatos deveriam estar na primeira página.');
  assert.ok(idxResolvida < idxPosterior, `${relatoPrincipal} (${idxResolvida}) deveria vir acima de ${relatoPosterior} (${idxPosterior}).`);
  return `${relatoPrincipal} (#${idxResolvida + 1}) acima de ${relatoPosterior} (#${idxPosterior + 1})`;
});

await caso('6. acesso — relato registrado pelo síndico do Vista dá 404 para a Marina', async () => {
  const doSindico = await registrar(tokens.sindico, 'câmera da portaria sem imagem.', 'Portaria');
  const det = await detalhe(doSindico, tokens.morador);
  assert.deepEqual(det, { status: 404, corpo: NAO_ENCONTRADA });
  const lista = await listarMorador(tokens.morador);
  assert.equal(lista.corpo.ocorrencias.some((o) => o.numero === doSindico), false);
  return doSindico;
});

if (!tokens.moradorAurora) {
  pular(
    '7. acesso — moradora do Aurora recebe 404 no relato da Marina e 403 na lista do Vista',
    'conta não configurada (informe TESTE_EMAIL_MORADOR_AURORA e TESTE_SENHA_MORADOR_AURORA)',
  );
} else {
  await caso('7. acesso — moradora do Aurora recebe 404 no relato da Marina e 403 na lista do Vista', async () => {
    const det = await detalhe(relatoPrincipal, tokens.moradorAurora);
    const lista = await listarMorador(tokens.moradorAurora, condominioId);
    assert.deepEqual(det, { status: 404, corpo: NAO_ENCONTRADA });
    assert.deepEqual(lista, { status: 403, corpo: SEM_ACESSO });
    return `${relatoPrincipal}: 404 | lista Vista: 403`;
  });
}

if (!tokens.prestador) {
  pular(
    '8. acesso — prestador ativo recebe 404 no relato da Marina e 403 na lista do Vista',
    'conta não configurada (informe TESTE_EMAIL_PRESTADOR e TESTE_SENHA_PRESTADOR)',
  );
} else {
  await caso('8. acesso — prestador ativo recebe 404 no relato da Marina e 403 na lista do Vista', async () => {
    const det = await detalhe(relatoPrincipal, tokens.prestador);
    const lista = await listarMorador(tokens.prestador, condominioId);
    assert.deepEqual(det, { status: 404, corpo: NAO_ENCONTRADA });
    assert.deepEqual(lista, { status: 403, corpo: SEM_ACESSO });
    return `${relatoPrincipal}: 404 | lista Vista: 403`;
  });
}

const MOTIVO_SO_LOCAL = supabaseLocal
  ? 'TESTE_DB_URL não informada'
  : 'ambiente não local (requer psql com TESTE_DB_URL)';

if (!podeUsarPsql) {
  pular('9. resolvida sem solução registrada (psql): conclusao null e ultima_atualizacao igual ao criado_em', MOTIVO_SO_LOCAL);
  pular('10. acesso — conta bloqueada (psql): 403 na lista e 404 no detalhe, com restauração', MOTIVO_SO_LOCAL);
  pular('11. acesso — vínculo removido (psql): 403 na lista e 404 no detalhe, com restauração', MOTIVO_SO_LOCAL);
} else {
  await caso('9. resolvida sem solução registrada (psql): conclusao null e ultima_atualizacao igual ao criado_em', async () => {
    const semSolucao = await registrar(tokens.morador, 'sensor de presença da escada com atraso.', 'Escada do bloco A');
    const idSemSolucao = Number(semSolucao.replace(/^AC-/, ''));
    assert.ok(Number.isInteger(idSemSolucao) && idSemSolucao > 0, `Número inesperado: ${semSolucao}`);
    sql(`UPDATE ocorrencias SET status = 'resolvida' WHERE id = ${idSemSolucao}`);
    const lista = await listarMorador(tokens.morador);
    const item = lista.corpo.ocorrencias.find((o) => o.numero === semSolucao);
    assert.ok(item, `${semSolucao} deveria aparecer na lista.`);
    assert.equal(item.status, 'resolvida');
    assert.equal(item.ultima_atualizacao, item.criado_em);
    const det = await detalhe(semSolucao, tokens.morador);
    assert.equal(det.status, 200);
    assert.equal(det.corpo.status, 'resolvida');
    assert.equal(det.corpo.conclusao, null);
    assert.equal(det.corpo.ultima_atualizacao, det.corpo.criado_em);
    return semSolucao;
  });

  await caso('10. acesso — conta bloqueada (psql): 403 na lista e 404 no detalhe, com restauração', async () => {
    try {
      sql(`UPDATE auth.users SET banned_until = '2999-12-31 00:00:00+00' WHERE id = '${MARINA_ID}'`);
      const lista = await listarMorador(tokens.morador, condominioId);
      const det = await detalhe(relatoPrincipal, tokens.morador);
      assert.deepEqual(lista, { status: 403, corpo: SEM_ACESSO });
      assert.deepEqual(det, { status: 404, corpo: NAO_ENCONTRADA });
    } finally {
      sql(`UPDATE auth.users SET banned_until = NULL WHERE id = '${MARINA_ID}'`);
    }
    const listaDepois = await listarMorador(tokens.morador, condominioId);
    assert.equal(listaDepois.status, 200);
    return 'lista 403, detalhe 404, restaurada';
  });

  await caso('11. acesso — vínculo removido (psql): 403 na lista e 404 no detalhe, com restauração', async () => {
    const areasAntes = sql(
      `SELECT area_id FROM vinculos_areas WHERE usuario_id = '${MARINA_ID}' AND condominio_id = ${condominioId}`,
    ).split('\n').filter(Boolean);
    try {
      sql(`DELETE FROM vinculos WHERE usuario_id = '${MARINA_ID}' AND condominio_id = ${condominioId}`);
      const lista = await listarMorador(tokens.morador, condominioId);
      const det = await detalhe(relatoPrincipal, tokens.morador);
      assert.deepEqual(lista, { status: 403, corpo: SEM_ACESSO });
      assert.deepEqual(det, { status: 404, corpo: NAO_ENCONTRADA });
    } finally {
      sql(`INSERT INTO vinculos (usuario_id, condominio_id, papel) VALUES ('${MARINA_ID}', ${condominioId}, 'morador') ON CONFLICT DO NOTHING`);
      for (const areaId of areasAntes) {
        sql(`INSERT INTO vinculos_areas (usuario_id, condominio_id, area_id) VALUES ('${MARINA_ID}', ${condominioId}, ${Number(areaId)}) ON CONFLICT DO NOTHING`);
      }
    }
    const listaDepois = await listarMorador(tokens.morador, condominioId);
    assert.equal(listaDepois.status, 200);
    return 'lista 403, detalhe 404, vínculo restaurado';
  });
}

api.encerrar();

console.log(`\nProtocolos criados: ${protocolos.join(', ') || 'nenhum'}`);
console.log(`Resumo: ${passaram} PASSOU, ${falharam} FALHOU, ${naoExecutados} NÃO EXECUTADO.`);
if (falharam > 0) {
  process.exitCode = 1;
}
