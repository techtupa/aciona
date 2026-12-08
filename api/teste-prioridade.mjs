// Roteiro ponta a ponta do ORB-96 (história ORB-14) contra o Supabase LOCAL, com as contas do seed.
// Registra relatos fictícios no Vista e pede a prioridade sugerida (ORB-95), como o front faz depois do registro:
// vazamento ativo × lâmpada apagada, relato vago, uma resposta complementar que muda o nível, pedido repetido,
// IA desligada, isolamento Vista × Aurora e cada item ainda consultável na fila.
// Termina com código 1 se algum caso falhar.
//
// O script sobe a própria API duas vezes (server.mjs, em portas livres):
//   - com a IA do api/.env: faz 5 chamadas à IA por execução (vazamento, lâmpada, relato vago e a água na
//     garagem sem e com a resposta complementar);
//   - sem OPENAI_BASE_URL e sem chave: para a IA desligada e para ler as filas. Pela API sem IA, abrir a fila
//     não dispara o lote de categorias do ORB-98, e nenhuma chamada extra é feita.
// Ele lê o log dessas APIs e conta as linhas de telemetria "sugestao_prioridade" (sem o texto do relato).
// Os níveis exatos de média e baixa ainda dependem da Planning: o roteiro compara posições na escala.
//
// Uso (Supabase local ligado; a API não precisa estar rodando):
//   node --env-file=api/.env api/teste-prioridade.mjs
// Para guardar a evidência:
//   node --env-file=api/.env api/teste-prioridade.mjs | tee docs/ia/evidencias/<data>-orb-96.txt
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { fileURLToPath } from 'node:url';

const {
  SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY,
  TESTE_EMAIL, TESTE_SENHA, TESTE_EMAIL_SINDICO, TESTE_SENHA_SINDICO, TESTE_EMAIL_AURORA, TESTE_SENHA_AURORA,
} = process.env;
const condominioId = Number(process.env.TESTE_CONDOMINIO_ID ?? '1');
const SERVIDOR = fileURLToPath(new URL('./server.mjs', import.meta.url));

// Relatos fictícios. Só local, descrição e as respostas complementares vão para a IA.
const VAZAMENTO = {
  local: 'Garagem, subsolo 1',
  descricao: 'Um cano estourou perto da vaga 12 e a água continua espalhando pelo piso. Já chegou nas vagas do lado.',
};
const LAMPADA = { local: 'Hall da Torre A', descricao: 'A lâmpada do hall está apagada desde ontem.' };
const VAGO = { local: 'Prédio', descricao: 'Tem um problema no prédio.' };
const AGUA = { local: 'Garagem', descricao: 'Tem água no chão da garagem perto da vaga 30.' };
const AGUA_COM_RESPOSTA = {
  ...AGUA,
  complementos: [{ pergunta: 'A água continua correndo?', resposta: 'Sim, está espalhando pela garagem e já chegou no elevador.' }],
};
const ELEVADOR = { local: 'Elevador social', descricao: 'O elevador social está parado no 5º andar.' };

// Do mais ao menos urgente, como o NIVEIS da API. Revisão humana não tem posição.
const ESCALA = ['urgente', 'alta', 'media', 'baixa'];
const posicao = (prioridade) => ESCALA.indexOf(prioridade.nivel);

// ---------- API local, como processo filho ----------

async function portaLivre() {
  const sonda = createServer().listen(0, '127.0.0.1');
  await once(sonda, 'listening');
  const { port } = sonda.address();
  sonda.close();
  await once(sonda, 'close');
  return port;
}

async function subirApi(nome, ambienteExtra) {
  const porta = await portaLivre();
  const processo = spawn(process.execPath, [SERVIDOR], {
    env: { ...process.env, ...ambienteExtra, PORT: String(porta) },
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
    nome,
    linhas,
    // Linhas de telemetria da sugestão: uma por chamada à IA. Não trazem o texto do relato.
    telemetria: () => linhas.flatMap((l) => {
      try {
        const dados = JSON.parse(l);
        return dados?.evento === 'sugestao_prioridade' ? [dados] : [];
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
async function caso(nome, verificar) {
  try {
    await verificar();
    console.log(`ok     ${nome}`);
  } catch (erro) {
    falhas += 1;
    console.error(`FALHOU ${nome}\n       ${erro.message.replaceAll('\n', '\n       ')}`);
  }
}
const detalhe = (texto) => console.log(`       ${texto}`);
const resumo = (p) => `estado=${p.estado} | nivel=${p.nivel ?? 'null'} | nome=${p.nome ?? 'null'} | motivo=${p.motivo ? `"${p.motivo}"` : 'null'}`;
function conferirMotivo(prioridade) {
  assert.equal(typeof prioridade.motivo, 'string', 'A sugestão precisa trazer o motivo.');
  assert.ok(prioridade.motivo.length > 0 && prioridade.motivo.length <= 200, 'O motivo tem de 1 a 200 caracteres.');
}

// ---------- Roteiro ----------

console.log(`Roteiro ORB-96 — ${new Date().toISOString()}`);
console.log(`Supabase: ${SUPABASE_URL} | condomínio do Vista: ${condominioId} | modelo: ${process.env.OPENAI_MODEL || '(sem IA)'}` +
  ` | reasoning_effort: ${process.env.OPENAI_REASONING_EFFORT || '(padrão do modelo)'}\n`);

const comIa = await subirApi('com IA', {});
const semIa = await subirApi('sem IA', { OPENAI_BASE_URL: '', OPENAI_API_KEY: '' });
const chamadasIa = () => comIa.telemetria().length;

const tokens = {};
const numeros = {};
const niveis = {};

await caso('0. login das contas do seed (morador e síndico do Vista, síndico só do Aurora)', async () => {
  tokens.morador = await entrar(TESTE_EMAIL, TESTE_SENHA);
  tokens.sindico = await entrar(TESTE_EMAIL_SINDICO, TESTE_SENHA_SINDICO);
  tokens.aurora = await entrar(TESTE_EMAIL_AURORA, TESTE_SENHA_AURORA);
  detalhe(`${TESTE_EMAIL}, ${TESTE_EMAIL_SINDICO}, ${TESTE_EMAIL_AURORA}`);
});

async function registrar(api, relato) {
  const registro = await json(await api.pedir('/ocorrencias', {
    method: 'POST', token: tokens.morador, corpo: { condominio_id: condominioId, ...relato, id_solicitacao: randomUUID() },
  }));
  assert.equal(registro.status, 201, `O registro deveria responder 201 (veio ${registro.status}).`);
  return registro.corpo.numero;
}
const sugerir = async (api, numero, token = tokens.morador) =>
  json(await api.pedir(`/ocorrencias/${numero}/sugestao-prioridade`, { method: 'POST', token }));
// A fila é lida pela API sem IA: assim o síndico abrir a fila não dispara o lote de categorias (ORB-98).
const fila = async (token, condominio) =>
  json(await semIa.pedir(`/ocorrencias?condominio_id=${condominio}&por_pagina=100`, { token }));

// Registra, pede a prioridade e confere que houve exatamente uma chamada à IA.
async function registrarESugerir(nome, relato) {
  numeros[nome] = await registrar(comIa, relato);
  const complementos = relato.complementos?.length ? ` | ${relato.complementos.length} resposta(s) complementar(es)` : '';
  detalhe(`registro: 201 ${numeros[nome]} | descrição: "${relato.descricao}"${complementos}`);
  const antes = chamadasIa();
  const { status, corpo } = await sugerir(comIa, numeros[nome]);
  assert.equal(status, 200);
  assert.equal(chamadasIa(), antes + 1, 'Deveria haver uma chamada à IA.');
  detalhe(`prioridade: ${status} ${resumo(corpo.prioridade)}`);
  niveis[nome] = corpo.prioridade;
  return corpo.prioridade;
}

await caso('1. vazamento ativo: sugerida, alta ou urgente, com motivo', async () => {
  const p = await registrarESugerir('vazamento', VAZAMENTO);
  assert.equal(p.estado, 'sugerida');
  assert.ok(['urgente', 'alta'].includes(p.nivel), `O vazamento que continua espalhando deveria ser alta ou urgente (veio ${p.nivel}).`);
  conferirMotivo(p);
});

await caso('2. lâmpada apagada: sugerida, e o vazamento fica acima na escala', async () => {
  const p = await registrarESugerir('lampada', LAMPADA);
  assert.equal(p.estado, 'sugerida');
  conferirMotivo(p);
  assert.ok(posicao(niveis.vazamento) < posicao(p),
    `O vazamento (${niveis.vazamento.nivel}) deveria vir antes da lâmpada (${p.nivel}).`);
  if (p.nivel === 'media') assert.equal(p.nome, 'Média', 'O nome de exibição vem da API, com acento.');
  detalhe(`vazamento "${niveis.vazamento.nome}" antes de lâmpada "${p.nome}"`);
});

await caso('3. relato vago: revisao_humana, sem nível e com o que falta no motivo', async () => {
  const p = await registrarESugerir('vago', VAGO);
  assert.equal(p.estado, 'revisao_humana');
  assert.equal(p.nivel, null);
  assert.equal(p.nome, null);
  conferirMotivo(p);
});

await caso('4. resposta complementar muda o nível: com "continua espalhando", a água sobe na escala', async () => {
  const sem = await registrarESugerir('agua', AGUA);
  const com = await registrarESugerir('aguaComResposta', AGUA_COM_RESPOSTA);
  assert.equal(com.estado, 'sugerida');
  assert.ok(['urgente', 'alta'].includes(com.nivel), `Com a água espalhando, deveria ser alta ou urgente (veio ${com.nivel}).`);
  assert.ok(sem.estado === 'revisao_humana' || posicao(sem) > posicao(com),
    `Sem a resposta (${sem.estado} ${sem.nivel}), a água deveria ficar abaixo de com a resposta (${com.nivel}).`);
  detalhe(`sem a resposta: ${sem.nome ?? sem.estado} | com a resposta: ${com.nome}`);
});

await caso('5. pedido repetido: devolve a mesma sugestão, sem nova chamada à IA', async () => {
  const antes = chamadasIa();
  const { status, corpo } = await sugerir(comIa, numeros.vazamento, tokens.sindico);
  detalhe(`prioridade de novo em ${numeros.vazamento}, pelo síndico: ${status} ${resumo(corpo.prioridade)}`);
  assert.equal(status, 200);
  assert.deepEqual(corpo.prioridade, niveis.vazamento);
  assert.equal(chamadasIa(), antes, 'A IA não deveria ser chamada de novo.');
});

await caso('6. IA indisponível: o registro funciona e a prioridade responde 200 indisponivel', async () => {
  numeros.elevador = await registrar(semIa, ELEVADOR);
  detalhe(`registro (API sem IA): 201 ${numeros.elevador} | descrição: "${ELEVADOR.descricao}"`);
  const { status, corpo } = await sugerir(semIa, numeros.elevador);
  detalhe(`prioridade (API sem IA): ${status} ${resumo(corpo.prioridade)}`);
  assert.equal(status, 200);
  assert.deepEqual(corpo.prioridade, { estado: 'indisponivel', nivel: null, nome: null, motivo: null });
  assert.equal(semIa.telemetria().length, 0, 'Sem IA, não há chamada.');
  const aviso = semIa.linhas.find((l) => l.startsWith('IA desligada') && l.includes('prioridades'));
  assert.ok(aviso, 'A API sem IA deveria avisar no log.');
  detalhe(`log da API sem IA: "${aviso}"`);
});

await caso('7. isolamento Vista × Aurora: 404 na rota e nada do Vista na fila do Aurora', async () => {
  const antes = chamadasIa();
  const rota = await sugerir(comIa, numeros.vazamento, tokens.aurora);
  detalhe(`POST prioridade do síndico do Aurora em ${numeros.vazamento}: ${rota.status} ${JSON.stringify(rota.corpo)}`);
  assert.equal(rota.status, 404);
  assert.equal(chamadasIa(), antes, 'O pedido recusado não chama a IA.');

  const meus = await json(await semIa.pedir('/meus-condominios', { token: tokens.aurora }));
  const condominios = meus.corpo.condominios.map((c) => `${c.nome} (${c.papel})`);
  detalhe(`condomínios do síndico do Aurora: ${condominios.join(', ')}`);
  const aurora = meus.corpo.condominios.find((c) => c.nome === 'Aurora');
  assert.ok(aurora, 'O síndico do Aurora deveria ver o Aurora.');
  assert.ok(!meus.corpo.condominios.some((c) => c.id === condominioId), 'O síndico do Aurora não tem vínculo com o Vista.');

  const filaAurora = await fila(tokens.aurora, aurora.id);
  assert.equal(filaAurora.status, 200);
  const doVista = filaAurora.corpo.ocorrencias.filter((o) => Object.values(numeros).includes(o.numero));
  detalhe(`fila do Aurora: ${filaAurora.corpo.total} itens; números deste roteiro nela: ${doVista.length}`);
  assert.equal(doVista.length, 0);

  const filaVista = await fila(tokens.aurora, condominioId);
  detalhe(`fila do Vista pedida pelo síndico do Aurora: ${filaVista.status} ${JSON.stringify(filaVista.corpo)}`);
  assert.equal(filaVista.status, 403);
});

await caso('8. cada item segue consultável na fila do síndico, com prioridade e classificação, na ordem de sempre', async () => {
  const { status, corpo } = await fila(tokens.sindico, condominioId);
  assert.equal(status, 200);
  const ordem = corpo.ocorrencias.map((o) => o.numero);
  for (const [nome, numero] of Object.entries(numeros)) {
    const item = corpo.ocorrencias.find((o) => o.numero === numero);
    assert.ok(item, `${numero} (${nome}) deveria estar na fila.`);
    assert.ok(item.classificacao && item.prioridade, `${numero} deveria trazer classificacao e prioridade.`);
    detalhe(`${numero} (${nome}): ${resumo(item.prioridade)} | categoria: ${item.classificacao.estado}`);
  }
  // A fila continua das mais recentes para as mais antigas, sem subir urgentes nem altas.
  const posicoes = Object.values(numeros).map((n) => ordem.indexOf(n));
  assert.deepEqual(posicoes, [...posicoes].sort((a, b) => b - a), 'A ordem da fila não pode mudar por causa da prioridade.');
  detalhe(`posições na fila (registro mais antigo primeiro): ${posicoes.join(', ')}`);
});

console.log('\nTelemetria da API com IA (uma linha por chamada; sem o texto do relato):');
for (const linha of comIa.telemetria()) console.log(`  ${JSON.stringify(linha)}`);
console.log(`Chamadas à IA nesta execução: ${chamadasIa()}`);

comIa.encerrar();
semIa.encerrar();

if (falhas > 0) {
  console.error(`\n${falhas} caso(s) com falha.`);
  process.exitCode = 1;
} else {
  console.log('\nRoteiro ORB-96 OK.');
}
