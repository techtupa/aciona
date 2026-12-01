const FORMATO_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FORMATO_CATEGORIA = /^[a-z_]{1,30}$/;
const FORMATO_ID = /^[1-9][0-9]{0,8}$/;

const SEM_CONDOMINIO = 'Informe o condomínio.';
const TOPICO_INVALIDO = 'Tópico inválido.';

// Confere o condomínio pedido na consulta da fila.
export function validarCondominio(texto) {
  if (!FORMATO_ID.test(texto ?? '')) return { campos: { condominio_id: SEM_CONDOMINIO } };
  return { condominioId: Number(texto) };
}

// Confere os campos do formulário. Devolve as mensagens por campo,
// para o formulário mostrar cada erro embaixo do campo certo.
function validarOcorrencia(dados) {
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

  const categoria = dados?.categoria ?? null;
  if (categoria !== null && (typeof categoria !== 'string' || !FORMATO_CATEGORIA.test(categoria))) {
    campos.categoria = TOPICO_INVALIDO;
  }
  if (typeof dados?.id_solicitacao !== 'string' || !FORMATO_UUID.test(dados.id_solicitacao)) {
    campos.id_solicitacao = 'Identificador de envio ausente ou inválido.';
  }

  if (Object.keys(campos).length > 0) return { campos };
  return {
    ocorrencia: {
      condominioId: dados.condominio_id,
      local,
      descricao,
      categoria,
      origem: 'formulario',
      idSolicitacao: dados.id_solicitacao,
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

export function criarServicoOcorrencias(repositorio) {
  return {
    // Síndico recebe a fila inteira; morador recebe só os chamados dele (regra do ORB-18, na RLS).
    async listarFila(token, condominioId, paginacao) {
      // 1. A pessoa tem vínculo com esse condomínio?
      const vinculo = await repositorio.buscarVinculo(token, condominioId);
      if (vinculo.falha) return vinculo;
      if (vinculo.dados.length === 0) return { falha: 'sem_acesso' };

      // 2. A fila
      const fila = await repositorio.listarFila(token, condominioId, paginacao);
      if (fila.falha) return fila;
      return { papel: vinculo.dados[0].papel, total: fila.total, ocorrencias: fila.dados };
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
  };
}
