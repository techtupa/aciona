import { responderFalha } from '../http/falhas.mjs';
import { sendJson } from '../http/respostas.mjs';
import { SEM_LOGIN, lerToken } from '../http/token.mjs';
import { repositorioPerfis } from './repositorio.mjs';

// ORB-116: GET /meu-perfil — o nome de quem está logado, ou null sem perfil.
async function consultarMeuPerfil(request, response) {
  const token = lerToken(request);
  if (!token) {
    sendJson(response, 401, SEM_LOGIN);
    return;
  }
  const { dados, falha } = await repositorioPerfis.buscarMeuPerfil(token);
  if (falha) {
    responderFalha(response, { falha });
    return;
  }
  sendJson(response, 200, { nome_completo: dados[0]?.nome_completo ?? null });
}

export const rotaPerfil = { caminho: '/meu-perfil', metodos: { GET: consultarMeuPerfil } };
