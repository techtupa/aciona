import { consultar, gravarPorRpc } from '../supabase.mjs';

// ORB-91: cada função do banco confere se a pessoa é síndico do condomínio com a conta ativa e devolve a recusa
// (42501, P0002, 22023 ou 23505) ao serviço.
export const repositorioAgrupamento = {
  listarSugestoes: (token, condominioId) => consultar(
    `rpc/sugestoes_pendentes?p_condominio_id=${condominioId}`, token, { devolverRecusa: true }),

  // PR 2: os relatos que a IA compara (abertos, das últimas 48 h, fora de incidente, os 10 mais recentes).
  listarCandidatos: (token, condominioId) => consultar(
    `rpc/candidatos_agrupamento?p_condominio_id=${condominioId}`, token, { devolverRecusa: true }),

  // PR 2: grava o grupo da IA. Nasce uma sugestão, cresce a pendente tocada, ou nada muda (sugestao_id nulo).
  registrar: (token, condominioId, numeros, titulo, motivo) => gravarPorRpc('registrar_sugestao_agrupamento', {
    p_condominio_id: condominioId, p_numeros: numeros, p_titulo: titulo, p_motivo: motivo,
  }, token),

  listarIncidentes: (token, condominioId) => consultar(
    `rpc/incidentes_ativos?p_condominio_id=${condominioId}`, token, { devolverRecusa: true }),

  confirmar: (token, condominioId, sugestaoId, base) => gravarPorRpc('confirmar_sugestao_agrupamento', {
    p_condominio_id: condominioId, p_sugestao_id: sugestaoId, p_base: base,
  }, token),

  rejeitar: (token, condominioId, sugestaoId, base) => gravarPorRpc('rejeitar_sugestao_agrupamento', {
    p_condominio_id: condominioId, p_sugestao_id: sugestaoId, p_base: base,
  }, token),
};
