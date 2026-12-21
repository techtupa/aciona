import { formatoResposta, montarMensagens, validarResposta } from './sugestao-agrupamento.mjs';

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

// A decisão grava: o 503 é falha_gravacao, como no encaminhamento e na conclusão.
function interpretarErroDaDecisao({ status, corpo }) {
  const codigo = corpo?.code;
  if (codigo === '42501') return { falha: 'sem_acesso' };
  if (codigo === 'P0002') return NAO_ENCONTRADA;
  if (codigo === '23505') return { falha: 'sugestao_alterada' };
  if (codigo === '22023') return { falha: 'dados_invalidos', campos: { base: SEM_BASE } };
  console.error('Erro do banco ao decidir a sugestão:', status, corpo);
  return { falha: 'falha_gravacao' };
}

// Telemetria da IA: uma linha JSON por chamada, no formato da categoria e da prioridade (src/ocorrencias/servico.mjs),
// nunca com o texto, os protocolos ou o título.
function registrarTelemetria({ condominioId, candidatos, relatos, modelo, chamada, motivoInvalido, resultado }) {
  console.log(JSON.stringify({
    evento: 'sugestao_agrupamento',
    condominio_id: condominioId,
    candidatos,
    relatos,
    modelo,
    status: motivoInvalido ? 'resposta_invalida' : chamada.status,
    motivo_invalido: motivoInvalido ?? null,
    tokens_entrada: chamada.usage?.prompt_tokens ?? null,
    tokens_saida: chamada.usage?.completion_tokens ?? null,
    duracao_ms: chamada.duracaoMs,
    resultado,
  }));
}

// Relato novo é um número que não estava entre os candidatos guardados. A ordem não importa, e um relato que saiu
// da lista (resolvido, ou passou das 48 horas) não é novo.
const semRelatoNovo = (numeros, anteriores) => anteriores !== undefined && numeros.every((n) => anteriores.has(n));

// A gravação do grupo. 23505 (um relato mudou no meio), 22023 (um relato deixou de servir), sugestão nula (o grupo
// toca duas pendentes ou é igual a um rejeitado) e qualquer falha do banco viram "não gravou", e a resposta segue com
// as pendentes. A sugestão nula é inconclusiva: a IA ganha 1 nova tentativa. Só o 42501 muda a resposta, como nas
// leituras.
function interpretarGravacao(gravacao) {
  if (gravacao.erro?.corpo?.code === '42501') return { falha: 'sem_acesso' };
  if (gravacao.erro || gravacao.falha) {
    if (!['23505', '22023'].includes(gravacao.erro?.corpo?.code)) {
      console.error('Erro do banco ao registrar a sugestão de agrupamento:', gravacao.erro?.status ?? gravacao.falha,
        gravacao.erro?.corpo?.code ?? null);
    }
    return { resultado: 'nao_gravou' };
  }
  const linha = Array.isArray(gravacao.dados) ? gravacao.dados[0] : null;
  if (!linha?.sugestao_id) return { resultado: 'nao_gravou', inconclusiva: true };
  return { resultado: linha.alterado ? 'gravada' : 'sem_mudanca' };
}

// ia: a integração de src/integracoes/ia.mjs. Sem ela (ou desligada), o analisar só devolve as pendentes.
export function criarServicoAgrupamento(repositorio, ia = { ativa: false }) {
  // Os candidatos da última análise de cada condomínio neste processo, os da tentativa que ainda não contou, e as
  // análises em andamento. Perder isso ao reiniciar custa no máximo duas chamadas a mais: o banco não grava de novo
  // um grupo rejeitado.
  const ultimaAnalise = new Map();
  const tentativa = new Map();
  const emAnalise = new Set();

  async function ler(metodo, token, condominioId) {
    const leitura = await repositorio[metodo](token, condominioId);
    if (leitura.falha) return { falha: leitura.falha };
    if (leitura.erro) return interpretarErroDaLeitura(leitura.erro);
    return { linhas: leitura.dados };
  }

  // Os candidatos, a IA e a gravação. A IA só é chamada com pelo menos 2 candidatos, pelo menos 1 fora de sugestão
  // pendente e algum relato novo desde a última análise. Falha da IA não grava nem guarda a análise: a próxima
  // abertura da fila tenta de novo.
  // A resposta inconclusiva (grupo só de pendentes, ou o banco não gravou o grupo por sugestão nula) não conta na
  // primeira vez: a IA tem 1 nova tentativa com o mesmo conjunto, e na segunda a análise conta.
  async function analisarComIa(token, condominioId, idioma) {
    const leitura = await ler('listarCandidatos', token, condominioId);
    if (leitura.falha) return leitura;
    const candidatos = leitura.linhas;
    if (candidatos.length < 2 || candidatos.every((c) => c.em_sugestao_pendente)) return { analisada: false };
    const numeros = candidatos.map((c) => c.numero);
    if (semRelatoNovo(numeros, ultimaAnalise.get(condominioId))) return { analisada: false };
    const concluir = (inconclusiva) => {
      if (inconclusiva && !semRelatoNovo(numeros, tentativa.get(condominioId))) {
        tentativa.set(condominioId, new Set(numeros));
        return;
      }
      tentativa.delete(condominioId);
      ultimaAnalise.set(condominioId, new Set(numeros));
    };

    const chamada = await ia.completar({ mensagens: montarMensagens(candidatos, idioma), formato: formatoResposta(numeros) });
    const telemetria = { condominioId, candidatos: candidatos.length, relatos: 0, modelo: ia.modelo, chamada };
    if (chamada.status !== 'ok') {
      registrarTelemetria({ ...telemetria, resultado: 'indisponivel' });
      return { analisada: false };
    }
    const pendentes = candidatos.filter((c) => c.em_sugestao_pendente).map((c) => c.numero);
    const validada = validarResposta(chamada.conteudo, numeros, pendentes);
    if (!validada.ok) {
      registrarTelemetria({ ...telemetria, motivoInvalido: validada.motivo_invalido, resultado: 'indisponivel' });
      return { analisada: false };
    }

    if (!validada.agrupar) {
      concluir(validada.so_pendentes === true);
      registrarTelemetria({ ...telemetria, resultado: 'sem_grupo' });
      return { analisada: true };
    }
    const gravacao = interpretarGravacao(
      await repositorio.registrar(token, condominioId, validada.relatos, validada.titulo, validada.motivo));
    // 42501 na gravação (a conta foi bloqueada no meio, por exemplo) não conta como análise.
    if (gravacao.falha) return gravacao;
    concluir(gravacao.inconclusiva === true);
    registrarTelemetria({ ...telemetria, relatos: validada.relatos.length, resultado: gravacao.resultado });
    return { analisada: true };
  }

  async function decidir(metodo, token, condominioId, sugestaoId, base) {
    const gravacao = await repositorio[metodo](token, condominioId, sugestaoId, base);
    if (gravacao.falha) return { falha: gravacao.falha };
    if (gravacao.erro) return interpretarErroDaDecisao(gravacao.erro);
    const linha = Array.isArray(gravacao.dados) ? gravacao.dados[0] : null;
    if (!linha) return { falha: 'falha_gravacao' };
    return { linha };
  }

  return {
    async listarSugestoes(token, condominioId) {
      const leitura = await ler('listarSugestoes', token, condominioId);
      if (leitura.falha) return leitura;
      return { sugestoes: leitura.linhas.map(montarSugestao) };
    },

    // A análise com a IA, e depois as pendentes. analisada é true só quando a IA respondeu, com grupo ou sem.
    async analisar(token, condominioId, idioma) {
      let analisada = false;
      if (ia.ativa && !emAnalise.has(condominioId)) {
        emAnalise.add(condominioId);
        try {
          const analise = await analisarComIa(token, condominioId, idioma);
          if (analise.falha) return analise;
          analisada = analise.analisada;
        } finally {
          emAnalise.delete(condominioId);
        }
      }
      const leitura = await ler('listarSugestoes', token, condominioId);
      if (leitura.falha) return leitura;
      return { analisada, sugestoes: leitura.linhas.map(montarSugestao) };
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
      // Os relatos confirmados saem dos candidatos: o próximo analisar olha os que sobraram, mesmo sem relato novo.
      // A rejeição não apaga, porque os candidatos continuam os mesmos e a IA só repetiria o grupo rejeitado.
      if (decisao.linha.alterado) {
        ultimaAnalise.delete(condominioId);
        tentativa.delete(condominioId);
      }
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
