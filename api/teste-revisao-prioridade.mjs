// Roteiro ponta a ponta do ORB-137 (história ORB-15) contra o Supabase LOCAL, com as contas do seed.
// Confere a revisão de prioridade da fila ao histórico: subida na fila, relato sem sugestão, desempate por data,
// nova análise da IA preservando decisão manual, confirmação do mesmo nível da IA e repetição do mesmo nível
// manual, incidente confirmado + avulso Urgente, validações, relato resolvido, permissões/isolamento e concorrência.
// Termina com código 1 se algum caso falhar.
//
// As revisões e a confirmação do incidente não têm volta: rode num banco com o seed recém-aplicado.
//
// O script sobe a própria API (server.mjs, numa porta livre), sem IA. As sugestões iniciais da IA são gravadas
// pela RPC registrar_sugestao_prioridade com o token do síndico, como em api/teste-agrupamento.mjs.
//
// Uso (Supabase local ligado; a API não precisa estar rodando):
//   TESTE_EMAIL_PRESTADOR=prestador.ativo@teste.local TESTE_SENHA_PRESTADOR=Teste@1234 \
//     node --env-file=api/.env api/teste-revisao-prioridade.mjs
// Para guardar a evidência, acrescente: | tee docs/evidencias/<data>-orb-137-<assunto>.txt
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { fileURLToPath } from 'node:url';

const {
  SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY,
  TESTE_EMAIL, TESTE_SENHA, TESTE_EMAIL_SINDICO, TESTE_SENHA_SINDICO,
  TESTE_EMAIL_AURORA, TESTE_SENHA_AURORA, TESTE_EMAIL_PRESTADOR, TESTE_SENHA_PRESTADOR,
} = process.env;
const condominioId = Number(process.env.TESTE_CONDOMINIO_ID ?? '1');
const SERVIDOR = fileURLToPath(new URL('./server.mjs', import.meta.url));
// A API sobe sem nenhuma variável OPENAI_*: ao abrir a fila, o lote chamaria a IA.
const SEM_IA = Object.fromEntries(Object.entries(process.env).filter(([nome]) => !nome.startsWith('OPENAI_')));

// Só banco local: o roteiro grava revisões e confirma o incidente do seed.
assert.ok(SUPABASE_URL, 'Informe SUPABASE_URL (veja o api/.env.example).');
assert.ok(['127.0.0.1', 'localhost'].includes(new URL(SUPABASE_URL).hostname), 'SUPABASE_URL precisa ser local.');

// ---------- API local, como processo filho ----------

async function portaLivre() {
  const sonda = createServer().listen(0, '127.0.0.1');
  await once(sonda, 'listening');
  const { port } = sonda.address();
  sonda.close();
  await once(sonda, 'close');
  return port;
}

async function subirApi() {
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
  assert.ok(email && senha, 'Preencha as credenciais de teste do seed (veja o cabeçalho do roteiro e api/.env.example).');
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

// ---------- Roteiro ----------

console.log(`Roteiro ORB-137 — ${new Date().toISOString()}`);
console.log(`Supabase: ${SUPABASE_URL} | condomínio do Vista: ${condominioId}\n`);

const api = await subirApi();
const tokens = {};
const criadosNoVista = [];

const pedir = async (caminho, opcoes = {}) => json(await api.pedir(caminho, { token: tokens.sindico, ...opcoes }));

async function registrar(descricao, { token = tokens.morador, local = 'Garagem, subsolo 1' } = {}) {
  const { status, corpo } = await pedir('/ocorrencias', {
    method: 'POST',
    token,
    corpo: { condominio_id: condominioId, local, descricao, id_solicitacao: randomUUID() },
  });
  assert.equal(status, 201, `Registro deveria responder 201 (veio ${status}).`);
  criadosNoVista.push(corpo.numero);
  return corpo.numero;
}

async function gravarSugestaoPrioridade(numero, nivel, motivo, token = tokens.sindico) {
  const id = Number(numero.slice(3));
  assert.ok(Number.isInteger(id) && id > 0, `Número inválido para RPC: ${numero}`);
  const cabecalho = { apikey: SUPABASE_PUBLISHABLE_KEY, Authorization: `Bearer ${token}` };

  const leitura = await fetch(`${SUPABASE_URL}/rest/v1/rpc/relato_para_prioridade?p_id=${id}`, {
    headers: cabecalho,
    signal: AbortSignal.timeout(10000),
  });
  const relatos = await leitura.json();
  assert.equal(leitura.status, 200, `relato_para_prioridade falhou em ${numero} (${leitura.status}).`);
  assert.ok(Array.isArray(relatos) && relatos.length === 1, `Relato ${numero} não encontrado pela RPC.`);

  const gravacao = await fetch(`${SUPABASE_URL}/rest/v1/rpc/registrar_sugestao_prioridade`, {
    method: 'POST',
    headers: { ...cabecalho, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      p_numero: numero,
      p_nivel: nivel,
      p_motivo: motivo,
      p_modelo: 'teste-orb-137',
      p_base: relatos[0].base,
      p_categoria: null,
      p_falha: null,
    }),
    signal: AbortSignal.timeout(10000),
  });
  const resultado = await gravacao.json();
  assert.equal(gravacao.status, 200, `registrar_sugestao_prioridade falhou em ${numero} (${gravacao.status}).`);
  assert.equal(resultado[0]?.sugestao_prioridade, nivel);
  return resultado[0];
}

const revisar = (numero, corpo, token = tokens.sindico) =>
  pedir(`/ocorrencias/${numero}/prioridade`, { method: 'PATCH', token, corpo });

const detalheOcorrencia = (numero, token = tokens.sindico) =>
  pedir(`/ocorrencias/${numero}`, { token });

async function filaCompleta(condId = condominioId, token = tokens.sindico) {
  const itens = [];
  for (let pagina = 1; ; pagina += 1) {
    const { status, corpo } = await pedir(`/ocorrencias?condominio_id=${condId}&pagina=${pagina}&por_pagina=100`, { token });
    assert.equal(status, 200);
    itens.push(...corpo.ocorrencias);
    if (pagina * corpo.por_pagina >= corpo.total) return itens;
  }
}

let numeroA;
let numeroB;
let numeroC1;
let numeroC2;
let numeroD;
let numeroE;
let numeroF;
let numeroSindico;

await caso('0. logins do seed (moradora e síndico do Vista, síndico só do Aurora, prestador ativo)', async () => {
  tokens.morador = await entrar(TESTE_EMAIL, TESTE_SENHA);
  tokens.sindico = await entrar(TESTE_EMAIL_SINDICO, TESTE_SENHA_SINDICO);
  tokens.aurora = await entrar(TESTE_EMAIL_AURORA, TESTE_SENHA_AURORA);
  tokens.prestador = await entrar(TESTE_EMAIL_PRESTADOR, TESTE_SENHA_PRESTADOR);
});

await caso('1. revisão Média → Alta (AC-0017): sobe na fila e preserva sugestão original e histórico', async () => {
  numeroA = await registrar('Teste ORB-137 A: vazamento lento no ralo perto da vaga 12.');
  numeroB = await registrar('Teste ORB-137 B: goteira persistente na área de serviço.');
  await gravarSugestaoPrioridade(numeroA, 'media', 'Vazamento no ralo.');
  await gravarSugestaoPrioridade(numeroB, 'media', 'Goteira sem risco imediato.');

  const filaAntes = await filaCompleta();
  const posAntesA = filaAntes.findIndex((o) => o.numero === numeroA);
  const posAntesB = filaAntes.findIndex((o) => o.numero === numeroB);
  assert.ok(posAntesB >= 0 && posAntesA > posAntesB, 'Antes da revisão, B (mais recente) deveria vir antes de A no mesmo nível.');

  const resp = await revisar(numeroA, {
    nivel: 'alta',
    justificativa: 'Água avançando pelo corredor.',
    versao: null,
  });
  assert.equal(resp.status, 200);
  assert.equal(resp.corpo.numero, numeroA);
  assert.equal(resp.corpo.alterado, true);
  assert.deepEqual(resp.corpo.prioridade.vigente, { nivel: 'alta', nome: 'Alta' });
  assert.equal(resp.corpo.prioridade.origem, 'sindico');
  assert.deepEqual(resp.corpo.prioridade.sugestao, {
    estado: 'sugerida',
    nivel: 'media',
    nome: 'Média',
    motivo: 'Vazamento no ralo.',
  });
  assert.equal(resp.corpo.prioridade.decisao.nivel, 'alta');
  assert.equal(resp.corpo.prioridade.decisao.justificativa, 'Água avançando pelo corredor.');
  assert.equal(resp.corpo.prioridade.decisao.autor.nome_completo, 'Sérgio Síndico Vista');
  assert.ok(Number.isInteger(resp.corpo.prioridade.versao) && resp.corpo.prioridade.versao > 0);
  assert.equal(resp.corpo.historico.length, 2);
  assert.equal(resp.corpo.historico[1].tipo, 'prioridade');
  assert.deepEqual(resp.corpo.historico[1].prioridade_anterior, { nivel: 'media', nome: 'Média' });
  assert.deepEqual(resp.corpo.historico[1].prioridade_nova, { nivel: 'alta', nome: 'Alta' });
  assert.equal(resp.corpo.historico[1].justificativa, 'Água avançando pelo corredor.');

  const filaDepois = await filaCompleta();
  const itemA = filaDepois.find((o) => o.numero === numeroA);
  const posDepoisA = filaDepois.findIndex((o) => o.numero === numeroA);
  const posDepoisB = filaDepois.findIndex((o) => o.numero === numeroB);
  assert.ok(posDepoisA >= 0 && posDepoisA < posDepoisB, 'Depois de subir para Alta, A deve vir antes de B na fila.');
  assert.deepEqual(itemA.prioridade_vigente, { nivel: 'alta', nome: 'Alta', origem: 'sindico' });

  const relido = await detalheOcorrencia(numeroA);
  assert.equal(relido.status, 200);
  assert.deepEqual(relido.corpo.prioridade, resp.corpo.prioridade);
  assert.deepEqual(relido.corpo.historico, resp.corpo.historico);
  detalhe(`${numeroA} (Alta, v${resp.corpo.prioridade.versao}) subiu da posição ${posAntesA + 1} para ${posDepoisA + 1}; ${numeroB} em ${posDepoisB + 1}`);
});

await caso('2. sem sugestão, desempate por data, sem prioridade no fim e IA posterior preserva decisão manual', async () => {
  numeroC1 = await registrar('Teste ORB-137 C1: porta de serviço rangendo.');
  numeroC2 = await registrar('Teste ORB-137 C2: pintura descascada no hall.');

  const fila1 = await filaCompleta();
  const numeros1 = fila1.map((o) => o.numero);
  const posA = numeros1.indexOf(numeroA);
  const posB = numeros1.indexOf(numeroB);
  const posC1 = numeros1.indexOf(numeroC1);
  const posC2 = numeros1.indexOf(numeroC2);
  assert.equal(fila1[posC1].prioridade_vigente, null);
  assert.equal(fila1[posC2].prioridade_vigente, null);
  assert.ok(posA < posB && posB < posC2 && posC2 < posC1, 'Sem prioridade deve ficar no fim, e C2 (mais recente) antes de C1.');

  // Desempate no mesmo nível Alta: B (mais recente que A) passa à frente de A.
  const revB = await revisar(numeroB, { nivel: 'alta', justificativa: 'Subindo para Alta no desempate.', versao: null });
  assert.equal(revB.status, 200);
  const fila2 = await filaCompleta();
  assert.ok(
    fila2.findIndex((o) => o.numero === numeroB) < fila2.findIndex((o) => o.numero === numeroA),
    'No mesmo nível Alta, B (mais recente) deve empatar na frente de A.',
  );

  // Decisão manual em relato sem sugestão grava prioridade_anterior = null e permanece após IA tardia.
  const revC1 = await revisar(numeroC1, { nivel: 'baixa', justificativa: 'Sem risco, manutenção programada.', versao: null });
  assert.equal(revC1.status, 200);
  assert.equal(revC1.corpo.alterado, true);
  assert.equal(revC1.corpo.prioridade.origem, 'sindico');
  assert.equal(revC1.corpo.historico[1].prioridade_anterior, null);
  assert.deepEqual(revC1.corpo.historico[1].prioridade_nova, { nivel: 'baixa', nome: 'Baixa' });

  await gravarSugestaoPrioridade(numeroC1, 'urgente', 'Sugestão tardia da IA.');

  const detC1 = await detalheOcorrencia(numeroC1);
  assert.equal(detC1.status, 200);
  assert.equal(detC1.corpo.prioridade.sugestao.nivel, 'urgente');
  assert.deepEqual(detC1.corpo.prioridade.vigente, { nivel: 'baixa', nome: 'Baixa' });
  assert.equal(detC1.corpo.prioridade.origem, 'sindico');

  const fila3 = await filaCompleta();
  const itemC1 = fila3.find((o) => o.numero === numeroC1);
  assert.deepEqual(itemC1.prioridade_vigente, { nivel: 'baixa', nome: 'Baixa', origem: 'sindico' });
  assert.ok(
    fila3.findIndex((o) => o.numero === numeroC1) < fila3.findIndex((o) => o.numero === numeroC2),
    'C1 (Baixa) deve ficar acima de C2 (sem prioridade).',
  );
  detalhe(`desempate Alta: ${numeroB} antes de ${numeroA} | ${numeroC1} manteve Baixa/sindico após sugestão tardia Urgente`);
});

await caso('3. confirmar mesmo nível da IA (Média → Média), repetir mesmo nível manual e reenvio idêntico', async () => {
  numeroD = await registrar('Teste ORB-137 D: interfone falhando na torre B.');
  await gravarSugestaoPrioridade(numeroD, 'media', 'Falha parcial sem risco.');

  const conf = await revisar(numeroD, {
    nivel: 'media',
    justificativa: 'Confirmo nível médio após vistoria.',
    versao: null,
  });
  assert.equal(conf.status, 200);
  assert.equal(conf.corpo.alterado, true);
  assert.equal(conf.corpo.prioridade.origem, 'sindico');
  assert.equal(conf.corpo.historico.length, 2);
  assert.deepEqual(conf.corpo.historico[1].prioridade_anterior, { nivel: 'media', nome: 'Média' });
  assert.deepEqual(conf.corpo.historico[1].prioridade_nova, { nivel: 'media', nome: 'Média' });
  const versao1 = conf.corpo.prioridade.versao;

  const repetidaManual = await revisar(numeroD, {
    nivel: 'media',
    justificativa: 'Outra justificativa que não deve substituir.',
    versao: versao1,
  });
  assert.equal(repetidaManual.status, 200);
  assert.equal(repetidaManual.corpo.alterado, false);
  assert.equal(repetidaManual.corpo.prioridade.versao, versao1);
  assert.equal(repetidaManual.corpo.prioridade.decisao.justificativa, 'Confirmo nível médio após vistoria.');
  assert.equal(repetidaManual.corpo.historico.length, 2);

  const reenvioIdentico = await revisar(numeroD, {
    nivel: 'media',
    justificativa: '  Confirmo nível médio após vistoria.  ',
    versao: null,
  });
  assert.equal(reenvioIdentico.status, 200);
  assert.equal(reenvioIdentico.corpo.alterado, false);
  assert.equal(reenvioIdentico.corpo.prioridade.versao, versao1);
  assert.equal(reenvioIdentico.corpo.historico.length, 2);
  detalhe(`${numeroD}: confirmação v${versao1} (2 eventos), repetição e reenvio preservaram justificativa e 2 eventos`);
});

await caso('4. incidente confirmado do seed + relato avulso Média → Urgente (AC-0120)', async () => {
  const pend = await pedir(`/condominios/${condominioId}/sugestoes-agrupamento`);
  assert.equal(pend.status, 200);
  assert.equal(pend.corpo.sugestoes.length, 1, 'Rode num banco com o seed recém-aplicado.');
  const [sugestao] = pend.corpo.sugestoes;
  const agrupados = sugestao.relatos.map((r) => r.numero);
  assert.equal(agrupados.length, 3);

  const conf = await pedir(`/condominios/${condominioId}/sugestoes-agrupamento/${sugestao.id}/confirmacao`, {
    method: 'POST',
    corpo: { base: sugestao.base },
  });
  assert.equal(conf.status, 200);
  assert.equal(conf.corpo.alterado, true);

  const detAgrupado = await detalheOcorrencia(agrupados[0]);
  assert.equal(detAgrupado.status, 200);
  assert.equal(detAgrupado.corpo.em_incidente, true);
  const revAgrupado = await revisar(agrupados[0], { nivel: 'urgente', justificativa: 'Tentando em agrupado.', versao: null });
  assert.deepEqual(revAgrupado, { status: 409, corpo: { error: 'prioridade_nao_revisavel' } });

  numeroE = await registrar('Teste ORB-137 E: fiação exposta na garagem perto da rampa.');
  await gravarSugestaoPrioridade(numeroE, 'media', 'Fiação aparente no subsolo.');
  const revE = await revisar(numeroE, {
    nivel: 'urgente',
    justificativa: 'Risco imediato de choque elétrico.',
    versao: null,
  });
  assert.equal(revE.status, 200);
  assert.equal(revE.corpo.alterado, true);

  const fila = await filaCompleta();
  assert.equal(fila[0].numero, numeroE, 'Relato avulso Urgente deve estar no topo da fila do síndico.');
  assert.deepEqual(fila[0].prioridade_vigente, { nivel: 'urgente', nome: 'Urgente', origem: 'sindico' });
  assert.ok(agrupados.every((n) => !fila.some((o) => o.numero === n)), 'Relatos agrupados não aparecem na fila.');

  const inc = await pedir(`/condominios/${condominioId}/incidentes`);
  assert.equal(inc.status, 200);
  assert.equal(inc.corpo.incidentes.length, 1);
  assert.deepEqual(inc.corpo.incidentes[0].relatos.map((r) => r.numero), agrupados);

  const relidoE = await detalheOcorrencia(numeroE);
  assert.equal(relidoE.status, 200);
  assert.deepEqual(relidoE.corpo.prioridade.vigente, { nivel: 'urgente', nome: 'Urgente' });
  assert.deepEqual(relidoE.corpo.historico[1].prioridade_anterior, { nivel: 'media', nome: 'Média' });
  assert.deepEqual(relidoE.corpo.historico[1].prioridade_nova, { nivel: 'urgente', nome: 'Urgente' });
  detalhe(`incidente ${conf.corpo.incidente.id}: [${agrupados.join(', ')}] | topo da fila: ${numeroE} (Urgente)`);
});

await caso('5. validações de entrada (400) e relato resolvido (409 prioridade_nao_revisavel)', async () => {
  const invalidos = [
    [{ nivel: 'alta', justificativa: '', versao: null }, 'justificativa'],
    [{ nivel: 'alta', justificativa: '   \n\t  ', versao: null }, 'justificativa'],
    [{ nivel: 'alta', justificativa: 'a'.repeat(1001), versao: null }, 'justificativa'],
    [{ nivel: 'critica', justificativa: 'Motivo.', versao: null }, 'nivel'],
    [{ nivel: 'alta', justificativa: 'Motivo.' }, 'versao'],
  ];
  for (const [corpo, campo] of invalidos) {
    const resp = await revisar(numeroA, corpo);
    assert.equal(resp.status, 400);
    assert.equal(resp.corpo.error, 'dados_invalidos');
    assert.ok(resp.corpo.campos?.[campo], `Esperava erro em campos.${campo}`);
  }

  const concl = await pedir(`/ocorrencias/${numeroC2}/conclusao`, {
    method: 'POST',
    corpo: { nota: 'Pintura refeita.' },
  });
  assert.equal(concl.status, 200);
  const revResolvida = await revisar(numeroC2, { nivel: 'alta', justificativa: 'Tentando após conclusão.', versao: null });
  assert.deepEqual(revResolvida, { status: 409, corpo: { error: 'prioridade_nao_revisavel' } });
  detalhe(`${numeroC2} concluída retornou 409 prioridade_nao_revisavel`);
});

await caso('6. permissões e isolamento (Vista × Aurora): moradora 403/recorte, prestador e Aurora 404/403', async () => {
  numeroSindico = await registrar('Teste ORB-137 S: ocorrência registrada pelo síndico.', { token: tokens.sindico });

  const patchMoradoraPropria = await revisar(numeroA, { nivel: 'baixa', justificativa: 'Autora.', versao: null }, tokens.morador);
  assert.equal(patchMoradoraPropria.status, 403);
  assert.equal(patchMoradoraPropria.corpo.error, 'sem_acesso');

  const patchMoradoraAlheia = await revisar(numeroSindico, { nivel: 'baixa', justificativa: 'Alheia.', versao: null }, tokens.morador);
  assert.equal(patchMoradoraAlheia.status, 404);

  const detMoradoraPropria = await detalheOcorrencia(numeroA, tokens.morador);
  assert.equal(detMoradoraPropria.status, 200);
  assert.equal(detMoradoraPropria.corpo.papel, 'morador');
  for (const interno of ['prioridade', 'historico', 'em_incidente', 'descricao']) {
    assert.equal(Object.hasOwn(detMoradoraPropria.corpo, interno), false, `Morador não deve ver ${interno}.`);
  }

  const filaMoradora = await filaCompleta(condominioId, tokens.morador);
  assert.ok(filaMoradora.length > 0);
  assert.ok(filaMoradora.every((o) => !Object.hasOwn(o, 'prioridade_vigente') && !Object.hasOwn(o, 'prioridade')));

  for (const [quem, token] of [['prestador', tokens.prestador], ['sindico.aurora', tokens.aurora]]) {
    const patch = await revisar(numeroA, { nivel: 'baixa', justificativa: 'Sem acesso.', versao: null }, token);
    assert.equal(patch.status, 404, `${quem} no PATCH do Vista deveria receber 404.`);
    const det = await detalheOcorrencia(numeroA, token);
    assert.equal(det.status, 404, `${quem} no detalhe do Vista deveria receber 404.`);
    const filaVista = await pedir(`/ocorrencias?condominio_id=${condominioId}`, { token });
    assert.equal(filaVista.status, 403, `${quem} na fila do Vista deveria receber 403.`);
  }

  const meusAurora = await pedir('/meus-condominios', { token: tokens.aurora });
  assert.equal(meusAurora.status, 200);
  const aurora = meusAurora.corpo.condominios.find((c) => c.nome === 'Aurora');
  assert.ok(aurora);
  const filaAurora = await filaCompleta(aurora.id, tokens.aurora);
  assert.equal(filaAurora.filter((o) => criadosNoVista.includes(o.numero)).length, 0);
  detalhe('moradora PATCH=403/detalhe sem prioridade; prestador e síndico Aurora PATCH/detalhe=404, fila Vista=403');
});

await caso('7. concorrência (duas sessões da mesma conta): 200 + 409 prioridade_alterada e histórico sem duplicidade', async () => {
  numeroF = await registrar('Teste ORB-137 F: portão automático travando no fechamento.');
  await gravarSugestaoPrioridade(numeroF, 'media', 'Portão travando.');

  const respostas = await Promise.all([
    revisar(numeroF, { nivel: 'alta', justificativa: 'Aba 1: risco de dano no motor.', versao: null }),
    revisar(numeroF, { nivel: 'urgente', justificativa: 'Aba 2: portão ficou aberto para a rua.', versao: null }),
  ]);
  const ordenadas = [...respostas].sort((a, b) => a.status - b.status);
  assert.equal(ordenadas[0].status, 200);
  assert.equal(ordenadas[1].status, 409);
  assert.deepEqual(ordenadas[1].corpo, { error: 'prioridade_alterada' });
  assert.equal(ordenadas[0].corpo.alterado, true);
  const v1 = ordenadas[0].corpo.prioridade.versao;

  const det1 = await detalheOcorrencia(numeroF);
  assert.equal(det1.status, 200);
  assert.equal(det1.corpo.historico.filter((e) => e.tipo === 'prioridade').length, 1);

  const perdedora = ordenadas[0].corpo.prioridade.vigente.nivel === 'alta'
    ? { nivel: 'urgente', justificativa: 'Aba 2: portão ficou aberto para a rua.' }
    : { nivel: 'alta', justificativa: 'Aba 1: risco de dano no motor.' };
  const reenvio = await revisar(numeroF, { ...perdedora, versao: v1 });
  assert.equal(reenvio.status, 200);
  assert.equal(reenvio.corpo.alterado, true);
  assert.equal(reenvio.corpo.historico.filter((e) => e.tipo === 'prioridade').length, 2);
  detalhe(`${numeroF}: corrida deu 200 (v${v1}) e 409 prioridade_alterada; reenvio com v${v1} gravou 2º evento`);
});

api.encerrar();

if (falhas > 0) {
  console.error(`\n${falhas} caso(s) com falha.`);
  process.exitCode = 1;
} else {
  console.log('\nRoteiro ORB-137 OK.');
}
