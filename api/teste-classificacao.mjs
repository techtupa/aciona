// Roteiro ponta a ponta do ORB-89 (história ORB-86) contra o Supabase LOCAL, com as contas do seed.
// Registra relatos fictícios no Vista, pede a sugestão de categoria, confirma e corrige como síndico,
// confere o isolamento entre Vista e Aurora e o caminho com a IA desligada.
// Termina com código 1 se algum caso falhar.
//
// O script sobe a própria API duas vezes (server.mjs, em portas livres):
//   - com a IA do api/.env: faz 3 chamadas à IA por execução (ralo, mancha e lâmpada);
//   - sem OPENAI_BASE_URL e sem chave: para o caso da IA desligada.
// Ele lê o log dessas APIs e conta as linhas de telemetria, para mostrar quando a IA foi chamada.
// ORB-98: quando o síndico abre a fila, a API com IA também recupera em segundo plano até 5 ocorrências
// antigas do Vista que nunca tiveram tentativa (linhas com origem "lote_fila"). Essas chamadas aparecem
// à parte e não entram na contagem dos passos. No fim, o script espera o lote terminar.
//
// Uso (Supabase local ligado; a API não precisa estar rodando):
//   node --env-file=api/.env api/teste-classificacao.mjs
// Para guardar a evidência:
//   node --env-file=api/.env api/teste-classificacao.mjs | tee docs/ia/evidencias/<data>-orb-89.txt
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

// Relatos fictícios. Só local e descrição vão para a IA.
const RALO = { local: 'Rampa da garagem', descricao: 'O ralo transbordou na rampa da garagem.' };
const MANCHA = { local: 'Apartamento 302', descricao: 'Apareceu uma mancha de água no teto.' };
const LAMPADA = { local: 'Hall do bloco A', descricao: 'A lâmpada do hall está queimada e o corredor fica escuro à noite.' };
const ELEVADOR = { local: 'Elevador social', descricao: 'O elevador social está parado no 5º andar.' };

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
        return dados?.evento === 'sugestao_categoria' ? [dados] : [];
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
const resumo = (c) => {
  const s = c.sugestao ? `${c.sugestao.slug} ("${c.sugestao.motivo}")` : 'null';
  return `estado=${c.estado} | sugestao=${s} | categoria=${c.categoria?.slug ?? 'null'}`;
};

// ---------- Roteiro ----------

console.log(`Roteiro ORB-89 — ${new Date().toISOString()}`);
console.log(`Supabase: ${SUPABASE_URL} | condomínio do Vista: ${condominioId} | modelo: ${process.env.OPENAI_MODEL || '(sem IA)'}` +
  ` | reasoning_effort: ${process.env.OPENAI_REASONING_EFFORT || '(padrão do modelo)'}\n`);

const comIa = await subirApi('com IA', {});
const semIa = await subirApi('sem IA', { OPENAI_BASE_URL: '', OPENAI_API_KEY: '' });
// Só as chamadas da rota da sugestão; as do lote da fila (ORB-98) são contadas à parte.
const chamadasIa = () => comIa.telemetria().filter((l) => l.origem !== 'lote_fila').length;
const chamadasLote = () => comIa.telemetria().filter((l) => l.origem === 'lote_fila');

const tokens = {};
const estado = {};

await caso('0. login das contas do seed (morador e síndico do Vista, síndico só do Aurora)', async () => {
  tokens.morador = await entrar(TESTE_EMAIL, TESTE_SENHA);
  tokens.sindico = await entrar(TESTE_EMAIL_SINDICO, TESTE_SENHA_SINDICO);
  tokens.aurora = await entrar(TESTE_EMAIL_AURORA, TESTE_SENHA_AURORA);
  detalhe(`${TESTE_EMAIL}, ${TESTE_EMAIL_SINDICO}, ${TESTE_EMAIL_AURORA}`);
});

const { corpo: areas } = await json(await comIa.pedir('/areas', { token: tokens.morador }));
const catalogo = new Set((areas?.areas ?? []).flatMap((a) => a.categorias.map((c) => c.slug)));

async function registrar(api, relato, idSolicitacao = randomUUID()) {
  return json(await api.pedir('/ocorrencias', {
    method: 'POST', token: tokens.morador, corpo: { condominio_id: condominioId, ...relato, id_solicitacao: idSolicitacao },
  }));
}
const sugerir = async (api, numero, token = tokens.morador) =>
  json(await api.pedir(`/ocorrencias/${numero}/sugestao-categoria`, { method: 'POST', token }));
const classificar = async (numero, categoria, token = tokens.sindico) =>
  json(await comIa.pedir(`/ocorrencias/${numero}/categoria`, { method: 'PATCH', token, corpo: { categoria } }));
async function naFila(numero) {
  const { status, corpo } = await json(await comIa.pedir(`/ocorrencias?condominio_id=${condominioId}`, { token: tokens.sindico }));
  assert.equal(status, 200, 'A fila do síndico deveria responder 200.');
  const item = corpo.ocorrencias.find((o) => o.numero === numero);
  assert.ok(item, `${numero} deveria estar na primeira página da fila.`);
  return item;
}

await caso('1. ralo transbordando: sugestão chega como sugerida, com slug do catálogo e motivo', async () => {
  const idSolicitacao = randomUUID();
  const registro = await registrar(comIa, RALO, idSolicitacao);
  assert.equal(registro.status, 201, `O registro deveria responder 201 (veio ${registro.status}).`);
  estado.ralo = registro.corpo.numero;
  detalhe(`registro: ${registro.status} ${estado.ralo} | descrição: "${RALO.descricao}"`);

  const antes = chamadasIa();
  const { status, corpo } = await sugerir(comIa, estado.ralo);
  assert.equal(status, 200);
  detalhe(`sugestão: ${status} ${resumo(corpo.classificacao)}`);
  assert.equal(chamadasIa(), antes + 1, 'Deveria haver uma chamada à IA.');
  assert.equal(corpo.classificacao.estado, 'sugerida');
  assert.ok(catalogo.has(corpo.classificacao.sugestao.slug), 'O slug sugerido precisa estar no catálogo.');
  assert.equal(corpo.classificacao.sugestao.slug, 'hidraulica', 'O ORB-86 espera "Vazamentos e hidráulica" para o ralo.');
  assert.ok(corpo.classificacao.sugestao.motivo.length > 0 && corpo.classificacao.sugestao.motivo.length <= 200);
  estado.raloSugestao = corpo.classificacao.sugestao.slug;

  const reenvio = await registrar(comIa, RALO, idSolicitacao);
  detalhe(`reenvio com o mesmo id_solicitacao: ${reenvio.status} ${JSON.stringify(reenvio.corpo)}`);
  assert.equal(reenvio.status, 200);
  assert.deepEqual(reenvio.corpo, { numero: estado.ralo, ja_existia: true }, 'O reenvio não pode duplicar a ocorrência.');
});

await caso('2. relato ambíguo (mancha no teto): fica a_classificar, com sugestao null', async () => {
  const registro = await registrar(comIa, MANCHA);
  assert.equal(registro.status, 201);
  estado.mancha = registro.corpo.numero;
  detalhe(`registro: ${registro.status} ${estado.mancha} | descrição: "${MANCHA.descricao}"`);

  const antes = chamadasIa();
  const { status, corpo } = await sugerir(comIa, estado.mancha);
  detalhe(`sugestão: ${status} ${resumo(corpo.classificacao)}`);
  assert.equal(status, 200);
  assert.equal(chamadasIa(), antes + 1, 'Deveria haver uma chamada à IA.');
  assert.deepEqual(corpo.classificacao, { estado: 'a_classificar', sugestao: null, categoria: null });
  assert.equal(comIa.telemetria().at(-1).resultado, 'a_classificar');
});

await caso('3. sugestão repetida: devolve o mesmo estado, sem nova chamada à IA', async () => {
  const antes = chamadasIa();
  const { status, corpo } = await sugerir(comIa, estado.ralo);
  detalhe(`sugestão de novo em ${estado.ralo}: ${status} ${resumo(corpo.classificacao)}`);
  assert.equal(status, 200);
  assert.equal(corpo.classificacao.estado, 'sugerida');
  assert.equal(corpo.classificacao.sugestao.slug, estado.raloSugestao);
  assert.equal(chamadasIa(), antes, 'A IA não deveria ser chamada de novo.');
  detalhe(`chamadas à IA: ${antes} antes, ${chamadasIa()} depois`);
});

await caso('4. síndico corrige a sugestão: corrigida, e a decisão continua na fila', async () => {
  const registro = await registrar(comIa, LAMPADA);
  assert.equal(registro.status, 201);
  estado.lampada = registro.corpo.numero;
  detalhe(`registro: ${registro.status} ${estado.lampada} | descrição: "${LAMPADA.descricao}"`);
  const sugestao = await sugerir(comIa, estado.lampada);
  detalhe(`sugestão: ${sugestao.status} ${resumo(sugestao.corpo.classificacao)}`);
  assert.equal(sugestao.corpo.classificacao.estado, 'sugerida', 'Para mostrar a correção, a IA precisa ter sugerido.');

  const outra = sugestao.corpo.classificacao.sugestao.slug === 'outros' ? 'eletrica' : 'outros';
  const { status, corpo } = await classificar(estado.lampada, outra);
  detalhe(`PATCH do síndico com "${outra}": ${status} ${resumo(corpo.classificacao)}`);
  assert.equal(status, 200);
  assert.equal(corpo.classificacao.estado, 'corrigida');
  assert.equal(corpo.classificacao.categoria.slug, outra);
  assert.equal(corpo.classificacao.sugestao.slug, sugestao.corpo.classificacao.sugestao.slug, 'A sugestão original fica guardada.');

  const item = await naFila(estado.lampada);
  detalhe(`fila recarregada: ${resumo(item.classificacao)}`);
  assert.equal(item.classificacao.estado, 'corrigida');
  assert.equal(item.classificacao.categoria.slug, outra);
});

await caso('5. síndico confirma a sugestão: confirmada, e uma sugestão atrasada não sobrescreve', async () => {
  const { status, corpo } = await classificar(estado.ralo, estado.raloSugestao);
  detalhe(`PATCH do síndico com "${estado.raloSugestao}": ${status} ${resumo(corpo.classificacao)}`);
  assert.equal(status, 200);
  assert.equal(corpo.classificacao.estado, 'confirmada');

  const antes = chamadasIa();
  const atrasada = await sugerir(comIa, estado.ralo);
  detalhe(`sugestão depois da decisão: ${atrasada.status} ${resumo(atrasada.corpo.classificacao)}`);
  assert.equal(atrasada.corpo.classificacao.estado, 'confirmada');
  assert.equal(chamadasIa(), antes, 'A IA não deveria ser chamada depois da decisão.');

  const item = await naFila(estado.ralo);
  detalhe(`fila recarregada: ${resumo(item.classificacao)}`);
  assert.equal(item.classificacao.estado, 'confirmada');
});

await caso('6. autorização: morador 403, Aurora 404, slug inválido 400', async () => {
  const morador = await classificar(estado.ralo, 'outros', tokens.morador);
  detalhe(`PATCH do morador do Vista: ${morador.status} ${JSON.stringify(morador.corpo)}`);
  assert.equal(morador.status, 403);

  const auroraSugestao = await sugerir(comIa, estado.mancha, tokens.aurora);
  detalhe(`POST sugestão do síndico do Aurora em ${estado.mancha}: ${auroraSugestao.status} ${JSON.stringify(auroraSugestao.corpo)}`);
  assert.equal(auroraSugestao.status, 404);

  const auroraPatch = await classificar(estado.mancha, 'hidraulica', tokens.aurora);
  detalhe(`PATCH do síndico do Aurora em ${estado.mancha}: ${auroraPatch.status} ${JSON.stringify(auroraPatch.corpo)}`);
  assert.equal(auroraPatch.status, 404);

  const invalido = await classificar(estado.mancha, 'nao_existe');
  detalhe(`PATCH do síndico do Vista com slug inválido: ${invalido.status} ${JSON.stringify(invalido.corpo)}`);
  assert.equal(invalido.status, 400);

  const item = await naFila(estado.mancha);
  detalhe(`${estado.mancha} na fila depois das tentativas: ${resumo(item.classificacao)}`);
  assert.equal(item.classificacao.estado, 'a_classificar', 'Nenhuma tentativa recusada pode mudar a ocorrência.');
});

await caso('7. IA desligada: o registro funciona e a sugestão responde 200 a_classificar', async () => {
  const registro = await registrar(semIa, ELEVADOR);
  detalhe(`registro (API sem IA): ${registro.status} ${registro.corpo?.numero} | descrição: "${ELEVADOR.descricao}"`);
  assert.equal(registro.status, 201);

  const { status, corpo } = await sugerir(semIa, registro.corpo.numero);
  detalhe(`sugestão (API sem IA): ${status} ${resumo(corpo.classificacao)}`);
  assert.equal(status, 200);
  assert.deepEqual(corpo.classificacao, { estado: 'a_classificar', sugestao: null, categoria: null });
  assert.equal(semIa.telemetria().length, 0, 'Sem IA, não há chamada.');
  const aviso = semIa.linhas.find((l) => l.startsWith('IA desligada'));
  assert.ok(aviso, 'A API sem IA deveria avisar no log.');
  detalhe(`log da API sem IA: "${aviso}"`);
});

// O lote do ORB-98 pode estar no meio de uma chamada: espera até 12 s sem linha nova (prazo da IA: 10 s).
let linhasVistas = comIa.linhas.length;
let quietoDesde = Date.now();
while (Date.now() - quietoDesde < 12000) {
  await new Promise((resolve) => setTimeout(resolve, 500));
  if (comIa.linhas.length !== linhasVistas) {
    linhasVistas = comIa.linhas.length;
    quietoDesde = Date.now();
  }
}

console.log('\nTelemetria da API com IA (uma linha por chamada; sem o texto do relato):');
for (const linha of comIa.telemetria()) console.log(`  ${JSON.stringify(linha)}`);
console.log(`Chamadas à IA pela rota da sugestão: ${chamadasIa()}`);
console.log(`Chamadas à IA pelo lote da fila (ORB-98, ocorrências antigas do Vista): ${chamadasLote().length}`);

comIa.encerrar();
semIa.encerrar();

if (falhas > 0) {
  console.error(`\n${falhas} caso(s) com falha.`);
  process.exitCode = 1;
} else {
  console.log('\nRoteiro ORB-89 OK.');
}
