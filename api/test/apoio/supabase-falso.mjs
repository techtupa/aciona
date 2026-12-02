import { once } from 'node:events';
import { createServer } from 'node:http';

// Supabase de mentira: anota o que a API pediu e devolve, na ordem, as respostas definidas pelo teste.
// Cada resposta aceita { status, corpo, texto, cabecalhos, atraso (ms) }, { derrubar: true } ou { silencio: true }.
export async function iniciarSupabaseFalso() {
  const pedidos = [];
  const respostas = [];

  const servidor = createServer(async (request, response) => {
    const partes = [];
    for await (const parte of request) partes.push(parte);
    pedidos.push({
      metodo: request.method,
      caminho: request.url,
      cabecalhos: request.headers,
      corpo: Buffer.concat(partes).toString('utf8'),
    });

    const resposta = respostas.shift() ?? { status: 599, corpo: { code: 'sem_resposta_definida' } };
    if (resposta.silencio) return;
    if (resposta.derrubar) {
      request.socket.destroy();
      return;
    }
    if (resposta.atraso) await new Promise((resolve) => setTimeout(resolve, resposta.atraso));
    response.writeHead(resposta.status ?? 200, { 'Content-Type': 'application/json', ...resposta.cabecalhos });
    response.end(resposta.texto ?? JSON.stringify(resposta.corpo));
  });

  servidor.listen(0, '127.0.0.1');
  await once(servidor, 'listening');

  return {
    url: `http://127.0.0.1:${servidor.address().port}`,
    pedidos,
    responder(...novas) {
      respostas.push(...novas);
    },
    limpar() {
      pedidos.length = 0;
      respostas.length = 0;
    },
    async encerrar() {
      servidor.closeAllConnections();
      servidor.close();
      await once(servidor, 'close');
    },
  };
}
