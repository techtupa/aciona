import { t } from '../i18n/idioma.js'
import { mudancaDePrioridade } from '../ocorrencias/prioridade.js'
import { dataEHora } from '../ocorrencias/data.js'
import { rotuloDoResponsavel, TEXTOS as DE_RESPONSAVEIS } from '../responsaveis/textos.js'

// Textos do encaminhamento: os dos prints do ORB-20 e, quando a tela de responsáveis já tem o mesmo, o dela.
export const TEXTOS = {
  carregando: DE_RESPONSAVEIS.carregando,
  selecionePessoa: DE_RESPONSAVEIS.selecionePessoa,
  nenhumaPessoa: DE_RESPONSAVEIS.nenhumaPessoa,
  semElegivel: DE_RESPONSAVEIS.semElegivel,
  mostrarMaisPessoas: DE_RESPONSAVEIS.mostrarMaisPessoas,
  falhaNaLista: DE_RESPONSAVEIS.falhaConsulta,
  salvando: DE_RESPONSAVEIS.salvando,
  falhaAoSalvar: DE_RESPONSAVEIS.falhaAoSalvar,
  tentarNovamente: t('Tentar novamente'),
  responsavelAtual: t('Responsável atual'),
  naoAtribuido: t('Ainda não atribuído'),
  registro: t('Registro'),
  categoria: t('Categoria'),
  confirmarCategoria: t('Confirmar categoria'),
  proximaAcao: t('Próxima ação'),
  delegar: t('Delegar'),
  assumir: t('Assumir'),
  responsavel: t('Responsável'),
  salvar: t('Salvar encaminhamento'),
  voceSeraOResponsavel: t('Você será o responsável'),
  avisoAoAssumir: t('A ocorrência passará para Em atendimento e a decisão ficará no histórico.'),
  assumirOcorrencia: t('Assumir ocorrência'),
  solucao: t('Solução aplicada'),
  nota: t('O que foi feito? · Obrigatório'),
  concluir: t('Concluir ocorrência'),
  concluindo: t('Concluindo…'),
  notaVazia: t('Descreva o que foi feito.'),
  falhaAoConcluir: t('Não foi possível concluir. Sua nota foi mantida. Tente novamente.'),
  jaConcluida: t('Esta ocorrência já foi concluída. A tela foi atualizada.'),
  semSolucao: t('Sem registro da solução.'),
  historico: t('Histórico'),
  conflito:
    t('O responsável desta ocorrência foi alterado por outra pessoa. A tela foi atualizada; confira antes de continuar.'),
}

const juntar = (...partes) => partes.filter(Boolean).join(' · ')

export function textoDaSugestao(areaNome, condominio) {
  return t('Sugestão de {} para o {}.', t(areaNome), condominio)
}

export function textoDaEscolha(condominio) {
  return t('Escolha uma pessoa elegível do {}.', condominio)
}

export function textoDeQuemAssume(nome, condominio) {
  return juntar(nome?.trim(), t('Síndico do {}', condominio))
}

export function textoDaOpcao(pessoa) {
  return juntar(pessoa.nome_completo, pessoa.areas?.map((area) => t(area.nome)).join(', '))
}

export function textoDoResponsavelAtual(responsavel) {
  return responsavel ? rotuloDoResponsavel(responsavel) : TEXTOS.naoAtribuido
}

export function textoDoRegistro(ocorrencia, agora) {
  return juntar(
    ocorrencia.registrado_por?.nome_completo?.trim(),
    dataEHora(ocorrencia.criado_em, agora),
  )
}

// Quem recebeu e, na outra linha, quem encaminhou e quando. Sem encaminhamento, null.
export function linhaDoEncaminhamento({ responsavel, encaminhamento }, agora) {
  if (!responsavel || !encaminhamento) return null
  const nome = responsavel.nome_completo?.trim()
  const assumiu = encaminhamento.autor?.usuario_id === responsavel.usuario_id
  let titulo = null
  if (nome) titulo = assumiu ? t('{} assumiu o atendimento', nome) : t('Encaminhada para {}', nome)
  return {
    titulo,
    autoria: juntar(
      encaminhamento.autor?.nome_completo?.trim(),
      dataEHora(encaminhamento.criado_em, agora),
    ),
  }
}

function linhaDoEvento(evento, local, agora) {
  const autor = evento.autor?.nome_completo?.trim()
  const quando = dataEHora(evento.criado_em, agora)
  const comAutor = (verbo) => (autor ? t('{} por {}', verbo, autor) : verbo)

  if (evento.tipo === 'registro') {
    return { titulo: comAutor(t('Registrada')), detalhe: juntar(quando, local) }
  }
  if (evento.tipo === 'conclusao') return { titulo: comAutor(t('Concluída')), detalhe: quando }
  const detalhe = juntar(quando, autor && t('por {}', autor))
  if (evento.tipo === 'prioridade') {
    return { titulo: t('Prioridade: {}', mudancaDePrioridade(evento)), detalhe, justificativa: evento.justificativa }
  }
  if (evento.tipo !== 'encaminhamento') return { titulo: t('Atualização da ocorrência'), detalhe }
  if (evento.autor && evento.autor.usuario_id === evento.responsavel?.usuario_id) {
    return { titulo: comAutor(t('Assumida')), detalhe: quando }
  }
  const nome = rotuloDoResponsavel(evento.responsavel)
  return { titulo: t('Encaminhada para {}', nome), detalhe }
}

// O histórico na tela, do evento mais novo para o mais antigo (a API manda na ordem contrária).
export function linhasDoHistorico(historico, local, agora) {
  return historico.map((evento) => linhaDoEvento(evento, local, agora)).reverse()
}

// A linha do item da fila. Sem encaminhamento, ou para o morador, que não recebe o campo, nada.
export function textoDoResponsavelNaFila(responsavel) {
  if (!responsavel) return null
  const nome = rotuloDoResponsavel(responsavel)
  return nome === DE_RESPONSAVEIS.semNome ? nome : t('Responsável: {}', nome)
}
