import { ia, origemPermitida, arquivoCotaDemo } from '../config.mjs';
import { criarIntegracaoIa } from '../integracoes/ia.mjs';
import { idiomaDoPedido } from '../http/idioma.mjs';
import { lerJson } from '../http/corpo.mjs';
import { sendJson } from '../http/respostas.mjs';
import { avaliar } from './servico.mjs';

const config = {
  arquivo: arquivoCotaDemo,
  origem: origemPermitida,
  ia: criarIntegracaoIa({ ...ia, maxTokens: 256 }),
};

async function sugerir(request, response) {
  if (request.headers.origin !== origemPermitida || request.headers.authorization || request.headers.cookie) {
    return sendJson(response, 403, { error: 'sem_acesso' });
  }
  const lido = await lerJson(request);
  if (lido.erro) return sendJson(response, lido.erro, lido.corpo);
  const { status, dados } = await avaliar(config, request.headers.origin, lido.dados, idiomaDoPedido(request));
  return sendJson(response, status, dados ?? { error: status === 429 ? 'limite_demo' : 'demo_indisponivel' });
}

export const rotaDemo = { caminho: '/demo/ia', metodos: { POST: sugerir } };
