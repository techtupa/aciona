const FORMATO_ID = /^[1-9][0-9]{0,8}$/;
const FORMATO_BASE = /^[0-9a-f]{32}$/;
const SEM_BASE = 'Informe a base da sugestão.';
const NAO_ENCONTRADA = { falha: 'nao_encontrada', mensagem: 'Sugestão não encontrada.' };

// ORB-91: a sugestão do caminho. Fora do formato, é como uma sugestão que não existe.
export function validarSugestao(texto) {
  if (!FORMATO_ID.test(texto ?? '')) return { falha: NAO_ENCONTRADA };
  return { sugestaoId: Number(texto) };
}

// ORB-91: a base que veio na sugestão (md5). Confirmar e rejeitar sem ela seria decidir às cegas.
export function validarBase(dados) {
  const base = dados !== null && typeof dados === 'object' && !Array.isArray(dados) ? dados.base : undefined;
  if (typeof base !== 'string' || !FORMATO_BASE.test(base)) return { campos: { base: SEM_BASE } };
  return { base };
}

// Só os campos do contrato saem, mesmo que o banco devolva mais.
const montarRelato = ({ numero, local, resumo, status, criado_em }) => ({ numero, local, resumo, status, criado_em });
const montarSugestao = (linha) => ({
  id: linha.id, titulo: linha.titulo, motivo: linha.motivo, base: linha.base, criado_em: linha.criado_em,
  relatos: linha.relatos.map(montarRelato),
});
const montarIncidente = (linha) => ({
  id: linha.id, titulo: linha.titulo, motivo: linha.motivo, criado_em: linha.criado_em, relatos: linha.relatos.map(montarRelato),
});
const montarConfirmadoPor = (pessoa) => (pessoa === null
  ? null
  : { usuario_id: pessoa.usuario_id, nome_completo: pessoa.nome_completo });

// A leitura: 42501 é quem não é síndico do condomínio (inclui conta bloqueada e condomínio que não existe).
function interpretarErroDaLeitura({ status, corpo }) {
  if (corpo?.code === '42501') return { falha: 'sem_acesso' };
  console.error('Erro do banco ao consultar o agrupamento:', status, corpo);
  return { falha: 'falha_consulta' };
}

// A decisão: as falhas seguem o contrato do ORB-92, que usa falha_consulta também para a gravação.
function interpretarErroDaDecisao({ status, corpo }) {
  const codigo = corpo?.code;
  if (codigo === '42501') return { falha: 'sem_acesso' };
  if (codigo === 'P0002') return NAO_ENCONTRADA;
  if (codigo === '23505') return { falha: 'sugestao_alterada' };
  if (codigo === '22023') return { falha: 'dados_invalidos', campos: { base: SEM_BASE } };
  console.error('Erro do banco ao decidir a sugestão:', status, corpo);
  return { falha: 'falha_consulta' };
}

export function criarServicoAgrupamento(repositorio) {
  async function ler(metodo, token, condominioId) {
    const leitura = await repositorio[metodo](token, condominioId);
    if (leitura.falha) return { falha: leitura.falha };
    if (leitura.erro) return interpretarErroDaLeitura(leitura.erro);
    return { linhas: leitura.dados };
  }

  async function decidir(metodo, token, condominioId, sugestaoId, base) {
    const gravacao = await repositorio[metodo](token, condominioId, sugestaoId, base);
    if (gravacao.falha) return { falha: gravacao.falha === 'falha_gravacao' ? 'falha_consulta' : gravacao.falha };
    if (gravacao.erro) return interpretarErroDaDecisao(gravacao.erro);
    const linha = Array.isArray(gravacao.dados) ? gravacao.dados[0] : null;
    if (!linha) return { falha: 'falha_consulta' };
    return { linha };
  }

  return {
    async listarSugestoes(token, condominioId) {
      const leitura = await ler('listarSugestoes', token, condominioId);
      if (leitura.falha) return leitura;
      return { sugestoes: leitura.linhas.map(montarSugestao) };
    },

    // PR 1 do ORB-91: a IA ainda não existe, então só devolve as pendentes. O PR 2 analisa os relatos novos.
    async analisar(token, condominioId) {
      const leitura = await ler('listarSugestoes', token, condominioId);
      if (leitura.falha) return leitura;
      return { analisada: false, sugestoes: leitura.linhas.map(montarSugestao) };
    },

    async listarIncidentes(token, condominioId) {
      const leitura = await ler('listarIncidentes', token, condominioId);
      if (leitura.falha) return leitura;
      return {
        incidentes: leitura.linhas.map((linha) => {
          const { relatos, ...incidente } = montarIncidente(linha);
          return { ...incidente, confirmado_por: montarConfirmadoPor(linha.confirmado_por), relatos };
        }),
      };
    },

    async confirmar(token, condominioId, sugestaoId, base) {
      const decisao = await decidir('confirmar', token, condominioId, sugestaoId, base);
      if (decisao.falha) return decisao;
      return { resposta: { alterado: decisao.linha.alterado, incidente: montarIncidente(decisao.linha.incidente) } };
    },

    async rejeitar(token, condominioId, sugestaoId, base) {
      const decisao = await decidir('rejeitar', token, condominioId, sugestaoId, base);
      if (decisao.falha) return decisao;
      const { id, estado, alterado } = decisao.linha;
      return { resposta: { id, estado, alterado } };
    },
  };
}
