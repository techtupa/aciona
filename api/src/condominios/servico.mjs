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
  };
}
