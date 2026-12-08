// Textos da tela de responsáveis. Os do protótipo do ORB-58 ficam como estão; os outros foram combinados com o PO.
export const TEXTOS = {
  carregando: 'Carregando…',
  falhaConsulta: 'Não foi possível carregar os responsáveis. Tente de novo.',
  semResponsavel: 'Nenhum responsável configurado',
  semNome: 'Responsável sem nome cadastrado',
  semElegivel: 'Nenhuma pessoa elegível neste condomínio.',
  semElegivelNaArea: 'Nenhuma pessoa elegível para esta área.',
  selecionePessoa: 'Selecione uma pessoa',
  nenhumaPessoa: 'Nenhuma pessoa elegível',
  tentarNovamente: 'Tentar novamente',
  mostrarMaisPessoas: 'Mostrar mais pessoas',
  escolhaUmaPessoa: 'Selecione uma pessoa elegível.',
  semTelefone: 'Telefone de contato não informado.',
  salvando: 'Salvando…',
  salvo: 'Responsável salvo.',
  removido: 'Associação removida.',
  falhaAoSalvar: 'Não foi possível salvar. Sua seleção foi mantida. Tente novamente.',
  responsavelAlterado:
    'O responsável desta área foi alterado por outra pessoa. A lista foi atualizada; confira antes de salvar.',
}

// O nome de quem responde pela área. Sem nome, nunca cai para e-mail nem para id.
export function rotuloDoResponsavel(responsavel) {
  if (!responsavel) return TEXTOS.semResponsavel
  const nome = typeof responsavel.nome_completo === 'string' ? responsavel.nome_completo.trim() : ''
  return nome || TEXTOS.semNome
}

// A linha de contato da pessoa selecionada (ORB-65). O telefone vem só da consulta de pessoas elegíveis;
// sem ele (nulo ou em branco), a linha diz que não foi informado. E-mail nunca aparece.
export function textoDeContato(telefone) {
  const numero = typeof telefone === 'string' ? telefone.trim() : ''
  return numero ? `Telefone de contato · ${numero}` : TEXTOS.semTelefone
}
