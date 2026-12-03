import { responderFalha } from '../http/falhas.mjs';
import { lerPaginacao } from '../http/paginacao.mjs';
import { sendJson } from '../http/respostas.mjs';
import { SEM_LOGIN, lerToken } from '../http/token.mjs';
import { repositorioCondominios } from './repositorio.mjs';
import { validarCondominio } from '../ocorrencias/servico.mjs';
import { criarServicoCondominios, validarBusca } from './servico.mjs';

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

// ORB-60: GET /condominios/:condominio_id/pessoas-elegiveis — quem tem área no condomínio, para o síndico escolher
// o responsável por uma ocorrência. ?busca= filtra por parte do nome. O banco recusa quem não é síndico (403).
async function listarPessoasElegiveis(request, response, parametros, trechos) {
  const token = lerToken(request);
  if (!token) {
    sendJson(response, 401, SEM_LOGIN);
    return;
  }
  const condominio = validarCondominio(trechos.condominio_id);
  const busca = validarBusca(parametros.get('busca'));
  const paginacao = lerPaginacao(parametros);
  const campos = { ...condominio.campos, ...busca.campos, ...paginacao.campos };
  if (Object.keys(campos).length > 0) {
    responderFalha(response, { falha: 'dados_invalidos', campos });
    return;
  }
  const resultado = await servico.listarPessoasElegiveis(token, condominio.condominioId, busca.busca, paginacao);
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
