import { consultar } from '../supabase.mjs';

export const repositorioCondominios = {
  // Os vínculos da pessoa (a RLS só mostra os dela), cada um com o seu condomínio.
  listarVinculos: (token, paginacao) => consultar(
    'vinculos?select=papel,condominios(id,nome,sigla)&order=condominio_id', token, { paginacao }),

  // ORB-60: a função do banco confere se a pessoa é síndico do condomínio e devolve a recusa (42501) ao serviço.
  listarPessoasElegiveis: (token, condominioId, busca, paginacao) => consultar(
    `rpc/pessoas_elegiveis?p_condominio_id=${condominioId}${busca === null ? '' : `&p_busca=${encodeURIComponent(busca)}`}`,
    token, { paginacao, devolverRecusa: true }),

  // ORB-57: a função do banco confere se a pessoa é síndico do condomínio (42501) e lista as áreas ativas, sem paginar.
  listarResponsaveis: (token, condominioId) => consultar(
    `rpc/listar_responsaveis?p_condominio_id=${condominioId}`, token, { devolverRecusa: true }),
};
