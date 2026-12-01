import { responderFalha } from '../http/falhas.mjs';
import { lerPaginacao } from '../http/paginacao.mjs';
import { sendJson } from '../http/respostas.mjs';
import { SEM_LOGIN, lerToken } from '../http/token.mjs';
import { repositorioCondominios } from './repositorio.mjs';
import { criarServicoCondominios } from './servico.mjs';

const servico = criarServicoCondominios(repositorioCondominios);

// ORB-27: GET /meus-condominios — os condomínios da pessoa logada e o papel dela em cada um.
// O frontend usa para preencher o condominio_id (formulário) e o seletor do topo (fila).
async function listarMeusCondominios(request, response, parametros) {
  const token = lerToken(request);
  if (!token) {
    sendJson(response, 401, SEM_LOGIN);
    return;
  }
  const paginacao = lerPaginacao(parametros);
  if (paginacao.campos) {
    responderFalha(response, { falha: 'dados_invalidos', campos: paginacao.campos });
    return;
  }
  const resultado = await servico.listarMeusCondominios(token, paginacao);
  if (resultado.falha) {
    responderFalha(response, resultado);
    return;
  }
  sendJson(response, 200, {
    pagina: paginacao.pagina,
    por_pagina: paginacao.porPagina,
    total: resultado.total,
    condominios: resultado.condominios,
  });
}

export const rotaMeusCondominios = { caminho: '/meus-condominios', metodos: { GET: listarMeusCondominios } };
