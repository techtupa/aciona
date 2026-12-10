const BUSCA_INVALIDA = 'Use de 1 a 80 caracteres.';

const FORMATO_ID = /^[1-9][0-9]{0,8}$/;
const FORMATO_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAIOR_ID = 2147483647; // o inteiro do banco
const SEM_AREA = 'Informe a área.';
const SEM_PESSOA = 'Informe a pessoa responsável.';
const SEM_VERSAO = 'Informe a designação atual, ou null se a área estava sem responsável.';
const SEM_DESIGNACAO = 'Informe a designação.';
const PESSOA_INELEGIVEL = 'Escolha uma pessoa elegível para esta área.';
const AREA_INATIVA = 'Esta área está inativa e não aceita responsável.';
const NAO_ENCONTRADA = 'Área ou designação não encontrada.';
const UMA_AREA_SO = 'Use area_id ou area_primeiro.';
const PAPEL_INVALIDO = 'Use sindico, morador ou prestador.';
const PAPEIS = ['sindico', 'morador', 'prestador'];

// ORB-57: confere a área do caminho.
export function validarArea(texto) {
  if (!FORMATO_ID.test(texto ?? '')) return { campos: { area_id: SEM_AREA } };
  return { areaId: Number(texto) };
}

// ORB-57: confere a ?designacao_id= da desassociação (a designação que o cliente viu).
export function validarDesignacao(texto) {
  if (!FORMATO_ID.test(texto ?? '')) return { campos: { designacao_id: SEM_DESIGNACAO } };
  return { designacaoId: Number(texto) };
}

// ORB-57: confere o corpo do PUT. designacao_atual_id é obrigatório: inteiro, ou null explícito quando o cliente
// viu a área sem responsável. Campo ausente é recusado, para ninguém sobrescrever às cegas.
export function validarCorpoDoResponsavel(dados) {
  const campos = {};
  const corpo = dados !== null && typeof dados === 'object' && !Array.isArray(dados) ? dados : {};

  const pessoaValida = typeof corpo.usuario_id === 'string' && FORMATO_UUID.test(corpo.usuario_id);
  if (!pessoaValida) campos.usuario_id = SEM_PESSOA;

  const versao = corpo.designacao_atual_id;
  const versaoValida = versao === null
    || (Number.isInteger(versao) && versao >= 1 && versao <= MAIOR_ID);
  if (!versaoValida) campos.designacao_atual_id = SEM_VERSAO;

  if (Object.keys(campos).length > 0) return { campos };
  return { usuarioId: corpo.usuario_id.toLowerCase(), designacaoAtualId: versao };
}

// Os dados do responsável, como a listagem e o PUT devolvem. Telefone e e-mail nunca saem.
function montarResponsavel(linha) {
  return {
    designacao_id: linha.designacao_id,
    usuario_id: linha.usuario_id,
    nome_completo: linha.nome_completo,
    papel: linha.papel,
    desde: linha.desde,
    designado_por: linha.designado_por === null ? null : { id: linha.designado_por, nome_completo: linha.designado_por_nome },
  };
}

// ORB-57: o que cada erro do banco quer dizer. A pessoa inelegível tem uma resposta só, qualquer que seja o motivo.
function interpretarErroDoResponsavel({ status, corpo }) {
  const codigo = corpo?.code;
  if (codigo === '42501') return { falha: 'sem_acesso' };
  if (codigo === 'P0002') return { falha: 'nao_encontrada', mensagem: NAO_ENCONTRADA };
  if (codigo === '22023') return { falha: 'dados_invalidos', campos: { usuario_id: PESSOA_INELEGIVEL } };
  if (codigo === '23514') return { falha: 'dados_invalidos', campos: { area_id: AREA_INATIVA } };
  if (codigo === '23505') return { falha: 'responsavel_alterado' };
  console.error('Erro do banco ao gravar:', status, corpo);
  return { falha: 'falha_gravacao' };
}

// Confere o ?busca= (parte do nome). Sem ele, não há busca; com ele, vale o texto sem os espaços das pontas.
export function validarBusca(texto) {
  if (texto === null) return { busca: null };
  const busca = texto.trim();
  if (busca.length < 1 || busca.length > 80) return { campos: { busca: BUSCA_INVALIDA } };
  return { busca };
}

// ORB-116: confere ?area_id= (filtra) e ?area_primeiro= (só ordena). Um ou outro, nunca os dois.
// Área que não existe não é erro: o filtro devolve a lista vazia, e a ordenação não põe ninguém na frente.
export function validarFiltroDeArea(areaId, areaPrimeiro) {
  const campos = {};
  if (areaId !== null && !FORMATO_ID.test(areaId)) campos.area_id = SEM_AREA;
  if (areaPrimeiro !== null && !FORMATO_ID.test(areaPrimeiro)) campos.area_primeiro = SEM_AREA;
  if (areaId !== null && areaPrimeiro !== null) campos.area_primeiro = UMA_AREA_SO;
  if (Object.keys(campos).length > 0) return { campos };
  return {
    ...(areaId === null ? {} : { areaId: Number(areaId) }),
    ...(areaPrimeiro === null ? {} : { areaPrimeiro: Number(areaPrimeiro) }),
  };
}

// ORB-116: confere o ?papel= (um ou mais, separados por vírgula). Sem ele, não há filtro.
export function validarPapel(texto) {
  if (texto === null) return {};
  const papeis = texto.split(',');
  if (!papeis.every((papel) => PAPEIS.includes(papel))) return { campos: { papel: PAPEL_INVALIDO } };
  return { papeis };
}

export function criarServicoCondominios(repositorio) {
  return {
    // Os condomínios da pessoa e o papel dela em cada um. Vínculo sem condomínio visível fica de fora.
    async listarMeusCondominios(token, paginacao, papeis) {
      const { dados, total, falha } = await repositorio.listarVinculos(token, paginacao, papeis);
      if (falha) return { falha };
      const condominios = dados
        .filter((v) => v.condominios)
        .map((v) => ({ id: v.condominios.id, nome: v.condominios.nome, sigla: v.condominios.sigla, papel: v.papel }));
      return { total, condominios };
    },

    // ORB-60: quem tem área no condomínio. Só o síndico com conta ativa consulta: o banco confere e recusa com 42501.
    // ORB-65: o telefone (string ou null) vem só aqui; e-mail nunca.
    async listarPessoasElegiveis(token, condominioId, filtros, paginacao) {
      const { dados, total, falha, erro } = await repositorio.listarPessoasElegiveis(token, condominioId, filtros, paginacao);
      if (falha) return { falha };
      if (erro) {
        if (erro.corpo?.code === '42501') return { falha: 'sem_acesso' };
        console.error('Erro do banco ao consultar:', erro.status, erro.corpo);
        return { falha: 'falha_consulta' };
      }
      const pessoas = dados.map((p) => ({
        usuario_id: p.usuario_id, nome_completo: p.nome_completo, papel: p.papel, areas: p.areas, telefone: p.telefone,
      }));
      return { total, pessoas };
    },

    // ORB-57: cada área ativa com o responsável vigente (ou sem ele). Só o síndico com conta ativa consulta: o banco
    // confere e recusa com 42501. Telefone e e-mail nunca saem; o histórico fica no banco.
    async listarResponsaveis(token, condominioId) {
      const { dados, falha, erro } = await repositorio.listarResponsaveis(token, condominioId);
      if (falha) return { falha };
      if (erro) {
        if (erro.corpo?.code === '42501') return { falha: 'sem_acesso' };
        console.error('Erro do banco ao consultar:', erro.status, erro.corpo);
        return { falha: 'falha_consulta' };
      }
      const areas = dados.map((l) => ({
        area: { id: l.area_id, nome: l.area_nome, slug: l.area_slug },
        responsavel: l.designacao_id === null ? null : montarResponsavel(l),
      }));
      return { areas };
    },

    // ORB-57: associa (designacaoAtualId nulo) ou substitui o responsável da área. Repetir o mesmo pedido não muda nada
    // (alterado false). O banco confere síndico, elegibilidade e a designação que o cliente viu.
    async definirResponsavel(token, condominioId, areaId, usuarioId, designacaoAtualId) {
      const gravacao = await repositorio.definirResponsavel(token, condominioId, areaId, usuarioId, designacaoAtualId);
      if (gravacao.falha) return { falha: gravacao.falha };
      if (gravacao.erro) return interpretarErroDoResponsavel(gravacao.erro);
      const linha = gravacao.dados?.[0];
      if (!linha) return { falha: 'falha_gravacao' };
      return { responsavel: montarResponsavel(linha), alterado: linha.alterado };
    },

    // ORB-57: encerra a designação que o cliente viu. Repetir não muda nada (alterado false); o histórico fica no banco.
    async desassociarResponsavel(token, condominioId, areaId, designacaoId) {
      const gravacao = await repositorio.desassociarResponsavel(token, condominioId, areaId, designacaoId);
      if (gravacao.falha) return { falha: gravacao.falha };
      if (gravacao.erro) return interpretarErroDoResponsavel(gravacao.erro);
      const linha = gravacao.dados?.[0];
      if (!linha) return { falha: 'falha_gravacao' };
      return { alterado: linha.alterado };
    },
  };
}
