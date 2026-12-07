import { lerJson } from '../http/corpo.mjs';
import { responderFalha } from '../http/falhas.mjs';
import { lerPaginacao } from '../http/paginacao.mjs';
import { sendJson } from '../http/respostas.mjs';
import { SEM_LOGIN, lerToken } from '../http/token.mjs';
import { repositorioCondominios } from './repositorio.mjs';
import { validarCondominio } from '../ocorrencias/servico.mjs';
import {
  criarServicoCondominios, validarArea, validarBusca, validarCorpoDoResponsavel, validarDesignacao, validarFiltroDeArea,
  validarPapel,
} from './servico.mjs';

const servico = criarServicoCondominios(repositorioCondominios);

// ORB-27: GET /meus-condominios — os condomínios da pessoa logada e o papel dela em cada um.
// O frontend usa para preencher o condominio_id (formulário) e o seletor do topo (fila).
// ORB-116: ?papel= opcional (sindico, morador ou prestador, separados por vírgula).
async function listarMeusCondominios(request, response, parametros) {
  const token = lerToken(request);
  if (!token) {
    sendJson(response, 401, SEM_LOGIN);
    return;
  }
  const papel = validarPapel(parametros.get('papel'));
  const paginacao = lerPaginacao(parametros);
  const campos = { ...papel.campos, ...paginacao.campos };
  if (Object.keys(campos).length > 0) {
    responderFalha(response, { falha: 'dados_invalidos', campos });
    return;
  }
  const resultado = await servico.listarMeusCondominios(token, paginacao, papel.papeis);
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

// ORB-60: GET /condominios/:condominio_id/pessoas-elegiveis — quem tem área no condomínio, para o síndico escolher
// o responsável por uma ocorrência. ?busca= filtra por parte do nome. O banco recusa quem não é síndico (403).
// ORB-116: ?area_id= filtra pela área; ?area_primeiro= mantém todos e põe quem atende a área na frente.
async function listarPessoasElegiveis(request, response, parametros, trechos) {
  const token = lerToken(request);
  if (!token) {
    sendJson(response, 401, SEM_LOGIN);
    return;
  }
  const condominio = validarCondominio(trechos.condominio_id);
  const busca = validarBusca(parametros.get('busca'));
  const area = validarFiltroDeArea(parametros.get('area_id'), parametros.get('area_primeiro'));
  const paginacao = lerPaginacao(parametros);
  const campos = { ...condominio.campos, ...busca.campos, ...area.campos, ...paginacao.campos };
  if (Object.keys(campos).length > 0) {
    responderFalha(response, { falha: 'dados_invalidos', campos });
    return;
  }
  const resultado = await servico.listarPessoasElegiveis(
    token, condominio.condominioId, { busca: busca.busca, ...area }, paginacao);
  if (resultado.falha) {
    responderFalha(response, resultado);
    return;
  }
  sendJson(response, 200, {
    condominio_id: condominio.condominioId,
    pagina: paginacao.pagina,
    por_pagina: paginacao.porPagina,
    total: resultado.total,
    pessoas: resultado.pessoas,
  });
}

export const rotaPessoasElegiveis = {
  caminho: '/condominios/:condominio_id/pessoas-elegiveis',
  metodos: { GET: listarPessoasElegiveis },
};

// ORB-57: GET /condominios/:condominio_id/responsaveis — as áreas ativas do catálogo, cada uma com o responsável
// vigente ou sem ele, para o síndico configurar e para o encaminhamento. Sem paginação: o catálogo é pequeno e fixo.
// O banco recusa quem não é síndico do condomínio (403).
async function listarResponsaveis(request, response, parametros, trechos) {
  const token = lerToken(request);
  if (!token) {
    sendJson(response, 401, SEM_LOGIN);
    return;
  }
  const condominio = validarCondominio(trechos.condominio_id);
  if (condominio.campos) {
    responderFalha(response, { falha: 'dados_invalidos', campos: condominio.campos });
    return;
  }
  const resultado = await servico.listarResponsaveis(token, condominio.condominioId);
  if (resultado.falha) {
    responderFalha(response, resultado);
    return;
  }
  sendJson(response, 200, { condominio_id: condominio.condominioId, areas: resultado.areas });
}

export const rotaResponsaveis = {
  caminho: '/condominios/:condominio_id/responsaveis',
  metodos: { GET: listarResponsaveis },
};

// ORB-57: PUT /condominios/:condominio_id/areas/:area_id/responsavel — associa ou substitui o responsável da área:
// { "usuario_id": "<uuid>", "designacao_atual_id": <inteiro | null> }. O designacao_atual_id é a designação que o
// cliente viu (null se a área estava sem responsável): se mudou desde então, o banco recusa e a resposta é 409.
async function definirResponsavel(request, response, parametros, trechos) {
  const token = lerToken(request);
  if (!token) {
    sendJson(response, 401, SEM_LOGIN);
    return;
  }
  const lido = await lerJson(request);
  if (lido.erro) {
    sendJson(response, lido.erro, lido.corpo);
    return;
  }
  const condominio = validarCondominio(trechos.condominio_id);
  const area = validarArea(trechos.area_id);
  const corpo = validarCorpoDoResponsavel(lido.dados);
  const campos = { ...condominio.campos, ...area.campos, ...corpo.campos };
  if (Object.keys(campos).length > 0) {
    responderFalha(response, { falha: 'dados_invalidos', campos });
    return;
  }
  const resultado = await servico.definirResponsavel(
    token, condominio.condominioId, area.areaId, corpo.usuarioId, corpo.designacaoAtualId);
  if (resultado.falha) {
    responderFalha(response, resultado);
    return;
  }
  sendJson(response, 200, {
    condominio_id: condominio.condominioId, area_id: area.areaId, responsavel: resultado.responsavel, alterado: resultado.alterado,
  });
}

// ORB-57: DELETE /condominios/:condominio_id/areas/:area_id/responsavel?designacao_id= — desassocia o responsável.
// Sem corpo: a designação que o cliente viu vai na consulta. A linha fecha e o histórico fica no banco.
async function desassociarResponsavel(request, response, parametros, trechos) {
  const token = lerToken(request);
  if (!token) {
    sendJson(response, 401, SEM_LOGIN);
    return;
  }
  const condominio = validarCondominio(trechos.condominio_id);
  const area = validarArea(trechos.area_id);
  const designacao = validarDesignacao(parametros.get('designacao_id'));
  const campos = { ...condominio.campos, ...area.campos, ...designacao.campos };
  if (Object.keys(campos).length > 0) {
    responderFalha(response, { falha: 'dados_invalidos', campos });
    return;
  }
  const resultado = await servico.desassociarResponsavel(
    token, condominio.condominioId, area.areaId, designacao.designacaoId);
  if (resultado.falha) {
    responderFalha(response, resultado);
    return;
  }
  sendJson(response, 200, {
    condominio_id: condominio.condominioId, area_id: area.areaId, responsavel: null, alterado: resultado.alterado,
  });
}

export const rotaResponsavelDaArea = {
  caminho: '/condominios/:condominio_id/areas/:area_id/responsavel',
  metodos: { PUT: definirResponsavel, DELETE: desassociarResponsavel },
};
