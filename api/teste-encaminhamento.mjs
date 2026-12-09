// Roteiro ponta a ponta do ORB-118 (história ORB-20) contra o Supabase LOCAL, com as contas do seed.
// Registra ocorrências fictícias no Vista ("Teste ORB-118: …"), assume e delega como síndico, confere o
// responsável e o histórico, o isolamento entre Vista e Aurora, os papéis, a corrida e o reenvio.
// Termina com código 1 se algum caso falhar.
//
// O encaminhamento não tem volta: rode num banco com o seed recém-aplicado, porque o roteiro confere o
// estado de partida (responsáveis e pessoas elegíveis do seed). Cada execução também encaminha uma das
// ocorrências do seed que estão em atendimento sem responsável.
//
// O script sobe a própria API (server.mjs, em portas livres), sem IA. Com OPENAI_BASE_URL, OPENAI_API_KEY e
// OPENAI_MODEL preenchidas, sobe uma segunda, com IA, só para o caso 7 (2 chamadas: categoria e prioridade);
// sem elas, o caso 7 fica NÃO EXECUTADO.
//
// Os eventos do histórico são contados por psql, em transação só de leitura, no endereço de TESTE_DB_URL
// (o banco do mesmo Supabase de SUPABASE_URL). O psql não vem com a CLI do Supabase: sem ele na máquina, o
// roteiro usa o do contêiner do banco local (docker exec supabase_db_<project_id>, com o project_id de
// supabase/config.toml).
//
// Uso (Supabase local ligado; a API não precisa estar rodando):
//   TESTE_DB_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres \
//     node --env-file=api/.env api/teste-encaminhamento.mjs
// Para guardar a evidência, acrescente: | tee docs/evidencias/<data>-orb-118-<assunto>.txt
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { fileURLToPath } from 'node:url';

const {
  SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, TESTE_DB_URL,
  TESTE_EMAIL, TESTE_SENHA, TESTE_EMAIL_SINDICO, TESTE_SENHA_SINDICO, TESTE_EMAIL_AURORA, TESTE_SENHA_AURORA,
  TESTE_EMAIL_PRESTADOR, TESTE_SENHA_PRESTADOR,
} = process.env;
const condominioId = Number(process.env.TESTE_CONDOMINIO_ID ?? '1');
const SERVIDOR = fileURLToPath(new URL('./server.mjs', import.meta.url));
const temIa = Boolean(process.env.OPENAI_BASE_URL && process.env.OPENAI_API_KEY && process.env.OPENAI_MODEL);
// A API principal sobe sem nenhuma variável OPENAI_*: ao abrir a fila, o lote chamaria a IA.
const SEM_IA = Object.fromEntries(Object.entries(process.env).filter(([nome]) => !nome.startsWith('OPENAI_')));

// Só banco local: o roteiro grava o que não se desfaz.
for (const [nome, endereco] of Object.entries({ SUPABASE_URL, TESTE_DB_URL })) {
  assert.ok(endereco, `Informe ${nome} (veja o cabeçalho do roteiro).`);
  assert.ok(['127.0.0.1', 'localhost'].includes(new URL(endereco).hostname), `${nome} precisa ser local.`);
}

// Contas do supabase/seed.sql
const conta = (final, nome) => ({ usuario_id: `00000000-0000-0000-0000-0000000000${final}`, nome_completo: nome });
const MARINA = conta('a1', 'Marina Moradora Vista');
const SERGIO = conta('a2', 'Sérgio Síndico Vista');
const ALINE = conta('a3', 'Aline Moradora Aurora');
const PAULO = conta('a7', 'Paulo Prestador Vista');
const JOAO = conta('aa', 'João Lima');
const EMAIL_JOAO = 'prestador.eletrica@teste.local';

// ---------- API local, como processo filho ----------

async function portaLivre() {
  const sonda = createServer().listen(0, '127.0.0.1');
  await once(sonda, 'listening');
  const { port } = sonda.address();
  sonda.close();
  await once(sonda, 'close');
  return port;
}

async function subirApi(nome, ambiente) {
  const porta = await portaLivre();
  const processo = spawn(process.execPath, [SERVIDOR], {
    env: { ...ambiente, PORT: String(porta) },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  process.on('exit', () => processo.kill());
  const linhas = [];
  let resto = '';
  const ler = (texto) => {
    const partes = (resto + texto).split('\n');
    resto = partes.pop();
    linhas.push(...partes.filter(Boolean));
  };
  processo.stdout.setEncoding('utf8').on('data', ler);
  processo.stderr.setEncoding('utf8').on('data', ler);

  await new Promise((resolve, reject) => {
    const prazo = setTimeout(() => reject(new Error(`A API "${nome}" não subiu em 10 s.`)), 10000);
    const conferir = setInterval(() => {
      if (linhas.some((l) => l.includes(`listening on port ${porta}`))) {
        clearTimeout(prazo);
        clearInterval(conferir);
        resolve();
      }
    }, 50);
    processo.once('exit', (codigo) => {
      clearTimeout(prazo);
      clearInterval(conferir);
      reject(new Error(`A API "${nome}" encerrou ao subir (código ${codigo}).`));
    });
  });

  return {
    // Linhas de telemetria da IA: uma por chamada, sem o texto do relato nem a chave.
    telemetria: () => linhas.flatMap((l) => {
      try {
        const dados = JSON.parse(l);
        return dados?.evento?.startsWith('sugestao_') ? [dados] : [];
      } catch {
        return [];
      }
    }),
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

// ---------- Banco, só leitura ----------

const SO_LEITURA = '-c default_transaction_read_only=on';

// Sem psql na máquina (ENOENT), o do contêiner do banco local. Dentro do contêiner, o banco é o local
// (o TESTE_DB_URL já foi conferido como local no começo).
function psqlDoConteiner(sql) {
  const config = readFileSync(fileURLToPath(new URL('../supabase/config.toml', import.meta.url)), 'utf8');
  const projeto = config.match(/^project_id\s*=\s*"([^"]+)"/m)?.[1];
  if (!projeto) throw new Error('psql falhou: sem psql na máquina e sem project_id em supabase/config.toml');
  const conteiner = `supabase_db_${projeto}`;
  try {
    return execFileSync('docker', ['exec', '-e', `PGOPTIONS=${SO_LEITURA}`, conteiner,
      'psql', '-U', 'postgres', '-d', 'postgres', '-XAtqc', sql], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  } catch (erro) {
    const causa = erro.code === 'ENOENT' ? 'sem psql e sem docker na máquina' : erro.stderr?.trim() || erro.code;
    throw new Error(`psql falhou (contêiner ${conteiner}): ${causa}`);
  }
}

function consultarBanco(sql) {
  let saida;
  try {
    saida = execFileSync('psql', ['-d', TESTE_DB_URL, '-XAtqc', sql], {
      env: { ...process.env, PGOPTIONS: SO_LEITURA },
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  } catch (erro) {
    if (erro.code !== 'ENOENT') throw new Error(`psql falhou: ${erro.stderr?.trim() || erro.code}`);
    saida = psqlDoConteiner(sql);
  }
  return saida.split('\n').filter(Boolean);
}
const eventos = (numero) => consultarBanco(
  `SELECT autor_id, responsavel_id FROM eventos_ocorrencia WHERE ocorrencia_id = ${Number(numero.slice(3))} ORDER BY id`,
);
const evento = (responsavel) => `${SERGIO.usuario_id}|${responsavel.usuario_id}`;
// Ocorrências do seed: não têm autor.
const doSeed = (filtro) => consultarBanco(
  `SELECT formatar_numero(o.id) FROM ocorrencias o WHERE o.condominio_id = ${condominioId} AND o.criado_por IS NULL
   AND ${filtro} ORDER BY o.id LIMIT 1`,
)[0];

// ---------- Apoio ----------

async function entrar(email, senha) {
  assert.ok(email && senha, 'Preencha no api/.env as variáveis de e-mail e senha de teste (veja o api/.env.example).');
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

let falhas = 0;
let naoExecutados = 0;
async function caso(nome, verificar) {
  try {
    await verificar();
    console.log(`ok     ${nome}`);
  } catch (erro) {
    falhas += 1;
    console.error(`FALHOU ${nome}\n       ${erro.message.replaceAll('\n', '\n       ')}`);
  }
}
function naoExecutado(nome, motivo) {
  naoExecutados += 1;
  console.log(`NÃO EXECUTADO ${nome}\n       ${motivo}`);
}
const detalhe = (texto) => console.log(`       ${texto}`);
const nomes = (pessoas) => pessoas.map((p) => p.nome_completo);

// ---------- Roteiro ----------

console.log(`Roteiro ORB-118 — ${new Date().toISOString()}`);
console.log(`Supabase: ${SUPABASE_URL} | condomínio do Vista: ${condominioId}` +
  ` | modelo: ${temIa ? process.env.OPENAI_MODEL : '(sem IA)'}\n`);

const api = await subirApi('sem IA', SEM_IA);
const tokens = {};
const numeros = {};
let areas = [];

const ler = async (caminho, token = tokens.sindico) => json(await api.pedir(caminho, { token }));
async function registrar(letra, descricao, servidor = api) {
  const { status, corpo } = await json(await servidor.pedir('/ocorrencias', {
    method: 'POST',
    token: tokens.morador,
    corpo: {
      condominio_id: condominioId, local: 'Hall do bloco A', descricao: `Teste ORB-118: ${descricao}`,
      id_solicitacao: randomUUID(),
    },
  }));
  assert.equal(status, 201, `O registro deveria responder 201 (veio ${status}).`);
  numeros[letra] = corpo.numero;
  detalhe(`${letra} = ${corpo.numero}`);
  return corpo.numero;
}
const classificar = async (numero, categoria) => {
  const { status, corpo } = await json(await api.pedir(`/ocorrencias/${numero}/categoria`, {
    method: 'PATCH', token: tokens.sindico, corpo: { categoria },
  }));
  assert.equal(status, 200, `A categoria "${categoria}" deveria ser aceita (veio ${status}).`);
  return corpo.classificacao;
};
const consultar = (numero, token) => ler(`/ocorrencias/${numero}/encaminhamento`, token);
const encaminhar = async (numero, corpo, token = tokens.sindico) =>
  json(await api.pedir(`/ocorrencias/${numero}/encaminhamento`, { method: 'PUT', token, corpo }));
const delegar = (numero, pessoa, token) => encaminhar(numero, { acao: 'delegar', usuario_id: pessoa.usuario_id }, token);

async function pessoas(consulta = '') {
  const { status, corpo } = await ler(`/condominios/${condominioId}/pessoas-elegiveis?${consulta}`);
  assert.equal(status, 200, 'A lista de pessoas elegíveis deveria responder 200.');
  return corpo;
}
async function responsavelDaArea(slug) {
  const { status, corpo } = await ler(`/condominios/${condominioId}/responsaveis`);
  assert.equal(status, 200, 'A lista de responsáveis deveria responder 200.');
  return corpo.areas.find((a) => a.area.slug === slug).responsavel?.usuario_id ?? null;
}
// A sugestão de quem delegar, como a tela a monta: a categoria decidida ou, sem decisão, a sugerida pela IA.
async function sugestaoDeResponsavel(numero) {
  const { corpo } = await consultar(numero);
  const slug = corpo.classificacao.categoria?.slug ?? corpo.classificacao.sugestao?.slug;
  const area = areas.find((a) => a.categorias.some((c) => c.slug === slug));
  return { area, usuarioId: area ? await responsavelDaArea(area.slug) : null };
}
async function naFila(numero, token = tokens.sindico) {
  const { status, corpo } = await ler(`/ocorrencias?condominio_id=${condominioId}`, token);
  assert.equal(status, 200, 'A fila deveria responder 200.');
  const item = corpo.ocorrencias.find((o) => o.numero === numero);
  assert.ok(item, `${numero} deveria estar na primeira página da fila.`);
  return item;
}
// Relê como quem recarrega a tela e conta o histórico no banco.
async function conferirEncaminhada(numero, pessoa) {
  const { status, corpo } = await consultar(numero);
  assert.equal(status, 200);
  assert.equal(corpo.status, 'em_andamento');
  assert.deepEqual(corpo.responsavel, pessoa);
  assert.deepEqual(corpo.encaminhamento.autor, SERGIO);
  assert.ok(!Number.isNaN(Date.parse(corpo.encaminhamento.criado_em)), 'O encaminhamento precisa ter data.');
  assert.deepEqual(eventos(numero), [evento(pessoa)], 'O histórico deveria ter um evento só.');
  detalhe(`${numero}: em_andamento, responsável ${pessoa.nome_completo}, autor ${SERGIO.nome_completo}, 1 evento`);
}
async function conferirSemEncaminhamento(numero) {
  const { status, corpo } = await consultar(numero);
  assert.equal(status, 200);
  assert.equal(corpo.status, 'registrada');
  assert.equal(corpo.responsavel, null);
  assert.equal(corpo.encaminhamento, null);
  assert.deepEqual(eventos(numero), [], 'Não deveria haver evento no histórico.');
  detalhe(`${numero}: registrada, sem responsável, sem evento`);
}
async function delegarEConferir(numero, pessoa) {
  const { status, corpo } = await delegar(numero, pessoa);
  detalhe(`PUT delegar para ${pessoa.nome_completo}: ${status}`);
  assert.equal(status, 200);
  assert.equal(corpo.alterado, true);
  await conferirEncaminhada(numero, pessoa);
  const item = await naFila(numero);
  assert.equal(item.status, 'em_andamento');
  assert.deepEqual(item.responsavel, pessoa);
}

await caso('0. logins do seed e estado de partida dos responsáveis e das pessoas elegíveis', async () => {
  tokens.morador = await entrar(TESTE_EMAIL, TESTE_SENHA);
  tokens.sindico = await entrar(TESTE_EMAIL_SINDICO, TESTE_SENHA_SINDICO);
  tokens.aurora = await entrar(TESTE_EMAIL_AURORA, TESTE_SENHA_AURORA);
  tokens.prestador = await entrar(TESTE_EMAIL_PRESTADOR, TESTE_SENHA_PRESTADOR);
  tokens.joao = await entrar(EMAIL_JOAO, TESTE_SENHA_PRESTADOR);
  areas = (await ler('/areas')).corpo.areas;
  assert.equal(await responsavelDaArea('eletrica'), PAULO.usuario_id, 'No seed, a Elétrica é do Paulo.');
  assert.equal(await responsavelDaArea('hidraulica'), null, 'No seed, a Hidráulica não tem responsável.');
  assert.equal(await responsavelDaArea('geral-e-triagem'), null, 'No seed, Geral e triagem não tem responsável.');
  const lista = await pessoas();
  assert.deepEqual(nomes(lista.pessoas), nomes([JOAO, MARINA, PAULO]), 'Elegíveis do Vista no seed.');
  assert.ok(!lista.pessoas.some((p) => p.usuario_id === ALINE.usuario_id), 'A lista do Vista não traz gente do Aurora.');
  detalhe(`elegíveis: ${nomes(lista.pessoas).join(', ')}`);
});

await caso('1. lâmpada no hall: delegar ao João, com responsável, autor e histórico depois de reler', async () => {
  const numero = await registrar('A', 'lâmpada apagada no hall.');
  await classificar(numero, 'eletrica');
  await delegarEConferir(numero, JOAO);
});

await caso('2. assumir: o nome vem do /meu-perfil e o síndico vira o responsável', async () => {
  const numero = await registrar('B', 'portão da garagem sem fechar.');
  const perfil = await ler('/meu-perfil');
  assert.deepEqual(perfil.corpo, { nome_completo: SERGIO.nome_completo });
  const { status, corpo } = await encaminhar(numero, { acao: 'assumir' });
  detalhe(`PUT assumir: ${status}`);
  assert.equal(status, 200);
  assert.equal(corpo.alterado, true);
  await conferirEncaminhada(numero, SERGIO);
  assert.deepEqual((await naFila(numero)).responsavel, SERGIO);
});

await caso('3. categoria confirmada: aceitar a sugestão (o Paulo, com a conta bloqueada)', async () => {
  const numero = await registrar('C', 'tomada do hall sem energia.');
  await classificar(numero, 'eletrica');
  const { usuarioId } = await sugestaoDeResponsavel(numero);
  assert.equal(usuarioId, PAULO.usuario_id);
  await delegarEConferir(numero, PAULO);
});

await caso('4. confirmar e trocar a categoria muda a sugestão e não encaminha', async () => {
  const numero = await registrar('D', 'água e luz falhando no mesmo corredor.');
  await classificar(numero, 'eletrica');
  const antes = await sugestaoDeResponsavel(numero);
  assert.equal(antes.usuarioId, PAULO.usuario_id);
  await conferirSemEncaminhamento(numero);
  await classificar(numero, 'hidraulica');
  const depois = await sugestaoDeResponsavel(numero);
  assert.equal(depois.area.slug, 'hidraulica');
  assert.equal(depois.usuarioId, null);
  await conferirSemEncaminhamento(numero);
  detalhe(`sugestão: ${antes.area.nome} com ${PAULO.nome_completo} → ${depois.area.nome} sem responsável`);
});

await caso('5. lista paginada: quem atende a área vem primeiro, com as áreas de cada pessoa', async () => {
  const eletrica = areas.find((a) => a.slug === 'eletrica');
  const paginas = [];
  for (const pagina of [1, 2, 3]) {
    const corpo = await pessoas(`area_primeiro=${eletrica.id}&por_pagina=1&pagina=${pagina}`);
    assert.equal(corpo.total, 3);
    assert.equal(corpo.pessoas.length, 1);
    paginas.push(corpo.pessoas[0]);
  }
  assert.deepEqual(nomes(paginas), nomes([JOAO, PAULO, MARINA]));
  assert.deepEqual(paginas.map((p) => p.areas.map((a) => a.nome)), [
    ['Elétrica'], ['Elétrica', 'Hidráulica'], ['Jardinagem e áreas externas'],
  ]);
  for (const p of paginas) detalhe(`${p.nome_completo}: ${p.areas.map((a) => a.nome).join(', ')}`);
});

await caso('6a. escolha manual: Hidráulica sem responsável, delegada a quem não atende a área', async () => {
  const numero = await registrar('E', 'vazamento perto da escada.');
  await classificar(numero, 'hidraulica');
  const { area, usuarioId } = await sugestaoDeResponsavel(numero);
  assert.equal(usuarioId, null);
  assert.deepEqual(nomes((await pessoas(`area_primeiro=${area.id}`)).pessoas), nomes([PAULO, JOAO, MARINA]));
  await delegarEConferir(numero, MARINA);
});

await caso('6b. escolha manual: "Outros", área Geral e triagem sem responsável e ninguém primeiro', async () => {
  const numero = await registrar('F', 'mural de avisos desatualizado.');
  await classificar(numero, 'outros');
  const { area, usuarioId } = await sugestaoDeResponsavel(numero);
  assert.equal(area.slug, 'geral-e-triagem');
  assert.equal(usuarioId, null);
  assert.deepEqual(nomes((await pessoas(`area_primeiro=${area.id}`)).pessoas), nomes([JOAO, MARINA, PAULO]));
  await delegarEConferir(numero, MARINA);
});

await caso('6c. escolha manual: sem categoria decidida nem sugerida', async () => {
  const numero = await registrar('G', 'algo estranho no hall.');
  const { corpo } = await consultar(numero);
  assert.deepEqual(corpo.classificacao, { estado: 'a_classificar', sugestao: null, categoria: null });
  assert.deepEqual(nomes((await pessoas()).pessoas), nomes([JOAO, MARINA, PAULO]));
  await delegarEConferir(numero, JOAO);
});

const NOME_IA = '7. só com a sugestão da IA: a sugestão de responsável sai da categoria sugerida';
if (temIa) {
  const comIa = await subirApi('com IA', process.env);
  await caso(NOME_IA, async () => {
    const numero = await registrar('H', 'a lâmpada do corredor está queimada e fica escuro à noite.', comIa);
    const { status, corpo } = await json(await comIa.pedir(`/ocorrencias/${numero}/sugestao-categoria`, {
      method: 'POST', token: tokens.morador,
    }));
    assert.equal(status, 200);
    assert.equal(corpo.classificacao.estado, 'sugerida', 'A IA precisa ter sugerido uma categoria.');
    assert.equal(corpo.classificacao.categoria, null);
    detalhe(`categoria sugerida pela IA: ${corpo.classificacao.sugestao.slug}`);
    assert.equal(corpo.classificacao.sugestao.slug, 'eletrica', 'Para a lâmpada, o esperado é "eletrica".');
    assert.equal((await sugestaoDeResponsavel(numero)).usuarioId, PAULO.usuario_id);
    await conferirSemEncaminhamento(numero);
  });
  // A prioridade é pedida depois da resposta da categoria: espera a chamada antes de encerrar a API.
  const prazo = Date.now() + 12000;
  while (Date.now() < prazo && !comIa.telemetria().some((l) => l.evento === 'sugestao_prioridade')) {
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  for (const linha of comIa.telemetria()) detalhe(JSON.stringify(linha));
  comIa.encerrar();
} else {
  naoExecutado(NOME_IA, 'IA sem configuração (OPENAI_BASE_URL, OPENAI_API_KEY e OPENAI_MODEL).');
}

await caso('8. Vista × Aurora: o síndico do Aurora recebe 404, e alguém do Aurora não recebe a ocorrência', async () => {
  const leitura = await consultar(numeros.D, tokens.aurora);
  const gravacao = await encaminhar(numeros.D, { acao: 'assumir' }, tokens.aurora);
  detalhe(`Augusto em ${numeros.D}: GET ${leitura.status}, PUT ${gravacao.status}`);
  assert.equal(leitura.status, 404);
  assert.equal(gravacao.status, 404);
  const inelegivel = await delegar(numeros.D, ALINE);
  detalhe(`delegar para ${ALINE.nome_completo}: ${inelegivel.status} ${JSON.stringify(inelegivel.corpo)}`);
  assert.equal(inelegivel.status, 400);
  assert.deepEqual(inelegivel.corpo.campos, { usuario_id: 'Escolha uma pessoa elegível neste condomínio.' });
  await conferirSemEncaminhamento(numeros.D);
});

await caso('9. papéis: moradora 403 na dela e 404 na de outra pessoa; prestadores 404', async () => {
  const alheia = doSeed('TRUE');
  assert.ok(alheia, 'O seed deveria ter ocorrências no Vista.');
  const tentativas = [
    ['moradora na que registrou', numeros.D, tokens.morador, 403],
    ['moradora na de outra pessoa', alheia, tokens.morador, 404],
    ['prestador de conta ativa', numeros.D, tokens.prestador, 404],
    ['João, responsável pela ocorrência', numeros.A, tokens.joao, 404],
  ];
  for (const [quem, numero, token, esperado] of tentativas) {
    const leitura = await consultar(numero, token);
    const gravacao = await encaminhar(numero, { acao: 'assumir' }, token);
    detalhe(`${quem} (${numero}): GET ${leitura.status}, PUT ${gravacao.status}`);
    assert.equal(leitura.status, esperado, `GET: ${quem}.`);
    assert.equal(gravacao.status, esperado, `PUT: ${quem}.`);
  }
  await conferirSemEncaminhamento(numeros.D);

  const { status, corpo } = await ler(`/ocorrencias?condominio_id=${condominioId}`, tokens.morador);
  assert.equal(status, 200);
  assert.ok(corpo.ocorrencias.some((o) => o.numero === numeros.A), `${numeros.A} deveria estar na fila da moradora.`);
  assert.ok(corpo.ocorrencias.every((o) => !('responsavel' in o)), 'A fila da moradora não traz o responsável.');
  detalhe(`fila da moradora: ${corpo.ocorrencias.length} itens, nenhum com a chave "responsavel"`);
});

await caso('10. nova atribuição não troca: dois PUT em paralelo para pessoas diferentes', async () => {
  const numero = await registrar('I', 'interfone mudo.');
  const [paraJoao, paraMarina] = await Promise.all([delegar(numero, JOAO), delegar(numero, MARINA)]);
  detalhe(`João: ${paraJoao.status} | Marina: ${paraMarina.status}`);
  assert.deepEqual([paraJoao.status, paraMarina.status].sort(), [200, 409]);
  const [vencedor, perdedor] = paraJoao.status === 200 ? [JOAO, paraMarina] : [MARINA, paraJoao];
  assert.deepEqual(perdedor.corpo, { error: 'responsavel_alterado' });
  await conferirEncaminhada(numero, vencedor);

  const antes = (await consultar(numero)).corpo;
  const depois = await encaminhar(numero, { acao: 'assumir' });
  detalhe(`tentativa de assumir depois: ${depois.status} ${JSON.stringify(depois.corpo)}`);
  assert.equal(depois.status, 409);
  assert.deepEqual((await consultar(numero)).corpo, antes, 'A recusa não pode mudar nada.');
  assert.deepEqual(eventos(numero), [evento(vencedor)]);
});

await caso('11. reenvio e duplo clique: dois PUT iguais em paralelo gravam um evento só', async () => {
  const numero = await registrar('J', 'porta corta-fogo emperrada.');
  const respostas = await Promise.all([delegar(numero, JOAO), delegar(numero, JOAO)]);
  detalhe(respostas.map((r) => `${r.status} alterado=${r.corpo?.alterado}`).join(' | '));
  assert.deepEqual(respostas.map((r) => r.status), [200, 200]);
  assert.deepEqual(respostas.map((r) => r.corpo.alterado).sort(), [false, true]);
  await conferirEncaminhada(numero, JOAO);
});

const NOME_SEED = '12. ocorrência do seed em atendimento, sem responsável: aceita o encaminhamento e mantém o status';
const emAtendimento = doSeed(`o.status = 'em_andamento'
  AND NOT EXISTS (SELECT 1 FROM eventos_ocorrencia e WHERE e.ocorrencia_id = o.id)`);
if (emAtendimento) {
  await caso(NOME_SEED, async () => {
    detalhe(`ocorrência do seed: ${emAtendimento}`);
    const antes = (await consultar(emAtendimento)).corpo;
    assert.equal(antes.status, 'em_andamento');
    assert.equal(antes.responsavel, null);
    const { status, corpo } = await delegar(emAtendimento, JOAO);
    assert.equal(status, 200);
    assert.equal(corpo.alterado, true);
    await conferirEncaminhada(emAtendimento, JOAO);
  });
} else {
  naoExecutado(NOME_SEED, 'Não sobrou ocorrência assim no banco: reaplique o seed.');
}

api.encerrar();

console.log(`\nOcorrências de teste: ${Object.entries(numeros).map(([letra, n]) => `${letra} ${n}`).join(', ')}`);
if (falhas > 0) {
  console.error(`${falhas} caso(s) com falha; ${naoExecutados} não executado(s).`);
  process.exitCode = 1;
} else {
  console.log(`Roteiro ORB-118 OK; ${naoExecutados} caso(s) não executado(s).`);
}
