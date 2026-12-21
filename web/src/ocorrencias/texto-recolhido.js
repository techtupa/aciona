import { t } from '../i18n/idioma.js'
// ORB-94: texto em até 2 linhas na fila, com "Ver mais"/"Ver menos" quando passa disso (pedido do Hugo).
// `cortado` é "o texto inteiro passa de 2 linhas", medido na tela com ele aberto ou fechado. Por isso,
// se a tela alarga e o texto passa a caber, o botão some mesmo com ele expandido.
export function textoRecolhido({ cortado, expandido }) {
  if (!cortado) return { mostrarBotao: false, textoBotao: null, recolhido: false }
  return {
    mostrarBotao: true,
    textoBotao: expandido ? t('Ver menos') : t('Ver mais'),
    recolhido: !expandido,
  }
}
