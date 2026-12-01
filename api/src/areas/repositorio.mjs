import { consultar } from '../supabase.mjs';

export const repositorioAreas = {
  // Só as áreas ativas, em ordem de nome, com as categorias na ordem do banco.
  listarAreas: (token) => consultar(
    'areas_atendimento?select=id,slug,nome,categorias(slug,nome)&ativo=eq.true&order=nome&categorias.order=ordem',
    token),
};
