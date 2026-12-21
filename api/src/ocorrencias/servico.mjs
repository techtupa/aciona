import { SEM_CATEGORIA, formatoResposta, montarMensagens, validarResposta } from './sugestao-categoria.mjs';
import { tipoDeFalha } from './falha-ia.mjs';
import {
  MAX_PERGUNTAS,
  PERGUNTA_MAX,
  formatoResposta as formatoRespostaPerguntas,
  montarMensagens as montarMensagensPerguntas,
  validarResposta as validarRespostaPerguntas,
} from './sugestao-perguntas.mjs';
import {
  NIVEIS,
  REVISAO_HUMANA,
  formatoResposta as formatoRespostaPrioridade,
  montarMensagens as montarMensagensPrioridade,
  validarResposta as validarRespostaPrioridade,
} from './sugestao-prioridade.mjs';

const FORMATO_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FORMATO_CATEGORIA = /^[a-z_]{1,30}$/;
const FORMATO_ID = /^[1-9][0-9]{0,8}$/;

const FORMATO_NUMERO = /^AC-(\d{4,9})$/;

// Quem consulta a fila e pede sugestões de relato: morador e síndico. O prestador tem vínculo, mas não opera ocorrências (ORB-60).
const PAPEIS_DE_OCORRENCIA = ['morador', 'sindico'];

const SEM_CONDOMINIO = 'Informe o condomínio.';
const TOPICO_INVALIDO = 'Tópico inválido.';
const CATEGORIA_INVALIDA = 'Escolha uma categoria do catálogo.';
const RESPOSTA_MAX = 500;

const ACAO_INVALIDA = 'Use assumir ou delegar.';
const SEM_PESSOA = 'Informe a pessoa responsável.';
const PESSOA_AO_ASSUMIR = 'Não informe a pessoa ao assumir.';
const PESSOA_INELEGIVEL = 'Escolha uma pessoa elegível neste condomínio.';
// ORB-133: a nota da conclusão. O limite conta caracteres como o banco (um emoji é um).
const NOTA_VAZIA = 'Descreva o que foi feito.';
const NOTA_LONGA = 'Use no máximo 1000 caracteres.';
const NOTA_MAX = 1000;

// ORB-135: revisão de prioridade pelo síndico.
const MAIOR_ID = 2147483647;
const NIVEIS_VALIDOS = new Set(NIVEIS.map((n) => n.slug));
const NIVEL_INVALIDO = 'Escolha uma prioridade válida.';
const JUSTIFICATIVA_VAZIA = 'Informe a justificativa.';
const VERSAO_INVALIDA = 'Informe a versão atual da prioridade, ou null se ainda não houve decisão.';

// ORB-98: até 5 sugestões pendentes por abertura da fila. O banco também recusa mais que isso.
const LIMITE_LOTE = 5;

// ORB-87: "AC-0042" vira 42. Só vale o formato que o banco gera (formatar_numero):
// pelo menos 4 dígitos, sem zeros sobrando à esquerda. Fora disso, null.
export function lerNumero(texto) {
  const id = Number(FORMATO_NUMERO.exec(texto ?? '')?.[1]);
  if (!id) return null;
  return `AC-${String(id).padStart(4, '0')}` === texto ? id : null;
}

// ORB-87: a classificação no formato do contrato, a partir da fila (categoria = nome)
// ou das funções do banco (categoria_nome).
function montarClassificacao(linha) {
  return {
    estado: linha.classificacao,
    sugestao: linha.sugestao_slug
      ? { slug: linha.sugestao_slug, nome: linha.sugestao_nome, motivo: linha.sugestao_motivo }
      : null,
    categoria: linha.categoria_slug
      ? { slug: linha.categoria_slug, nome: linha.categoria_nome ?? linha.categoria }
      : null,
  };
}

// ORB-95: a prioridade no formato do contrato, a partir da fila ou da função do banco.
// O nome de exibição vem de NIVEIS ("Média", com acento). Desatualizada não mostra o nível antigo.
const NOME_DO_NIVEL = Object.fromEntries(NIVEIS.map((n) => [n.slug, n.nome]));
function montarPrioridade({ sugestao_prioridade: nivel, prioridade_motivo: motivo, prioridade_desatualizada: desatualizada }) {
  if (!nivel) return { estado: 'indisponivel', nivel: null, nome: null, motivo: null };
  if (desatualizada) return { estado: 'desatualizada', nivel: null, nome: null, motivo: null };
  if (nivel === REVISAO_HUMANA) return { estado: 'revisao_humana', nivel: null, nome: null, motivo };
  return { estado: 'sugerida', nivel, nome: NOME_DO_NIVEL[nivel], motivo };
}

// ORB-135: prioridade vigente resumida da fila (só para o síndico) e bloco completo do detalhe/revisão.
function montarPrioridadeVigente(nivel, origem) {
  if (!nivel) return null;
  return { nivel, nome: NOME_DO_NIVEL[nivel], origem };
}

function montarPrioridadeDetalhe({
  sugestao_prioridade, prioridade_motivo, prioridade_desatualizada,
  prioridade_vigente = null, prioridade_origem = null, decisao = null, versao = null,
}) {
  return {
    sugestao: montarPrioridade({ sugestao_prioridade, prioridade_motivo, prioridade_desatualizada }),
    vigente: prioridade_vigente ? { nivel: prioridade_vigente, nome: NOME_DO_NIVEL[prioridade_vigente] } : null,
    origem: prioridade_origem ?? null,
    decisao: decisao ?? null,
    versao: versao ?? null,
  };
}

// ORB-116: o responsável só existe nos itens do síndico; para o morador a chave não vai.
// ORB-135: prioridade_vigente também é exclusiva do síndico.
function itemDaFila({
  classificacao, categoria_slug, sugestao_slug, sugestao_nome, sugestao_motivo,
  sugestao_prioridade, prioridade_motivo, prioridade_desatualizada,
  prioridade_vigente = null, prioridade_origem = null, peso_vigente, responsavel = null, ...item
}, papel) {
  return {
    ...item,
    classificacao: montarClassificacao({ classificacao, categoria: item.categoria, categoria_slug, sugestao_slug, sugestao_nome, sugestao_motivo }),
    prioridade: montarPrioridade({ sugestao_prioridade, prioridade_motivo, prioridade_desatualizada }),
    ...(papel === 'sindico'
      ? { prioridade_vigente: montarPrioridadeVigente(prioridade_vigente, prioridade_origem), responsavel }
      : {}),
  };
}

// Recusa do banco na decisão do síndico, no formato do contrato.
function interpretarErroDaClassificacao({ status, corpo }) {
  const codigo = corpo?.code;
  if (codigo === 'P0002') return { falha: 'nao_encontrada' };
  if (codigo === '42501') return { falha: 'sem_acesso' };
  if (codigo === '23503') return { falha: 'dados_invalidos', campos: { categoria: CATEGORIA_INVALIDA } };
  console.error('Erro do banco ao classificar:', status, corpo);
  return { falha: 'falha_consulta' };
}

// ORB-116: o corpo do PUT. Assumir não leva pessoa (o banco usa a do token); delegar leva.
// Encaminhar não tem volta: um pedido ambíguo (assumir com pessoa) é recusado, sem escolher por quem pediu.
function validarEncaminhamento(dados) {
  if (dados?.acao === 'assumir') {
    if (Object.hasOwn(dados, 'usuario_id')) return { campos: { usuario_id: PESSOA_AO_ASSUMIR } };
    return { usuarioId: null };
  }
  if (dados?.acao !== 'delegar') return { campos: { acao: ACAO_INVALIDA } };
  const { usuario_id: pessoa } = dados;
  if (typeof pessoa !== 'string' || !FORMATO_UUID.test(pessoa)) return { campos: { usuario_id: SEM_PESSOA } };
  return { usuarioId: pessoa.toLowerCase() };
}

// ORB-116: o que cada recusa do banco quer dizer no encaminhamento.
function interpretarErroDoEncaminhamento({ status, corpo }) {
  const codigo = corpo?.code;
  if (codigo === '23505') return { falha: 'responsavel_alterado' };
  if (codigo === '22023') return { falha: 'dados_invalidos', campos: { usuario_id: PESSOA_INELEGIVEL } };
  if (codigo === '42501') return { falha: 'sem_acesso' };
  if (codigo === 'P0002') return { falha: 'nao_encontrada' };
  console.error('Erro do banco ao encaminhar:', status, corpo);
  return { falha: 'falha_gravacao' };
}

// ORB-133: a nota sem as pontas em branco, ou o campo com o motivo da recusa.
function validarConclusao(dados) {
  const nota = typeof dados?.nota === 'string' ? dados.nota.trim() : '';
  if (!nota) return { campos: { nota: NOTA_VAZIA } };
  if ([...nota].length > NOTA_MAX) return { campos: { nota: NOTA_LONGA } };
  return { nota };
}

// ORB-133: o que cada recusa do banco quer dizer na conclusão.
function interpretarErroDaConclusao({ status, corpo }) {
  const codigo = corpo?.code;
  if (codigo === 'P0002') return { falha: 'nao_encontrada' };
  if (codigo === '42501') return { falha: 'sem_acesso' };
  if (codigo === '23505') return { falha: 'ocorrencia_concluida' };
  if (codigo === '22023') {
    return { falha: 'dados_invalidos', campos: { nota: corpo.message === NOTA_LONGA ? NOTA_LONGA : NOTA_VAZIA } };
  }
  console.error('Erro do banco ao concluir:', status, corpo);
  return { falha: 'falha_gravacao' };
}

// ORB-135: nível (um dos 4), justificativa (1..1000 sem espaços nas pontas) e versao (obrigatória: null ou inteiro positivo).
function validarRevisaoPrioridade(dados) {
  const campos = {};
  const corpo = dados !== null && typeof dados === 'object' && !Array.isArray(dados) ? dados : {};

  if (typeof corpo.nivel !== 'string' || !NIVEIS_VALIDOS.has(corpo.nivel)) {
    campos.nivel = NIVEL_INVALIDO;
  }

  const justificativa = typeof corpo.justificativa === 'string' ? corpo.justificativa.trim() : '';
  if (!justificativa) campos.justificativa = JUSTIFICATIVA_VAZIA;
  else if ([...justificativa].length > NOTA_MAX) campos.justificativa = NOTA_LONGA;

  const versao = corpo.versao;
  const versaoValida = versao === null || (Number.isInteger(versao) && versao >= 1 && versao <= MAIOR_ID);
  if (!versaoValida) campos.versao = VERSAO_INVALIDA;

  if (Object.keys(campos).length > 0) return { campos };
  return { nivel: corpo.nivel, justificativa, versao };
}

// ORB-135: tradução dos erros da função revisar_prioridade.
function interpretarErroDaRevisaoPrioridade({ status, corpo }) {
  const codigo = corpo?.code;
  if (codigo === 'P0002') return { falha: 'nao_encontrada' };
  if (codigo === '42501') return { falha: 'sem_acesso' };
  if (codigo === '23505') return { falha: 'prioridade_alterada' };
  if (codigo === '55000') return { falha: 'prioridade_nao_revisavel' };
  if (codigo === '22023') {
    if (corpo.message === NIVEL_INVALIDO) return { falha: 'dados_invalidos', campos: { nivel: NIVEL_INVALIDO } };
    if (corpo.message === JUSTIFICATIVA_VAZIA || corpo.message === NOTA_LONGA) {
      return { falha: 'dados_invalidos', campos: { justificativa: corpo.message } };
    }
    return { falha: 'dados_invalidos', campos: { versao: VERSAO_INVALIDA } };
  }
  console.error('Erro do banco ao revisar prioridade:', status, corpo);
  return { falha: 'falha_gravacao' };
}

// O contrato do ORB-87 tem um 503 só para o banco indisponível: falha_consulta, também na gravação.
const comoConsulta = (falha) => (falha === 'falha_gravacao' ? 'falha_consulta' : falha);

// Telemetria da IA: uma linha JSON por chamada, nunca com o texto do relato nem a chave.
// "origem" só aparece nas chamadas do lote da fila (ORB-98) e na prioridade pedida pela rota de categoria
// (ORB-119); as das rotas seguem como no ORB-87 e no ORB-95.
function registrarTelemetriaIa(evento, { modelo, chamada, motivoInvalido, resultado, origem, tentativa, ...extras }) {
  console.log(JSON.stringify({
    evento,
    ...extras,
    modelo,
    status: motivoInvalido ? 'resposta_invalida' : chamada.status,
    motivo_invalido: motivoInvalido ?? null,
    tokens_entrada: chamada.usage?.prompt_tokens ?? null,
    tokens_saida: chamada.usage?.completion_tokens ?? null,
    duracao_ms: chamada.duracaoMs,
    resultado,
    ...(origem ? { origem } : {}),
    ...(tentativa ? { tentativa } : {}),
  }));
}

// Confere o condomínio pedido na consulta da fila.
export function validarCondominio(texto) {
  if (!FORMATO_ID.test(texto ?? '')) return { campos: { condominio_id: SEM_CONDOMINIO } };
  return { condominioId: Number(texto) };
}

// Confere os campos básicos do relato (compartilhado entre o registro e a sugestão de perguntas).
function validarBaseRelato(dados) {
  const campos = {};
  const texto = (valor) => (typeof valor === 'string' ? valor.trim() : '');

  if (!Number.isInteger(dados?.condominio_id) || dados.condominio_id <= 0) {
    campos.condominio_id = SEM_CONDOMINIO;
  }
  const local = texto(dados?.local);
  if (!local) campos.local = 'Informe o local do problema.';
  else if (local.length > 120) campos.local = 'Use no máximo 120 caracteres.';

  const descricao = texto(dados?.descricao);
  if (!descricao) campos.descricao = 'Descreva o problema.';
  else if (descricao.length > 2000) campos.descricao = 'Use no máximo 2000 caracteres.';

  return {
    campos,
    relato: { condominioId: dados?.condominio_id, local, descricao },
  };
}

function validarPedidoPerguntas(dados) {
  const { campos, relato } = validarBaseRelato(dados);
  if (Object.keys(campos).length > 0) return { campos };
  return { relato };
}

function validarComplementos(valor) {
  if (valor === undefined || valor === null) return { complementos: [] };
  if (!Array.isArray(valor)) return { erro: 'Envie uma lista de complementos.' };
  if (valor.length > MAX_PERGUNTAS) return { erro: `Envie no máximo ${MAX_PERGUNTAS} complementos.` };

  const complementos = [];
  for (const item of valor) {
    if (item === null || typeof item !== 'object' || Array.isArray(item)) {
      return { erro: 'Cada complemento precisa de pergunta e resposta.' };
    }
    const pergunta = typeof item.pergunta === 'string' ? item.pergunta.trim() : '';
    const resposta = typeof item.resposta === 'string' ? item.resposta.trim() : '';
    if (!pergunta || !resposta) {
      return { erro: 'Cada complemento precisa de pergunta e resposta.' };
    }
    if (pergunta.length > PERGUNTA_MAX) {
      return { erro: `Use no máximo ${PERGUNTA_MAX} caracteres em cada pergunta.` };
    }
    if (resposta.length > RESPOSTA_MAX) {
      return { erro: `Use no máximo ${RESPOSTA_MAX} caracteres em cada resposta.` };
    }
    complementos.push({ pergunta, resposta });
  }
  return { complementos };
}

// Confere os campos do formulário. Devolve as mensagens por campo,
// para o formulário mostrar cada erro embaixo do campo certo.
function validarOcorrencia(dados) {
  const { campos, relato } = validarBaseRelato(dados);

  const categoria = dados?.categoria ?? null;
  if (categoria !== null && (typeof categoria !== 'string' || !FORMATO_CATEGORIA.test(categoria))) {
    campos.categoria = TOPICO_INVALIDO;
  }
  if (typeof dados?.id_solicitacao !== 'string' || !FORMATO_UUID.test(dados.id_solicitacao)) {
    campos.id_solicitacao = 'Identificador de envio ausente ou inválido.';
  }
  const complementos = validarComplementos(dados?.complementos);
  if (complementos.erro) {
    campos.complementos = complementos.erro;
  }

  if (Object.keys(campos).length > 0) return { campos };
  return {
    ocorrencia: {
      ...relato,
      categoria,
      origem: 'formulario',
      idSolicitacao: dados.id_solicitacao,
      ...(complementos.complementos.length > 0 ? { complementos: complementos.complementos } : {}),
    },
  };
}

// Transforma a recusa do banco numa falha que o formulário entende.
function interpretarErroDoBanco({ status, corpo }) {
  const codigo = corpo?.code;
  if (codigo === '42501') return { falha: 'sem_acesso' };
  if (codigo === '23503') {
    const campo = String(corpo?.details ?? corpo?.message ?? '').includes('categoria') ? 'categoria' : 'condominio_id';
    const mensagem = campo === 'categoria' ? TOPICO_INVALIDO : 'Condomínio não encontrado.';
    return { falha: 'dados_invalidos', campos: { [campo]: mensagem } };
  }
  if (codigo === '23514' || codigo === '22001') {
    return { falha: 'dados_invalidos', mensagem: 'Confira o local e a descrição.' };
  }
  console.error('Erro do banco ao gravar:', status, corpo);
  return { falha: 'falha_gravacao' };
}

export function criarServicoOcorrencias(repositorio, ia, { timeoutPerguntasMs = 5000 } = {}) {
  // ORB-98: condomínios com lote de sugestões em andamento neste processo (no máximo um por condomínio).
  // A reserva no banco é o que impede chamada duplicada; este controle só evita trabalho repetido.
  const lotesEmAndamento = new Set();

  // ORB-116: a ocorrência que o síndico vai ver ou encaminhar. Lida com o token da pessoa antes de tudo:
  // quem não enxerga recebe 404, sem saber que o número existe; quem enxerga e não é síndico, 403.
  async function lerComoSindico(token, id, ler = repositorio.buscarOcorrencia) {
    const atual = await ler(token, id);
    if (atual.falha) return atual;
    const linha = atual.dados[0];
    if (!linha) return { falha: 'nao_encontrada' };
    const vinculo = await repositorio.buscarVinculo(token, linha.condominio_id);
    if (vinculo.falha) return vinculo;
    if (vinculo.dados[0]?.papel !== 'sindico') return { falha: 'sem_acesso' };
    return { linha };
  }

  const servico = {
    // Síndico recebe a fila inteira; morador recebe só os chamados dele (regra do ORB-18, na RLS).
    async listarFila(token, condominioId, paginacao) {
      // 1. A pessoa tem vínculo com esse condomínio, e o papel dela consulta a fila?
      const vinculo = await repositorio.buscarVinculo(token, condominioId);
      if (vinculo.falha) return vinculo;
      if (vinculo.dados.length === 0) return { falha: 'sem_acesso' };
      const { papel } = vinculo.dados[0];
      if (!PAPEIS_DE_OCORRENCIA.includes(papel)) return { falha: 'sem_acesso' };

      // 2. Morador (ORB-144): só os relatos próprios, ordenados por ultima_atualizacao, sem id nem triagem.
      if (papel === 'morador') {
        const fila = await repositorio.listarProprias(token, condominioId, paginacao);
        if (fila.falha) return fila;
        return {
          papel,
          total: fila.total,
          // Campos explícitos: a view da fila tem colunas de prioridade que são só do síndico.
          ocorrencias: fila.dados.map(({ numero, local, resumo, status, criado_em, ultima_atualizacao }) => ({
            numero, local, resumo, status, criado_em, ultima_atualizacao,
          })),
        };
      }

      // 3. A fila do síndico. ORB-91: vê os relatos agrupados no bloco do incidente, não na lista.
      const fila = await repositorio.listarFila(token, condominioId, paginacao, { semAgrupados: true, ordenarPorPrioridade: true });
      if (fila.falha) return fila;
      return { papel, total: fila.total, ocorrencias: fila.dados.map((linha) => itemDaFila(linha, papel)) };
    },

    async registrar(token, dados) {
      // 1. O que foi enviado está certo?
      const { campos, ocorrencia } = validarOcorrencia(dados);
      if (campos) return { falha: 'dados_invalidos', campos };

      // 2. Grava NO NOME da pessoa.
      const gravacao = await repositorio.registrar(token, ocorrencia);
      if (gravacao.falha) return gravacao;
      if (gravacao.erro) return interpretarErroDoBanco(gravacao.erro);

      // 3. Só depois de salvo devolve o número para a tela de confirmação.
      const registro = Array.isArray(gravacao.dados) ? gravacao.dados[0] : null;
      // sem número: o identificador já foi usado num registro que esta conta não enxerga
      if (!registro?.numero) return { falha: 'conflito' };
      return { registro: { numero: registro.numero, ja_existia: registro.ja_existia } };
    },

    // Sugestão de até 2 perguntas complementares antes do registro (stateless).
    // Falha ou ausência da IA devolve status "indisponivel" sem bloquear o envio.
    async sugerirPerguntas(token, dados, idioma) {
      const { campos, relato } = validarPedidoPerguntas(dados);
      if (campos) return { falha: 'dados_invalidos', campos };

      const vinculo = await repositorio.buscarVinculo(token, relato.condominioId);
      if (vinculo.falha) return vinculo;
      if (vinculo.dados.length === 0) return { falha: 'sem_acesso' };
      if (!PAPEIS_DE_OCORRENCIA.includes(vinculo.dados[0].papel)) return { falha: 'sem_acesso' };

      if (!ia?.ativa) {
        console.warn('IA desligada: configure OPENAI_BASE_URL, OPENAI_API_KEY e OPENAI_MODEL para sugerir perguntas.');
        return { resposta: { status: 'indisponivel', perguntas: [] } };
      }

      const chamada = await ia.completar({
        mensagens: montarMensagensPerguntas({ local: relato.local, descricao: relato.descricao }, idioma),
        formato: formatoRespostaPerguntas(),
        timeoutMs: timeoutPerguntasMs,
      });
      const validada = chamada.status === 'ok' ? validarRespostaPerguntas(chamada.conteudo) : null;
      const motivoInvalido = validada && !validada.ok ? validada.motivo_invalido : null;

      let resposta;
      if (validada?.ok) {
        resposta = validada.perguntas.length > 0
          ? { status: 'com_perguntas', perguntas: validada.perguntas }
          : { status: 'sem_perguntas', perguntas: [] };
      } else {
        resposta = { status: 'indisponivel', perguntas: [] };
      }

      registrarTelemetriaIa('sugestao_perguntas', {
        qtd_perguntas: resposta.perguntas.length,
        truncada: Boolean(validada?.truncada),
        modelo: ia.modelo,
        chamada,
        motivoInvalido,
        resultado: resposta.status,
      });
      return { resposta };
    },

    // ORB-87: sugestão de categoria pela IA. Falha da IA não é erro: a ocorrência fica em a_classificar.
    // ORB-98: o lote da fila usa este mesmo caminho, com origem 'lote_fila' só na telemetria.
    // ORB-102: a falha da chamada (temporária ou permanente) vai com a tentativa; o lote passa a tentativa.
    async sugerirCategoria(token, numero, { origem, tentativa, idioma } = {}) {
      const id = lerNumero(numero);
      if (!id) return { falha: 'nao_encontrada' };

      // 1. O estado atual. A RLS só mostra a ocorrência a quem a registrou e ao síndico do condomínio;
      // para quem não a enxerga, a resposta é a mesma de um número que não existe.
      const atual = await repositorio.buscarClassificacao(token, id);
      if (atual.falha) return atual;
      if (atual.dados.length === 0) return { falha: 'nao_encontrada' };
      const linha = atual.dados[0];
      const responder = (dados) => ({ resposta: { numero: linha.numero, classificacao: montarClassificacao(dados) } });

      // 2. Já sugerida ou decidida: devolve como está, sem chamar a IA de novo.
      if (linha.classificacao !== SEM_CATEGORIA) return responder(linha);

      // 3. Sem configuração, não há o que tentar. A tentativa não é registrada,
      // para a ocorrência ainda poder receber sugestão quando a IA for ligada.
      if (!ia?.ativa) {
        console.warn('IA desligada: configure OPENAI_BASE_URL, OPENAI_API_KEY e OPENAI_MODEL para sugerir categorias.');
        return responder(linha);
      }

      // 4. Só local e descrição vão para a IA, com as categorias do catálogo.
      const relato = await repositorio.buscarRelato(token, id);
      if (relato.falha) return relato;
      if (relato.dados.length === 0) return { falha: 'nao_encontrada' };
      const catalogo = await repositorio.listarCategorias(token);
      if (catalogo.falha) return catalogo;
      const categorias = catalogo.dados;

      const chamada = await ia.completar({
        mensagens: montarMensagens({ ...relato.dados[0], categorias }, idioma),
        formato: formatoResposta(categorias),
      });
      const validada = chamada.status === 'ok' ? validarResposta(chamada.conteudo, categorias) : null;
      const motivoInvalido = validada && !validada.ok ? validada.motivo_invalido : null;
      const slug = validada?.ok && validada.categoria !== SEM_CATEGORIA ? validada.categoria : null;
      const falha = tipoDeFalha(chamada, validada);

      // 5. Grava pelo banco, que nunca sobrescreve uma decisão do síndico tomada no meio tempo.
      // Sem sugestão válida, a chamada só registra a tentativa.
      const gravacao = await repositorio.registrarSugestao(token, {
        numero: linha.numero, slug, motivo: slug ? validada.motivo : null, modelo: ia.modelo, falha,
      });
      const gravada = gravacao.dados?.[0];
      let resultado;
      if (gravada) {
        resultado = responder(gravada);
      } else if (slug) {
        if (gravacao.erro) console.error('Erro do banco ao gravar a sugestão:', gravacao.erro.status, gravacao.erro.corpo);
        resultado = { falha: comoConsulta(gravacao.falha ?? 'falha_consulta') };
      } else {
        console.error('Sugestão de categoria: o banco não registrou a tentativa.', gravacao.falha ?? gravacao.erro?.corpo?.code);
        resultado = responder(linha);
      }

      registrarTelemetriaIa('sugestao_categoria', {
        numero: linha.numero, modelo: ia.modelo, chamada, motivoInvalido,
        resultado: resultado.resposta?.classificacao.estado ?? resultado.falha,
        falha, origem, tentativa,
      });
      return resultado;
    },

    // ORB-95: prioridade sugerida pela IA. Falha da IA não é erro: a resposta fica indisponível.
    // Relato, complementos e base vêm de uma leitura só; o banco descarta a resposta se a base mudou.
    async sugerirPrioridade(token, numero, { origem, tentativa, idioma } = {}) {
      const id = lerNumero(numero);
      if (!id) return { falha: 'nao_encontrada' };

      // 1. O estado atual. Quem não enxerga a ocorrência (RLS) recebe o mesmo que um número que não existe.
      const atual = await repositorio.buscarPrioridade(token, id);
      if (atual.falha) return atual;
      if (atual.dados.length === 0) return { falha: 'nao_encontrada' };
      const linha = atual.dados[0];
      const responder = (dados) => ({ resposta: { numero: linha.numero, prioridade: montarPrioridade(dados) } });

      // 2. Já sugerida, em revisão humana ou desatualizada: devolve como está, sem chamar a IA.
      // A nova tentativa depois de uma falha temporária vem do lote da fila (ORB-102).
      if (linha.sugestao_prioridade) return responder(linha);

      // 3. Sem configuração, nada é registrado: a ocorrência ainda pode receber sugestão quando a IA for ligada.
      if (!ia?.ativa) {
        console.warn('IA desligada: configure OPENAI_BASE_URL, OPENAI_API_KEY e OPENAI_MODEL para sugerir prioridades.');
        return responder(linha);
      }

      // 4. Vão para a IA só local, descrição, complementos e o nome da categoria que vale com o sinal do peso
      // (ORB-119, como dica). A base e o slug da categoria ficam na API para a gravação.
      const lido = await repositorio.buscarRelatoPrioridade(token, id);
      if (lido.falha) return lido;
      if (lido.dados.length === 0) return { falha: 'nao_encontrada' };
      const {
        local, descricao, complementos, base, categoria, categoria_nome: categoriaNome, peso_prioridade: peso,
      } = lido.dados[0];

      const chamada = await ia.completar({
        mensagens: montarMensagensPrioridade({
          local, descricao, complementos, categoria: categoria ? { nome: categoriaNome, peso } : null,
        }, idioma),
        formato: formatoRespostaPrioridade(),
      });
      const validada = chamada.status === 'ok' ? validarRespostaPrioridade(chamada.conteudo) : null;
      const motivoInvalido = validada && !validada.ok ? validada.motivo_invalido : null;
      const nivel = validada?.ok ? validada.prioridade : null;
      const falha = tipoDeFalha(chamada, validada);

      // 5. Grava pelo banco, que não sobrescreve uma sugestão e descarta a resposta sobre um relato que mudou.
      // Sem sugestão válida, a chamada só registra a tentativa.
      const gravacao = await repositorio.registrarPrioridade(token, {
        numero: linha.numero, nivel, motivo: nivel ? validada.motivo : null, modelo: ia.modelo, base, categoria, falha,
      });
      const gravada = gravacao.dados?.[0];
      let resultado;
      if (gravada) {
        resultado = responder(gravada);
      } else if (nivel) {
        if (gravacao.erro) console.error('Erro do banco ao gravar a prioridade:', gravacao.erro.status, gravacao.erro.corpo);
        resultado = { falha: comoConsulta(gravacao.falha ?? 'falha_consulta') };
      } else {
        console.error('Sugestão de prioridade: o banco não registrou a tentativa.', gravacao.falha ?? gravacao.erro?.corpo?.code);
        resultado = responder(linha);
      }

      registrarTelemetriaIa('sugestao_prioridade', {
        numero: linha.numero,
        qtd_complementos: Array.isArray(complementos) ? complementos.length : 0,
        peso_prioridade: categoria ? peso : null,
        modelo: ia.modelo, chamada, motivoInvalido,
        resultado: resultado.resposta?.prioridade.estado ?? resultado.falha,
        falha, origem, tentativa,
      });
      return resultado;
    },

    // ORB-87: o síndico confirma (mesmo slug da sugestão) ou corrige (outro slug). O banco decide qual.
    async classificar(token, numero, dados) {
      const id = lerNumero(numero);
      if (!id) return { falha: 'nao_encontrada' };
      const slug = dados?.categoria;
      if (typeof slug !== 'string' || !FORMATO_CATEGORIA.test(slug)) {
        return { falha: 'dados_invalidos', campos: { categoria: CATEGORIA_INVALIDA } };
      }

      // A função do banco ignora a RLS e responderia "não é síndico" (403) para uma ocorrência
      // de outro condomínio, revelando que o número existe. Lendo antes com o token da pessoa,
      // quem não enxerga recebe 404, como no POST da sugestão. O 403 fica para quem enxerga,
      // mas não é síndico (o morador que registrou).
      const atual = await repositorio.buscarClassificacao(token, id);
      if (atual.falha) return atual;
      if (atual.dados.length === 0) return { falha: 'nao_encontrada' };

      const gravacao = await repositorio.classificar(token, numero, slug);
      if (gravacao.falha) return { falha: comoConsulta(gravacao.falha) };
      if (gravacao.erro) return interpretarErroDaClassificacao(gravacao.erro);
      const linha = gravacao.dados?.[0];
      if (!linha) return { falha: 'falha_consulta' };
      return { resposta: { numero: linha.numero, classificacao: montarClassificacao(linha) } };
    },

    // ORB-120 / ORB-133 / ORB-144: detalhe da ocorrência conforme o papel no condomínio.
    // Síndico: relato completo, quem registrou, histórico e conclusão. Morador que registrou: só o recorte
    // de andamento e conclusão (sem autor). Quem não enxerga, prestador ou sem vínculo recebe 404.
    async consultarDetalhe(token, numero) {
      const id = lerNumero(numero);
      if (!id) return { falha: 'nao_encontrada' };

      const atual = await repositorio.buscarCabecalho(token, id);
      if (atual.falha) return atual;
      const linha = atual.dados[0];
      if (!linha) return { falha: 'nao_encontrada' };

      const vinculo = await repositorio.buscarVinculo(token, linha.condominio_id);
      if (vinculo.falha) return vinculo;
      const papel = vinculo.dados[0]?.papel;

      if (papel === 'morador') {
        const andamento = await repositorio.buscarAndamento(token, [id]);
        if (andamento.falha) return andamento;
        const item = andamento.dados[0];
        if (!item) return { falha: 'nao_encontrada' };
        return {
          resposta: {
            papel: 'morador', ...linha, ultima_atualizacao: item.ultima_atualizacao, conclusao: item.conclusao,
          },
        };
      }
      if (papel !== 'sindico') return { falha: 'nao_encontrada' };

      const [relato, registro, linhaDoTempo, prioridadeVigente] = await Promise.all([
        repositorio.buscarRelatoCompleto(token, id),
        repositorio.buscarRegistro(token, id),
        repositorio.buscarHistorico(token, id),
        repositorio.buscarPrioridadeVigente(token, id),
      ]);
      if (relato.falha) return relato;
      if (relato.dados.length === 0) return { falha: 'nao_encontrada' };
      if (registro.falha) return registro;
      if (linhaDoTempo.falha) return linhaDoTempo;
      if (prioridadeVigente.falha) return prioridadeVigente;
      const { registrado_por = null } = registro.dados[0] ?? {};
      const { historico = null, conclusao = null } = linhaDoTempo.dados[0] ?? {};
      const pv = prioridadeVigente.dados[0] ?? {};
      return {
        resposta: {
          papel, ...linha, ...relato.dados[0], registrado_por, historico, conclusao,
          em_incidente: Boolean(pv.em_incidente), prioridade: montarPrioridadeDetalhe(pv),
        },
      };
    },

    // ORB-116: quem responde pela ocorrência e quem encaminhou. Só o síndico consulta.
    async consultarEncaminhamento(token, numero) {
      const id = lerNumero(numero);
      if (!id) return { falha: 'nao_encontrada' };
      const { linha, falha } = await lerComoSindico(token, id);
      if (falha) return { falha };

      const atual = await repositorio.buscarEncaminhamento(token, id);
      if (atual.falha) return atual;
      const { responsavel = null, encaminhamento = null } = atual.dados[0] ?? {};
      return {
        resposta: {
          numero: linha.numero, status: linha.status, classificacao: montarClassificacao(linha),
          responsavel, encaminhamento,
        },
      };
    },

    // ORB-116: o síndico assume ou delega. A resposta sai do que o banco gravou; num conflito, não relê.
    async encaminhar(token, numero, dados) {
      const id = lerNumero(numero);
      if (!id) return { falha: 'nao_encontrada' };
      const { campos, usuarioId } = validarEncaminhamento(dados);
      if (campos) return { falha: 'dados_invalidos', campos };
      const { linha, falha } = await lerComoSindico(token, id);
      if (falha) return { falha };

      const gravacao = await repositorio.encaminhar(token, numero, usuarioId);
      if (gravacao.falha) return { falha: gravacao.falha };
      if (gravacao.erro) return interpretarErroDoEncaminhamento(gravacao.erro);
      const gravada = gravacao.dados?.[0];
      if (!gravada) return { falha: 'falha_gravacao' };
      return {
        resposta: {
          numero: gravada.numero, status: gravada.status, classificacao: montarClassificacao(linha),
          responsavel: gravada.responsavel, encaminhamento: gravada.encaminhamento, alterado: gravada.alterado,
        },
      };
    },

    // ORB-133: conclui com a nota. Não lê a ocorrência antes: o responsável prestador não a enxerga pela RLS,
    // e o banco decide quem pode. A resposta sai do que o banco gravou; num conflito, não relê.
    async concluir(token, numero, dados) {
      const id = lerNumero(numero);
      if (!id) return { falha: 'nao_encontrada' };
      const { campos, nota } = validarConclusao(dados);
      if (campos) return { falha: 'dados_invalidos', campos };

      const gravacao = await repositorio.concluir(token, numero, nota);
      if (gravacao.falha) return { falha: gravacao.falha };
      if (gravacao.erro) return interpretarErroDaConclusao(gravacao.erro);
      const gravada = gravacao.dados?.[0];
      if (!gravada) return { falha: 'falha_gravacao' };
      const { numero: protocolo, status, conclusao, historico, alterado } = gravada;
      return { resposta: { numero: protocolo, status, conclusao, historico, alterado } };
    },

    // ORB-135: o síndico revisa ou confirma a prioridade de relato avulso aberto, com trava e versão no banco.
    async revisarPrioridade(token, numero, dados) {
      const id = lerNumero(numero);
      if (!id) return { falha: 'nao_encontrada' };
      const { campos, nivel, justificativa, versao } = validarRevisaoPrioridade(dados);
      if (campos) return { falha: 'dados_invalidos', campos };

      const gravacao = await repositorio.revisarPrioridade(token, { numero, nivel, justificativa, versao });
      if (gravacao.falha) return { falha: gravacao.falha };
      if (gravacao.erro) return interpretarErroDaRevisaoPrioridade(gravacao.erro);
      const gravada = gravacao.dados?.[0];
      if (!gravada) return { falha: 'falha_gravacao' };
      return {
        resposta: {
          numero: gravada.numero,
          alterado: gravada.alterado,
          prioridade: montarPrioridadeDetalhe(gravada),
          historico: gravada.historico ?? null,
        },
      };
    },

    // ORB-98: recupera a sugestão das ocorrências que nunca tiveram tentativa (o morador saiu da página
    // antes de o front pedir). A rota da fila chama depois de responder, sem esperar: nada daqui muda a fila.
    // ORB-102: o banco reserva tarefas de categoria e de prioridade, até 5 somando as duas, categoria primeiro,
    // incluindo a nova tentativa depois de uma falha temporária.
    // Nunca rejeita: qualquer problema vai só para o log, e as ocorrências seguem para o síndico classificar.
    async recuperarSugestoes(token, condominioId, idioma) {
      // 1. IA desligada: não reserva nada, para as ocorrências poderem receber sugestão quando ela for ligada.
      if (!ia?.ativa) return { ignorado: 'ia_desligada' };
      // 2. Um lote por condomínio por vez neste processo.
      if (lotesEmAndamento.has(condominioId)) return { ignorado: 'lote_em_andamento' };
      lotesEmAndamento.add(condominioId);
      try {
        // 3. Reserva no banco antes de chamar a IA: outra aba ou outra abertura não pega as mesmas.
        const reserva = await repositorio.reservarSugestoes(token, condominioId, LIMITE_LOTE);
        if (!Array.isArray(reserva.dados)) {
          console.error('Lote de sugestões: a reserva falhou.', condominioId, reserva.falha ?? reserva.erro?.corpo?.code);
          return { reservadas: 0, processadas: 0 };
        }
        const tarefas = reserva.dados;

        // 4. Uma de cada vez, na ordem da reserva, pelo mesmo caminho das rotas de sugestão.
        const sugerir = { categoria: servico.sugerirCategoria, prioridade: servico.sugerirPrioridade };
        let processadas = 0;
        for (const [indice, { numero, tipo, tentativa }] of tarefas.entries()) {
          if (!Object.hasOwn(sugerir, tipo)) {
            console.error('Lote de sugestões: tarefa de tipo desconhecido em', numero, tipo);
            continue;
          }
          const resultado = await sugerir[tipo](token, numero, { origem: 'lote_fila', tentativa, idioma });
          if (resultado.falha === 'sessao_invalida') {
            // As seguintes falhariam igual. As reservadas e não gravadas voltam ao lote depois de 30 minutos
            // (reserva órfã), sem contar como tentativa.
            console.error(`Lote de sugestões: a sessão expirou; ${tarefas.length - indice} reservada(s) ficam sem sugestão.`, condominioId);
            return { reservadas: tarefas.length, processadas, interrompido: 'sessao_invalida' };
          }
          processadas += 1;
          if (resultado.falha) console.error('Lote de sugestões: falha em', numero, tipo, resultado.falha);
        }
        return { reservadas: tarefas.length, processadas };
      } catch (erro) {
        console.error('Lote de sugestões: erro inesperado.', condominioId, erro?.message);
        return { reservadas: 0, processadas: 0 };
      } finally {
        lotesEmAndamento.delete(condominioId);
      }
    },
  };

  return servico;
}
