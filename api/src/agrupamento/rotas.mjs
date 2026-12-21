import { idiomaDoPedido } from '../http/idioma.mjs';
import { ia } from '../config.mjs';
import { lerJson } from '../http/corpo.mjs';
import { responderFalha } from '../http/falhas.mjs';
import { sendJson } from '../http/respostas.mjs';
import { SEM_LOGIN, lerToken } from '../http/token.mjs';
import { criarIntegracaoIa } from '../integracoes/ia.mjs';
import { validarCondominio } from '../ocorrencias/servico.mjs';
import { repositorioAgrupamento } from './repositorio.mjs';
import { criarServicoAgrupamento, validarBase, validarSugestao } from './servico.mjs';

// PR 2: a IA do analisar, com a mesma configuração da categoria e da prioridade (prazo de 10 s).
const servico = criarServicoAgrupamento(repositorioAgrupamento, criarIntegracaoIa(ia));

// ORB-91: o token e o condomínio do caminho, comuns às 5 rotas. Devolve null se já respondeu.
function lerPedido(request, response, trechos) {
  const token = lerToken(request);
  if (!token) {
    sendJson(response, 401, SEM_LOGIN);
    return null;
  }
  const condominio = validarCondominio(trechos.condominio_id);
  if (condominio.campos) {
    responderFalha(response, { falha: 'dados_invalidos', campos: condominio.campos });
    return null;
  }
  return { token, condominioId: condominio.condominioId };
}

function responder(response, resultado, corpo) {
  if (resultado.falha) {
    responderFalha(response, resultado);
    return;
  }
  sendJson(response, 200, corpo);
}

// GET /condominios/{condominio_id}/sugestoes-agrupamento — as pendentes, das mais recentes às mais antigas.
async function listarSugestoes(request, response, parametros, trechos) {
  const pedido = lerPedido(request, response, trechos);
  if (!pedido) return;
  const resultado = await servico.listarSugestoes(pedido.token, pedido.condominioId);
  responder(response, resultado, { condominio_id: pedido.condominioId, sugestoes: resultado.sugestoes });
}

// POST /condominios/{condominio_id}/sugestoes-agrupamento/analisar — sem corpo. analisada é true só quando a IA respondeu.
async function analisar(request, response, parametros, trechos) {
  const pedido = lerPedido(request, response, trechos);
  if (!pedido) return;
  const resultado = await servico.analisar(pedido.token, pedido.condominioId, idiomaDoPedido(request));
  responder(response, resultado, { analisada: resultado.analisada, sugestoes: resultado.sugestoes });
}

// POST .../sugestoes-agrupamento/{sugestao_id}/confirmacao e .../rejeicao — { "base": "..." }.
// Ordem: token, tipo e tamanho do corpo, JSON, condomínio, sugestão, base e, por último, o banco.
function decidir(acao) {
  return async (request, response, parametros, trechos) => {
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
    if (condominio.campos) {
      responderFalha(response, { falha: 'dados_invalidos', campos: condominio.campos });
      return;
    }
    const sugestao = validarSugestao(trechos.sugestao_id);
    if (sugestao.falha) {
      responderFalha(response, sugestao.falha);
      return;
    }
    const base = validarBase(lido.dados);
    if (base.campos) {
      responderFalha(response, { falha: 'dados_invalidos', campos: base.campos });
      return;
    }
    const resultado = await servico[acao](token, condominio.condominioId, sugestao.sugestaoId, base.base);
    responder(response, resultado, resultado.resposta);
  };
}

// GET /condominios/{condominio_id}/incidentes — os ativos, dos mais recentes aos mais antigos, com quem confirmou.
async function listarIncidentes(request, response, parametros, trechos) {
  const pedido = lerPedido(request, response, trechos);
  if (!pedido) return;
  const resultado = await servico.listarIncidentes(pedido.token, pedido.condominioId);
  responder(response, resultado, { condominio_id: pedido.condominioId, incidentes: resultado.incidentes });
}

export const rotaSugestoesAgrupamento = {
  caminho: '/condominios/:condominio_id/sugestoes-agrupamento',
  metodos: { GET: listarSugestoes },
};
export const rotaAnalisarAgrupamento = {
  caminho: '/condominios/:condominio_id/sugestoes-agrupamento/analisar',
  metodos: { POST: analisar },
};
export const rotaConfirmacaoAgrupamento = {
  caminho: '/condominios/:condominio_id/sugestoes-agrupamento/:sugestao_id/confirmacao',
  metodos: { POST: decidir('confirmar') },
};
export const rotaRejeicaoAgrupamento = {
  caminho: '/condominios/:condominio_id/sugestoes-agrupamento/:sugestao_id/rejeicao',
  metodos: { POST: decidir('rejeitar') },
};
export const rotaIncidentes = { caminho: '/condominios/:condominio_id/incidentes', metodos: { GET: listarIncidentes } };
