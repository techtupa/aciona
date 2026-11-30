import { lerPaginacao } from '../http/paginacao.mjs';
import { sendJson } from '../http/respostas.mjs';
import { SEM_LOGIN, lerToken } from '../http/token.mjs';
import { consultarSupabase } from '../supabase.mjs';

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
    sendJson(response, 400, { error: 'dados_invalidos', campos: paginacao.campos });
    return;
  }
  const { dados, total, erro } = await consultarSupabase(
    'vinculos?select=papel,condominios(id,nome,sigla)&order=condominio_id' + paginacao.intervalo,
    token, { contar: true });
  if (erro) {
    sendJson(response, erro[0], erro[1]);
    return;
  }
  const condominios = dados
    .filter((v) => v.condominios)
    .map((v) => ({ id: v.condominios.id, nome: v.condominios.nome, sigla: v.condominios.sigla, papel: v.papel }));
  sendJson(response, 200, { pagina: paginacao.pagina, por_pagina: paginacao.porPagina, total, condominios });
}

export const rotaMeusCondominios = { caminho: '/meus-condominios', metodos: { GET: listarMeusCondominios } };
