import { revision } from '../config.mjs';
import { sendJson } from '../http/respostas.mjs';

// O deploy e o smoke conferem status, service e revision.
function responderSaude(request, response) {
  sendJson(response, 200, { status: 'ok', service: 'aciona-api', revision });
}

export const rotaSaude = { caminho: '/health', cors: false, metodos: { GET: responderSaude } };
