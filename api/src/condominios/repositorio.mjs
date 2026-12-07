import { consultar, gravarPorRpc } from '../supabase.mjs';

export const repositorioCondominios = {
  // Os vínculos da pessoa (a RLS só mostra os dela), cada um com o seu condomínio.
  // ORB-116: com papeis, o banco filtra antes de paginar e contar.
  listarVinculos: (token, paginacao, papeis) => consultar(
    'vinculos?select=papel,condominios(id,nome,sigla)'
      + `${papeis ? `&papel=in.(${papeis.join(',')})` : ''}&order=condominio_id`,
    token, { paginacao }),

  // ORB-60: a função do banco confere se a pessoa é síndico do condomínio e devolve a recusa (42501) ao serviço.
  // ORB-116: a ordem vai explícita, para a página não depender da ordem interna da função.
  // Sem select de propósito: a ordem depende de atende_area, que o PostgREST só ordena se devolver; o serviço o retira.
  listarPessoasElegiveis: (token, condominioId, { busca, areaId, areaPrimeiro }, paginacao) => consultar(
    `rpc/pessoas_elegiveis?p_condominio_id=${condominioId}`
      + `${busca === null ? '' : `&p_busca=${encodeURIComponent(busca)}`}`
      + `${areaId ? `&p_area_id=${areaId}` : ''}${areaPrimeiro ? `&p_area_primeiro=${areaPrimeiro}` : ''}`
      + '&order=atende_area.desc,nome_completo.asc,usuario_id.asc',
    token, { paginacao, devolverRecusa: true }),

  // ORB-57: a função do banco confere se a pessoa é síndico do condomínio (42501) e lista as áreas ativas, sem paginar.
  listarResponsaveis: (token, condominioId) => consultar(
    `rpc/listar_responsaveis?p_condominio_id=${condominioId}`, token, { devolverRecusa: true }),

  // ORB-57: o banco confere síndico e conta ativa, a elegibilidade e a designação atual que o cliente viu,
  // e devolve a recusa (42501, P0002, 22023, 23514 ou 23505) ao serviço.
  definirResponsavel: (token, condominioId, areaId, usuarioId, designacaoAtualId) => gravarPorRpc('definir_responsavel', {
    p_condominio_id: condominioId, p_area_id: areaId, p_usuario_id: usuarioId, p_designacao_atual_id: designacaoAtualId,
  }, token),

  desassociarResponsavel: (token, condominioId, areaId, designacaoId) => gravarPorRpc('desassociar_responsavel', {
    p_condominio_id: condominioId, p_area_id: areaId, p_designacao_id: designacaoId,
  }, token),
};
