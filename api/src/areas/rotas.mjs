import { sendJson } from '../http/respostas.mjs';
import { SEM_LOGIN, lerToken } from '../http/token.mjs';
import { consultarSupabase } from '../supabase.mjs';

// ORB-55: GET /areas — as áreas de atendimento ativas, cada uma com as suas categorias.
// O catálogo é o mesmo para todo mundo que está logado. É pequeno e fixo, por isso vem inteiro, sem paginação.
async function listarAreas(request, response) {
  const token = lerToken(request);
  if (!token) {
    sendJson(response, 401, SEM_LOGIN);
    return;
  }
  const { dados, erro } = await consultarSupabase(
    'areas_atendimento?select=id,slug,nome,categorias(slug,nome)&ativo=eq.true&order=nome&categorias.order=ordem',
    token);
  if (erro) {
    sendJson(response, erro[0], erro[1]);
    return;
  }
  sendJson(response, 200, { total: dados.length, areas: dados });
}

export const rotaAreas = { caminho: '/areas', metodos: { GET: listarAreas } };
