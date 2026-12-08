// ORB-102: o tipo da falha de uma chamada à IA (src/integracoes/ia.mjs), gravado com a tentativa.
// Só a temporária volta ao lote da fila, uma vez, 10 minutos depois. A resposta válida não é falha,
// inclusive a_classificar e revisão humana; com a IA desligada não há tentativa.
export function tipoDeFalha(chamada, validada) {
  if (validada?.ok || chamada.status === 'desligada') return null;
  if (chamada.status === 'timeout') return 'temporaria';
  if (chamada.status === 'erro_http') {
    const http = chamada.erro?.http;
    return http == null || http === 429 || http >= 500 ? 'temporaria' : 'permanente';
  }
  return 'permanente';
}
