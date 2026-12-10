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
  tentarNovamente: 'Tentar novamente',
  responsavelAtual: 'Responsável atual',
  naoAtribuido: 'Ainda não atribuído',
  registro: 'Registro',
  categoria: 'Categoria',
  confirmarCategoria: 'Confirmar categoria',
  proximaAcao: 'Próxima ação',
  delegar: 'Delegar',
  assumir: 'Assumir',
  responsavel: 'Responsável',
  salvar: 'Salvar encaminhamento',
  voceSeraOResponsavel: 'Você será o responsável',
  avisoAoAssumir: 'A ocorrência passará para Em atendimento e a decisão ficará no histórico.',
  assumirOcorrencia: 'Assumir ocorrência',
  solucao: 'Solução aplicada',
  nota: 'O que foi feito? · Obrigatório',
  concluir: 'Concluir ocorrência',
  concluindo: 'Concluindo…',
  notaVazia: 'Descreva o que foi feito.',
  falhaAoConcluir: 'Não foi possível concluir. Sua nota foi mantida. Tente novamente.',
  jaConcluida: 'Esta ocorrência já foi concluída. A tela foi atualizada.',
  semSolucao: 'Sem registro da solução.',
  historico: 'Histórico',
  conflito:
    'O responsável desta ocorrência foi alterado por outra pessoa. A tela foi atualizada; confira antes de continuar.',
}

const juntar = (...partes) => partes.filter(Boolean).join(' · ')

export function textoDaSugestao(areaNome, condominio) {
  return `Sugestão de ${areaNome} para o ${condominio}.`
}

export function textoDaEscolha(condominio) {
  return `Escolha uma pessoa elegível do ${condominio}.`
}

export function textoDeQuemAssume(nome, condominio) {
  return juntar(nome?.trim(), `Síndico do ${condominio}`)
}

export function textoDaOpcao(pessoa) {
  return juntar(pessoa.nome_completo, pessoa.areas?.map((area) => area.nome).join(', '))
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
  if (nome) titulo = assumiu ? `${nome} assumiu o atendimento` : `Encaminhada para ${nome}`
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
  const comAutor = (verbo) => (autor ? `${verbo} por ${autor}` : verbo)

  if (evento.tipo === 'registro') {
    return { titulo: comAutor('Registrada'), detalhe: juntar(quando, local) }
  }
  if (evento.tipo === 'conclusao') return { titulo: comAutor('Concluída'), detalhe: quando }
  const detalhe = juntar(quando, autor && `por ${autor}`)
  if (evento.tipo === 'prioridade') {
    return { titulo: `Prioridade: ${mudancaDePrioridade(evento)}`, detalhe, justificativa: evento.justificativa }
  }
  if (evento.tipo !== 'encaminhamento') return { titulo: 'Atualização da ocorrência', detalhe }
  if (evento.autor && evento.autor.usuario_id === evento.responsavel?.usuario_id) {
    return { titulo: comAutor('Assumida'), detalhe: quando }
  }
  const nome = rotuloDoResponsavel(evento.responsavel)
  return { titulo: `Encaminhada para ${nome}`, detalhe }
}

// O histórico na tela, do evento mais novo para o mais antigo (a API manda na ordem contrária).
export function linhasDoHistorico(historico, local, agora) {
  return historico.map((evento) => linhaDoEvento(evento, local, agora)).reverse()
}

// A linha do item da fila. Sem encaminhamento, ou para o morador, que não recebe o campo, nada.
export function textoDoResponsavelNaFila(responsavel) {
  if (!responsavel) return null
  const nome = rotuloDoResponsavel(responsavel)
  return nome === DE_RESPONSAVEIS.semNome ? nome : `Responsável: ${nome}`
}
