import { idiomaDoPedido } from '../http/idioma.mjs';
import { ia } from '../config.mjs';
import { lerJson } from '../http/corpo.mjs';
import { responderFalha } from '../http/falhas.mjs';
import { lerPaginacao } from '../http/paginacao.mjs';
import { sendJson } from '../http/respostas.mjs';
import { SEM_LOGIN, lerToken } from '../http/token.mjs';
import { criarIntegracaoIa } from '../integracoes/ia.mjs';
import { repositorioOcorrencias } from './repositorio.mjs';
import { criarServicoOcorrencias, validarCondominio } from './servico.mjs';

const servico = criarServicoOcorrencias(repositorioOcorrencias, criarIntegracaoIa(ia), {
  timeoutPerguntasMs: ia.timeoutPerguntasMs,
});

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

  // ORB-98: com a fila já respondida, o síndico que abre a primeira página dispara o lote de sugestões
  // pendentes, sem esperar. O lote nunca rejeita; o catch é só a última proteção do processo.
  if (resultado.papel === 'sindico' && paginacao.pagina === 1) {
    servico.recuperarSugestoes(token, condominioId, idiomaDoPedido(request))
      .catch((erro) => console.error('Lote de sugestões: erro inesperado.', erro?.message));
  }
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

// Sugestão de até 2 perguntas complementares antes do registro (stateless).
async function sugerirPerguntas(request, response) {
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
  const resultado = await servico.sugerirPerguntas(token, lido.dados, idiomaDoPedido(request));
  if (resultado.falha) {
    responderFalha(response, resultado);
    return;
  }
  sendJson(response, 200, resultado.resposta);
}

// ORB-87: POST /ocorrencias/{numero}/sugestao-categoria — o front chama logo depois do registro, sem corpo
// e sem esperar a resposta. A API lê o relato do banco, pede a sugestão à IA e grava.
async function sugerirCategoria(request, response, parametros, { numero }) {
  const token = lerToken(request);
  if (!token) {
    sendJson(response, 401, SEM_LOGIN);
    return;
  }
  const resultado = await servico.sugerirCategoria(token, numero, { idioma: idiomaDoPedido(request) });
  if (resultado.falha) {
    responderFalha(response, resultado);
    return;
  }
  sendJson(response, 200, resultado.resposta);

  // ORB-119: com a categoria já respondida (sugerida, decidida ou a_classificar), pede a prioridade, que lê a
  // categoria que vale. Fica aqui, e não no serviço, para o lote da fila (ORB-98) não encadear. O resultado
  // não muda a resposta: falha vai só para o log.
  servico.sugerirPrioridade(token, numero, { origem: 'rota_categoria', idioma: idiomaDoPedido(request) })
    .then((prioridade) => {
      if (prioridade.falha) console.error('Prioridade encadeada: falha em', numero, prioridade.falha);
    })
    .catch((erro) => console.error('Prioridade encadeada: erro inesperado.', erro?.message));
}

// ORB-95: POST /ocorrencias/{numero}/sugestao-prioridade — a rota de categoria já encadeia a prioridade
// (ORB-119); esta continua para pedir de novo (ORB-102) e para os testes. Sem corpo: a API lê relato,
// complementos e a categoria que vale do banco, pede a prioridade à IA e grava.
async function sugerirPrioridade(request, response, parametros, { numero }) {
  const token = lerToken(request);
  if (!token) {
    sendJson(response, 401, SEM_LOGIN);
    return;
  }
  const resultado = await servico.sugerirPrioridade(token, numero, { idioma: idiomaDoPedido(request) });
  if (resultado.falha) {
    responderFalha(response, resultado);
    return;
  }
  sendJson(response, 200, resultado.resposta);
}

// ORB-87: PATCH /ocorrencias/{numero}/categoria — o síndico confirma ou corrige: { "categoria": "<slug>" }.
async function classificarOcorrencia(request, response, parametros, { numero }) {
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
  const resultado = await servico.classificar(token, numero, lido.dados);
  if (resultado.falha) {
    responderFalha(response, resultado);
    return;
  }
  sendJson(response, 200, resultado.resposta);
}

// ORB-120 / ORB-144: GET /ocorrencias/{numero} — detalhe da ocorrência, para síndico e morador.
async function consultarOcorrencia(request, response, parametros, { numero }) {
  const token = lerToken(request);
  if (!token) {
    sendJson(response, 401, SEM_LOGIN);
    return;
  }
  const resultado = await servico.consultarDetalhe(token, numero);
  if (resultado.falha) {
    responderFalha(response, resultado);
    return;
  }
  sendJson(response, 200, resultado.resposta);
}

// ORB-116: GET /ocorrencias/{numero}/encaminhamento — o responsável atual e quem encaminhou, para o síndico.
async function consultarEncaminhamento(request, response, parametros, { numero }) {
  const token = lerToken(request);
  if (!token) {
    sendJson(response, 401, SEM_LOGIN);
    return;
  }
  const resultado = await servico.consultarEncaminhamento(token, numero);
  if (resultado.falha) {
    responderFalha(response, resultado);
    return;
  }
  sendJson(response, 200, resultado.resposta);
}

// ORB-116: PUT /ocorrencias/{numero}/encaminhamento — { "acao": "assumir" } ou
// { "acao": "delegar", "usuario_id": "<uuid>" }.
async function encaminharOcorrencia(request, response, parametros, { numero }) {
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
  const resultado = await servico.encaminhar(token, numero, lido.dados);
  if (resultado.falha) {
    responderFalha(response, resultado);
    return;
  }
  sendJson(response, 200, resultado.resposta);
}

// ORB-133: POST /ocorrencias/{numero}/conclusao — { "nota": "..." }. O síndico ou o responsável conclui.
async function concluirOcorrencia(request, response, parametros, { numero }) {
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
  const resultado = await servico.concluir(token, numero, lido.dados);
  if (resultado.falha) {
    responderFalha(response, resultado);
    return;
  }
  sendJson(response, 200, resultado.resposta);
}

// ORB-135: PATCH /ocorrencias/{numero}/prioridade — { "nivel", "justificativa", "versao" }.
async function revisarPrioridade(request, response, parametros, { numero }) {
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
  const resultado = await servico.revisarPrioridade(token, numero, lido.dados);
  if (resultado.falha) {
    responderFalha(response, resultado);
    return;
  }
  sendJson(response, 200, resultado.resposta);
}

export const rotaOcorrencias = {
  caminho: '/ocorrencias',
  metodos: { GET: listarOcorrencias, POST: registrarOcorrencia },
};

export const rotaSugestaoPerguntas = {
  caminho: '/ocorrencias/sugestao-perguntas',
  metodos: { POST: sugerirPerguntas },
};

export const rotaDetalhe = {
  caminho: '/ocorrencias/:numero',
  metodos: { GET: consultarOcorrencia },
};

export const rotaSugestaoCategoria = {
  caminho: '/ocorrencias/:numero/sugestao-categoria',
  metodos: { POST: sugerirCategoria },
};

export const rotaSugestaoPrioridade = {
  caminho: '/ocorrencias/:numero/sugestao-prioridade',
  metodos: { POST: sugerirPrioridade },
};

export const rotaPrioridade = {
  caminho: '/ocorrencias/:numero/prioridade',
  metodos: { PATCH: revisarPrioridade },
};

export const rotaCategoria = {
  caminho: '/ocorrencias/:numero/categoria',
  metodos: { PATCH: classificarOcorrencia },
};

export const rotaEncaminhamento = {
  caminho: '/ocorrencias/:numero/encaminhamento',
  metodos: { GET: consultarEncaminhamento, PUT: encaminharOcorrencia },
};

export const rotaConclusao = {
  caminho: '/ocorrencias/:numero/conclusao',
  metodos: { POST: concluirOcorrencia },
};
