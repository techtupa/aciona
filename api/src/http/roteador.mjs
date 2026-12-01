import { liberarOrigem, responderPreVoo } from './cors.mjs';
import { sendJson } from './respostas.mjs';

// Um caminho com ":nome" num trecho (ex.: /ocorrencias/:numero/categoria) aceita qualquer valor
// não vazio ali. Devolve a função que confere o caminho pedido e devolve os valores por nome, ou null.
function compararTrechos(modelo) {
  const trechos = modelo.split('/');
  return (caminho) => {
    const pedidos = caminho.split('/');
    if (pedidos.length !== trechos.length) return null;
    const valores = {};
    for (const [i, trecho] of trechos.entries()) {
      if (trecho.startsWith(':')) {
        if (!pedidos[i]) return null;
        valores[trecho.slice(1)] = pedidos[i];
      } else if (trecho !== pedidos[i]) {
        return null;
      }
    }
    return valores;
  };
}

// Cada rota declara { caminho, metodos: { GET: handler } } e recebe daqui o CORS, o pré-voo,
// o 405 com Allow e o 500. O handler recebe (request, response, parametros, trechos),
// em que trechos traz os valores dos ":nome" do caminho.
// cors: false é para a rota sem pré-voo e sem cabeçalhos de CORS.
export function criarRoteador(rotas) {
  const fixas = new Map(rotas.filter((rota) => !rota.caminho.includes(':')).map((rota) => [rota.caminho, rota]));
  const comTrechos = rotas
    .filter((rota) => rota.caminho.includes(':'))
    .map((rota) => ({ rota, comparar: compararTrechos(rota.caminho) }));

  function encontrar(caminho) {
    if (fixas.has(caminho)) return { rota: fixas.get(caminho), trechos: {} };
    for (const { rota, comparar } of comTrechos) {
      const trechos = comparar(caminho);
      if (trechos) return { rota, trechos };
    }
    return null;
  }

  return async (request, response) => {
    try {
      // Endereço que não dá para interpretar vira null e segue como rota desconhecida.
      const url = URL.parse(request.url ?? '/', 'http://localhost');
      const encontrada = url ? encontrar(url.pathname) : null;
      if (!encontrada) {
        sendJson(response, 404, { error: 'not_found' });
        return;
      }

      const { metodos, cors = true } = encontrada.rota;
      if (cors) liberarOrigem(request, response);
      const permitidos = [...Object.keys(metodos), ...(cors ? ['OPTIONS'] : [])].join(', ');

      if (cors && request.method === 'OPTIONS') {
        responderPreVoo(response, permitidos);
        return;
      }
      const handler = metodos[request.method];
      if (!handler) {
        sendJson(response, 405, { error: 'method_not_allowed' }, { Allow: permitidos });
        return;
      }
      await handler(request, response, url.searchParams, encontrada.trechos);
    } catch (erro) {
      console.error('Erro inesperado:', erro);
      if (!response.headersSent) sendJson(response, 500, { error: 'erro_interno', recuperavel: true });
    }
  };
}
