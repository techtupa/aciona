const BUSCA_INVALIDA = 'Use de 1 a 80 caracteres.';

// Confere o ?busca= (parte do nome). Sem ele, não há busca; com ele, vale o texto sem os espaços das pontas.
export function validarBusca(texto) {
  if (texto === null) return { busca: null };
  const busca = texto.trim();
  if (busca.length < 1 || busca.length > 80) return { campos: { busca: BUSCA_INVALIDA } };
  return { busca };
}

export function criarServicoCondominios(repositorio) {
  return {
    // Os condomínios da pessoa e o papel dela em cada um. Vínculo sem condomínio visível fica de fora.
    async listarMeusCondominios(token, paginacao) {
      const { dados, total, falha } = await repositorio.listarVinculos(token, paginacao);
      if (falha) return { falha };
      const condominios = dados
        .filter((v) => v.condominios)
        .map((v) => ({ id: v.condominios.id, nome: v.condominios.nome, sigla: v.condominios.sigla, papel: v.papel }));
      return { total, condominios };
    },

    // ORB-60: quem tem área no condomínio. Só o síndico com conta ativa consulta: o banco confere e recusa com 42501.
    async listarPessoasElegiveis(token, condominioId, busca, paginacao) {
      const { dados, total, falha, erro } = await repositorio.listarPessoasElegiveis(token, condominioId, busca, paginacao);
      if (falha) return { falha };
      if (erro) {
        if (erro.corpo?.code === '42501') return { falha: 'sem_acesso' };
        console.error('Erro do banco ao consultar:', erro.status, erro.corpo);
        return { falha: 'falha_consulta' };
      }
      const pessoas = dados.map((p) => ({
        usuario_id: p.usuario_id, nome_completo: p.nome_completo, papel: p.papel, areas: p.areas,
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
        responsavel: l.designacao_id === null ? null : {
          designacao_id: l.designacao_id,
          usuario_id: l.usuario_id,
          nome_completo: l.nome_completo,
          papel: l.papel,
          desde: l.desde,
          designado_por: l.designado_por === null ? null : { id: l.designado_por, nome_completo: l.designado_por_nome },
        },
      }));
      return { areas };
    },
  };
}
