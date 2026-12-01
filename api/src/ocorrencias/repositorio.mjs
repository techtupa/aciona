import { consultar, gravarPorRpc } from '../supabase.mjs';

export const repositorioOcorrencias = {
  // O vínculo da pessoa com o condomínio (a RLS só mostra os vínculos dela).
  buscarVinculo: (token, condominioId) => consultar(
    `vinculos?select=papel&condominio_id=eq.${condominioId}`, token),

  // A fila, pela view do ORB-25 (security_invoker: a RLS vale aqui também), mais recentes primeiro.
  listarFila: (token, condominioId, paginacao) => consultar(
    `fila_ocorrencias?select=numero,categoria,local,resumo,status,origem,criado_em`
      + `&condominio_id=eq.${condominioId}&order=criado_em.desc,id.desc`,
    token, { paginacao }),

  // Grava pelo banco: a RLS decide se a pessoa pode gravar nesse condomínio.
  registrar: (token, ocorrencia) => gravarPorRpc('registrar_ocorrencia', {
    p_condominio_id: ocorrencia.condominioId,
    p_local: ocorrencia.local,
    p_descricao: ocorrencia.descricao,
    p_categoria: ocorrencia.categoria,
    p_origem: ocorrencia.origem,
    p_id_solicitacao: ocorrencia.idSolicitacao,
  }, token),
};
