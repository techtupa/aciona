import { liberarOrigem, responderPreVoo } from './cors.mjs';
import { sendJson } from './respostas.mjs';

// Cada rota declara { caminho, metodos: { GET: handler } } e recebe daqui o CORS, o pré-voo,
// o 405 com Allow e o 500. O handler recebe (request, response, parametros).
// cors: false é para a rota sem pré-voo e sem cabeçalhos de CORS.
export function criarRoteador(rotas) {
  const porCaminho = new Map(rotas.map((rota) => [rota.caminho, rota]));

  return async (request, response) => {
    try {
      // Endereço que não dá para interpretar vira null e segue como rota desconhecida.
      const url = URL.parse(request.url ?? '/', 'http://localhost');
      const rota = porCaminho.get(url?.pathname);
      if (!rota) {
        sendJson(response, 404, { error: 'not_found' });
        return;
      }

      const { metodos, cors = true } = rota;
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
      await handler(request, response, url.searchParams);
    } catch (erro) {
      console.error('Erro inesperado:', erro);
      if (!response.headersSent) sendJson(response, 500, { error: 'erro_interno', recuperavel: true });
    }
  };
}
