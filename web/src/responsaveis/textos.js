import { t } from '../i18n/idioma.js'
// Textos da tela de responsáveis. Os do protótipo do ORB-58 ficam como estão; os outros foram combinados com o PO.
export const TEXTOS = {
  carregando: t('Carregando…'),
  falhaConsulta: t('Não foi possível carregar os responsáveis.'),
  semResponsavel: t('Nenhum responsável configurado'),
  semNome: t('Responsável sem nome cadastrado'),
  semElegivel: t('Nenhuma pessoa elegível neste condomínio.'),
  semElegivelNaArea: t('Nenhuma pessoa elegível para esta área.'),
  selecionePessoa: t('Selecione uma pessoa'),
  nenhumaPessoa: t('Nenhuma pessoa elegível'),
  tentarNovamente: t('Tentar novamente'),
  mostrarMaisPessoas: t('Mostrar mais pessoas'),
  escolhaUmaPessoa: t('Selecione uma pessoa elegível.'),
  semTelefone: t('Telefone de contato não informado.'),
  salvando: t('Salvando…'),
  salvo: t('Responsável salvo.'),
  removido: t('Associação removida.'),
  falhaAoSalvar: t('Não foi possível salvar. Sua seleção foi mantida. Tente novamente.'),
  responsavelAlterado:
    t('O responsável desta área foi alterado por outra pessoa. A lista foi atualizada; confira antes de salvar.'),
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
  return numero ? t('Telefone de contato · {}', numero) : TEXTOS.semTelefone
}
