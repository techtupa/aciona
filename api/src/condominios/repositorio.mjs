import { consultar } from '../supabase.mjs';

export const repositorioCondominios = {
  // Os vínculos da pessoa (a RLS só mostra os dela), cada um com o seu condomínio.
  listarVinculos: (token, paginacao) => consultar(
    'vinculos?select=papel,condominios(id,nome,sigla)&order=condominio_id', token, { paginacao }),
};
