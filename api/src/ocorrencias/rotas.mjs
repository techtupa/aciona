import { supabaseKey, supabaseUrl } from '../config.mjs';
import { lerJson } from '../http/corpo.mjs';
import { lerPaginacao } from '../http/paginacao.mjs';
import { sendJson } from '../http/respostas.mjs';
import { SEM_LOGIN, lerToken } from '../http/token.mjs';
import { consultarSupabase } from '../supabase.mjs';

const FORMATO_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FORMATO_CATEGORIA = /^[a-z_]{1,30}$/;

const SEM_ACESSO = { error: 'sem_acesso', mensagem: 'Sua conta não tem acesso a este condomínio.' };
const FALHA_GRAVACAO = { error: 'falha_gravacao', mensagem: 'Não foi possível salvar agora. Tente de novo.', recuperavel: true };

// Confere os campos do formulário. Devolve as mensagens por campo,
// para o formulário mostrar cada erro embaixo do campo certo.
function validarOcorrencia(dados) {
  const campos = {};
  const texto = (valor) => (typeof valor === 'string' ? valor.trim() : '');

  if (!Number.isInteger(dados?.condominio_id) || dados.condominio_id <= 0) {
    campos.condominio_id = 'Informe o condomínio.';
  }
  const local = texto(dados?.local);
  if (!local) campos.local = 'Informe o local do problema.';
  else if (local.length > 120) campos.local = 'Use no máximo 120 caracteres.';

  const descricao = texto(dados?.descricao);
  if (!descricao) campos.descricao = 'Descreva o problema.';
  else if (descricao.length > 2000) campos.descricao = 'Use no máximo 2000 caracteres.';

  const categoria = dados?.categoria ?? null;
  if (categoria !== null && (typeof categoria !== 'string' || !FORMATO_CATEGORIA.test(categoria))) {
    campos.categoria = 'Tópico inválido.';
  }
  if (typeof dados?.id_solicitacao !== 'string' || !FORMATO_UUID.test(dados.id_solicitacao)) {
    campos.id_solicitacao = 'Identificador de envio ausente ou inválido.';
  }

  if (Object.keys(campos).length > 0) return { campos };
  return {
    ocorrencia: {
      p_condominio_id: dados.condominio_id,
      p_local: local,
      p_descricao: descricao,
      p_categoria: categoria,
      p_origem: 'formulario',
      p_id_solicitacao: dados.id_solicitacao,
    },
  };
}

// Traduz o erro do banco (via Supabase) para uma resposta que o formulário entende.
function traduzirErroDoBanco(status, erro) {
  const codigo = erro?.code;
  if (status === 401 || codigo === 'PGRST301' || codigo === 'PGRST303') {
    return [401, { error: 'sessao_invalida', mensagem: 'Sua sessão expirou. Entre de novo.' }];
  }
  if (codigo === '42501') {
    return [403, SEM_ACESSO];
  }
  if (codigo === '23503') {
    const campo = String(erro?.details ?? erro?.message ?? '').includes('categoria') ? 'categoria' : 'condominio_id';
    const mensagem = campo === 'categoria' ? 'Tópico inválido.' : 'Condomínio não encontrado.';
    return [400, { error: 'dados_invalidos', campos: { [campo]: mensagem } }];
  }
  if (codigo === '23514' || codigo === '22001') {
    return [400, { error: 'dados_invalidos', mensagem: 'Confira o local e a descrição.' }];
  }
  return [503, FALHA_GRAVACAO];
}

// ORB-27: GET /ocorrencias?condominio_id=1 — a fila do condomínio, mais recentes primeiro.
// Síndico recebe a fila inteira; morador recebe só os chamados dele (regra do ORB-18, na RLS).
async function listarOcorrencias(request, response, parametros) {
  const token = lerToken(request);
  if (!token) {
    sendJson(response, 401, SEM_LOGIN);
    return;
  }
  const texto = parametros.get('condominio_id') ?? '';
  const condominioId = /^[1-9][0-9]{0,8}$/.test(texto) ? Number(texto) : null;
  if (!condominioId) {
    sendJson(response, 400, { error: 'dados_invalidos', campos: { condominio_id: 'Informe o condomínio.' } });
    return;
  }
  const paginacao = lerPaginacao(parametros);
  if (paginacao.campos) {
    sendJson(response, 400, { error: 'dados_invalidos', campos: paginacao.campos });
    return;
  }

  // 1. A pessoa tem vínculo com esse condomínio? (a RLS só mostra os vínculos dela)
  const vinculo = await consultarSupabase(`vinculos?select=papel&condominio_id=eq.${condominioId}`, token);
  if (vinculo.erro) {
    sendJson(response, vinculo.erro[0], vinculo.erro[1]);
    return;
  }
  if (vinculo.dados.length === 0) {
    sendJson(response, 403, SEM_ACESSO);
    return;
  }

  // 2. A fila, pela view do ORB-25 (security_invoker: a RLS vale aqui também)
  const fila = await consultarSupabase(
    `fila_ocorrencias?select=numero,categoria,local,resumo,status,origem,criado_em`
      + `&condominio_id=eq.${condominioId}&order=criado_em.desc,id.desc` + paginacao.intervalo,
    token, { contar: true });
  if (fila.erro) {
    sendJson(response, fila.erro[0], fila.erro[1]);
    return;
  }
  sendJson(response, 200, {
    condominio_id: condominioId,
    papel: vinculo.dados[0].papel,
    pagina: paginacao.pagina,
    por_pagina: paginacao.porPagina,
    total: fila.total,
    ocorrencias: fila.dados,
  });
}

async function registrarOcorrencia(request, response) {
  // 1. Quem está enviando? (sessão do Supabase Auth, enviada pelo frontend)
  const token = lerToken(request);
  if (!token) {
    sendJson(response, 401, { error: 'nao_autenticado', mensagem: 'Entre na sua conta para registrar.' });
    return;
  }

  // 2. O que foi enviado está certo?
  const lido = await lerJson(request);
  if (lido.erro) {
    sendJson(response, lido.erro, lido.corpo);
    return;
  }
  const { campos, ocorrencia } = validarOcorrencia(lido.dados);
  if (campos) {
    sendJson(response, 400, { error: 'dados_invalidos', campos });
    return;
  }

  if (!supabaseUrl || !supabaseKey) {
    console.error('SUPABASE_URL ou SUPABASE_PUBLISHABLE_KEY não configurados');
    sendJson(response, 503, FALHA_GRAVACAO);
    return;
  }

  // 3. Grava pelo banco, NO NOME da pessoa: a RLS decide se ela pode gravar nesse condomínio.
  let resposta;
  try {
    resposta = await fetch(`${supabaseUrl}/rest/v1/rpc/registrar_ocorrencia`, {
      method: 'POST',
      headers: {
        apikey: supabaseKey,
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(ocorrencia),
      signal: AbortSignal.timeout(8000),
    });
  } catch (erro) {
    console.error('Falha ao falar com o Supabase:', erro.message);
    sendJson(response, 503, FALHA_GRAVACAO);
    return;
  }

  const corpo = await resposta.json().catch(() => null);
  if (!resposta.ok) {
    const [status, erro] = traduzirErroDoBanco(resposta.status, corpo);
    if (status === 503) console.error('Erro do banco ao gravar:', resposta.status, corpo);
    sendJson(response, status, erro);
    return;
  }

  // 4. Só depois de salvo devolve o número para a tela de confirmação.
  const registro = Array.isArray(corpo) ? corpo[0] : null;
  if (!registro?.numero) {
    // o identificador já foi usado num registro que esta conta não enxerga
    sendJson(response, 409, { error: 'conflito', mensagem: 'Gere um novo envio e tente de novo.' });
    return;
  }
  sendJson(response, registro.ja_existia ? 200 : 201, { numero: registro.numero, ja_existia: registro.ja_existia });
}

export const rotaOcorrencias = {
  caminho: '/ocorrencias',
  metodos: { GET: listarOcorrencias, POST: registrarOcorrencia },
};
