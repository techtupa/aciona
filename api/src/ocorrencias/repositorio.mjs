import { consultar, gravarPorRpc } from '../supabase.mjs';

// ORB-87: colunas da classificação na fila (view security_invoker: a RLS vale aqui também).
const CLASSIFICACAO = 'classificacao,categoria_slug,sugestao_slug,sugestao_nome,sugestao_motivo';
// ORB-95: colunas da prioridade sugerida na fila.
const PRIORIDADE = 'sugestao_prioridade,prioridade_motivo,prioridade_desatualizada';
// ORB-135: colunas da prioridade vigente na fila (só para o síndico).
const PRIORIDADE_VIGENTE = 'prioridade_vigente,prioridade_origem';

export const repositorioOcorrencias = {
  // O vínculo da pessoa com o condomínio (a RLS só mostra os vínculos dela).
  buscarVinculo: (token, condominioId) => consultar(
    `vinculos?select=papel&condominio_id=eq.${condominioId}`, token),

  // A fila, pela view do ORB-25 (security_invoker: a RLS vale aqui também), mais recentes primeiro.
  // ORB-91: com semAgrupados, tira os relatos que estão num incidente, antes de paginar e contar.
  // ORB-135: com ordenarPorPrioridade (síndico), traz prioridade_vigente e ordena por peso_vigente.
  listarFila: (token, condominioId, paginacao, { semAgrupados, ordenarPorPrioridade } = {}) => consultar(
    `fila_ocorrencias?select=numero,categoria,local,resumo,status,origem,criado_em,${CLASSIFICACAO},${PRIORIDADE}`
      + `${ordenarPorPrioridade ? `,${PRIORIDADE_VIGENTE}` : ''},responsavel`
      + `&condominio_id=eq.${condominioId}${semAgrupados ? '&incidente_id=is.null' : ''}`
      + `&order=${ordenarPorPrioridade ? 'peso_vigente.desc,' : ''}criado_em.desc,id.desc`,
    token, { paginacao }),

  // ORB-144: relatos próprios do morador num condomínio, ordenados pela última atualização (desempate por id).
  // Sem select de propósito: o PostgREST precisa de id e ultima_atualizacao para ordenar; o serviço retira o id.
  listarProprias: (token, condominioId, paginacao) => consultar(
    `rpc/minhas_ocorrencias?p_condominio_id=${condominioId}&order=ultima_atualizacao.desc,id.desc`,
    token, { paginacao }),

  // ORB-144: última atualização (encaminhamento/conclusão ou criado_em) e conclusão dos relatos próprios.
  buscarAndamento: (token, ids) => consultar(
    `rpc/andamento_das_ocorrencias?p_ids=${encodeURIComponent(`{${ids.join(',')}}`)}`, token),

  // Grava pelo banco: a RLS decide se a pessoa pode gravar nesse condomínio.
  registrar: (token, ocorrencia) => gravarPorRpc('registrar_ocorrencia', {
    p_condominio_id: ocorrencia.condominioId,
    p_local: ocorrencia.local,
    p_descricao: ocorrencia.descricao,
    p_categoria: ocorrencia.categoria,
    p_origem: ocorrencia.origem,
    p_id_solicitacao: ocorrencia.idSolicitacao,
    ...(ocorrencia.complementos?.length ? { p_complementos: ocorrencia.complementos } : {}),
  }, token),

  // ORB-87: estado da classificação de uma ocorrência, pela fila.
  buscarClassificacao: (token, id) => consultar(
    `fila_ocorrencias?select=numero,categoria,${CLASSIFICACAO}&id=eq.${id}`, token),

  // ORB-87: só o que vai para a IA (local e descrição completa).
  buscarRelato: (token, id) => consultar(`ocorrencias?select=local,descricao&id=eq.${id}`, token),

  // ORB-87: o catálogo, na ordem do banco. É a lista fechada que a IA pode responder.
  listarCategorias: (token) => consultar('categorias?select=slug,nome&order=ordem', token),

  // ORB-87: grava a sugestão (ou só a tentativa, com slug nulo). O banco não sobrescreve a decisão do síndico.
  // ORB-102: a falha (temporaria, permanente ou nula) vai com a tentativa.
  registrarSugestao: (token, { numero, slug, motivo, modelo, falha = null }) => gravarPorRpc('registrar_sugestao_categoria', {
    p_numero: numero, p_slug: slug, p_motivo: motivo, p_modelo: modelo, p_falha: falha,
  }, token),

  // ORB-98 e ORB-102: reserva, numa operação só, as tarefas do lote (numero, tipo e tentativa), na ordem em
  // que devem rodar. O banco confere se quem chama é síndico do condomínio.
  reservarSugestoes: (token, condominioId, limite) => gravarPorRpc('reservar_sugestoes_pendentes', {
    p_condominio_id: condominioId, p_limite: limite,
  }, token),

  // ORB-95: estado da prioridade de uma ocorrência, pela fila.
  buscarPrioridade: (token, id) => consultar(`fila_ocorrencias?select=numero,${PRIORIDADE}&id=eq.${id}`, token),

  // ORB-95: o que vai para a IA (local, descrição e complementos em ordem) e a base, numa leitura só.
  // A função roda com o token da pessoa: quem não enxerga a ocorrência recebe a lista vazia.
  buscarRelatoPrioridade: (token, id) => consultar(`rpc/relato_para_prioridade?p_id=${id}`, token),

  // ORB-95: grava a prioridade (ou só a tentativa, com nível nulo). O banco não sobrescreve uma sugestão
  // e descarta a resposta se a base mudou. ORB-119: com a categoria usada na análise (nula se não havia).
  registrarPrioridade: (token, { numero, nivel, motivo, modelo, base, categoria, falha = null }) => gravarPorRpc('registrar_sugestao_prioridade', {
    p_numero: numero, p_nivel: nivel, p_motivo: motivo, p_modelo: modelo, p_base: base, p_categoria: categoria, p_falha: falha,
  }, token),

  // ORB-120: o cabeçalho do detalhe, pela fila. O condomínio também serve para conferir o papel.
  buscarCabecalho: (token, id) => consultar(
    `fila_ocorrencias?select=numero,condominio_id,condominio,local,resumo,status,criado_em&id=eq.${id}`, token),

  // ORB-120: a descrição inteira e os complementos em ordem, numa leitura só.
  buscarRelatoCompleto: (token, id) => consultar(
    'ocorrencias?select=descricao,complementos:complementos_ocorrencia(ordem,pergunta,resposta)'
      + `&complementos.order=ordem&id=eq.${id}`, token),

  // ORB-120: quem registrou. O nome de outra pessoa só sai por função, que confere o síndico.
  buscarRegistro: (token, id) => consultar(`rpc/registro_da_ocorrencia?p_id=${id}`, token),

  // ORB-133: o histórico em ordem e a conclusão. Só o síndico recebe linha, como em buscarRegistro.
  buscarHistorico: (token, id) => consultar(`rpc/historico_da_ocorrencia?p_id=${id}`, token),

  // ORB-135: prioridade vigente, decisão humana e versão. Só o síndico ativo recebe linha, sem erro.
  buscarPrioridadeVigente: (token, id) => consultar(`rpc/prioridade_vigente_da_ocorrencia?p_id=${id}`, token),

  // ORB-135: salva revisão de prioridade pelo síndico, com trava e controle de versão no banco.
  revisarPrioridade: (token, { numero, nivel, justificativa, versao }) => gravarPorRpc('revisar_prioridade', {
    p_numero: numero, p_nivel: nivel, p_justificativa: justificativa, p_versao: versao,
  }, token),

  // ORB-87: decisão do síndico. O banco confere o papel e decide entre confirmada e corrigida.
  classificar: (token, numero, slug) => gravarPorRpc('classificar_ocorrencia', {
    p_numero: numero, p_slug: slug,
  }, token),

  // ORB-116: a ocorrência a encaminhar, pela fila. O condomínio serve só para conferir o papel.
  buscarOcorrencia: (token, id) => consultar(
    `fila_ocorrencias?select=numero,condominio_id,status,categoria,${CLASSIFICACAO}&id=eq.${id}`, token),

  // ORB-116: responsável e encaminhamento atuais. Sem encaminhamento, ou para quem não é síndico, vem vazio.
  buscarEncaminhamento: (token, id) => consultar(`rpc/encaminhamento_da_ocorrencia?p_id=${id}`, token),

  // ORB-116: assume (usuarioId nulo) ou delega. O autor vem do token; o banco confere síndico, conta ativa,
  // responsável atual, status e elegibilidade numa transação só.
  encaminhar: (token, numero, usuarioId) => gravarPorRpc('encaminhar_ocorrencia', {
    p_numero: numero, p_usuario_id: usuarioId,
  }, token),

  // ORB-133: conclui. Sem leitura antes: o banco decide quem pode (síndico ou responsável com vínculo, com a
  // conta ativa), trava a ocorrência e grava o status e o evento juntos, com o autor do token.
  concluir: (token, numero, nota) => gravarPorRpc('concluir_ocorrencia', { p_numero: numero, p_nota: nota }, token),
};
