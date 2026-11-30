import { responderFalha } from '../http/falhas.mjs';
import { sendJson } from '../http/respostas.mjs';
import { SEM_LOGIN, lerToken } from '../http/token.mjs';
import { repositorioAreas } from './repositorio.mjs';

// ORB-55: GET /areas — as áreas de atendimento ativas, cada uma com as suas categorias.
// O catálogo é o mesmo para todo mundo que está logado. É pequeno e fixo, por isso vem inteiro, sem paginação.
async function listarAreas(request, response) {
  const token = lerToken(request);
  if (!token) {
    sendJson(response, 401, SEM_LOGIN);
    return;
  }
  const { dados, falha } = await repositorioAreas.listarAreas(token);
  if (falha) {
    responderFalha(response, { falha });
    return;
  }
  sendJson(response, 200, { total: dados.length, areas: dados });
}

export const rotaAreas = { caminho: '/areas', metodos: { GET: listarAreas } };
