import { consultar } from '../supabase.mjs';

export const repositorioPerfis = {
  // Sem filtro por id: a RLS só devolve o perfil da própria pessoa.
  buscarMeuPerfil: (token) => consultar('perfis?select=nome_completo', token),
};
