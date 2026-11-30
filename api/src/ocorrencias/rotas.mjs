import { lerJson } from '../http/corpo.mjs';
import { responderFalha } from '../http/falhas.mjs';
import { lerPaginacao } from '../http/paginacao.mjs';
import { sendJson } from '../http/respostas.mjs';
import { SEM_LOGIN, lerToken } from '../http/token.mjs';
import { repositorioOcorrencias } from './repositorio.mjs';
import { criarServicoOcorrencias, validarCondominio } from './servico.mjs';

const servico = criarServicoOcorrencias(repositorioOcorrencias);

// ORB-27: GET /ocorrencias?condominio_id=1 — a fila do condomínio, mais recentes primeiro.
async function listarOcorrencias(request, response, parametros) {
  const token = lerToken(request);
  if (!token) {
    sendJson(response, 401, SEM_LOGIN);
    return;
  }
  const { condominioId, campos } = validarCondominio(parametros.get('condominio_id'));
  if (campos) {
    responderFalha(response, { falha: 'dados_invalidos', campos });
    return;
  }
  const paginacao = lerPaginacao(parametros);
  if (paginacao.campos) {
    responderFalha(response, { falha: 'dados_invalidos', campos: paginacao.campos });
    return;
  }
  const resultado = await servico.listarFila(token, condominioId, paginacao);
  if (resultado.falha) {
    responderFalha(response, resultado);
    return;
  }
  sendJson(response, 200, {
    condominio_id: condominioId,
    papel: resultado.papel,
    pagina: paginacao.pagina,
    por_pagina: paginacao.porPagina,
    total: resultado.total,
    ocorrencias: resultado.ocorrencias,
  });
}

// ORB-26: POST /ocorrencias — registra o chamado enviado pelo formulário.
async function registrarOcorrencia(request, response) {
  // Quem está enviando? (sessão do Supabase Auth, enviada pelo frontend)
  const token = lerToken(request);
  if (!token) {
    sendJson(response, 401, { error: 'nao_autenticado', mensagem: 'Entre na sua conta para registrar.' });
    return;
  }
  const lido = await lerJson(request);
  if (lido.erro) {
    sendJson(response, lido.erro, lido.corpo);
    return;
  }
  const resultado = await servico.registrar(token, lido.dados);
  if (resultado.falha) {
    responderFalha(response, resultado);
    return;
  }
  sendJson(response, resultado.registro.ja_existia ? 200 : 201, resultado.registro);
}

export const rotaOcorrencias = {
  caminho: '/ocorrencias',
  metodos: { GET: listarOcorrencias, POST: registrarOcorrencia },
};
