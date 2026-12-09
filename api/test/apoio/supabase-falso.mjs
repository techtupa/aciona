import { once } from 'node:events';
import { createServer } from 'node:http';

// Supabase de mentira: anota o que a API pediu e devolve, na ordem, as respostas definidas pelo teste.
// Cada resposta aceita { status, corpo, texto, cabecalhos, atraso (ms) }, { derrubar: true } ou { silencio: true }.
// Com para (trecho do caminho), a resposta só serve a esse pedido: é o que as leituras em paralelo usam.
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

    const vez = respostas.findIndex(({ para }) => !para || request.url.includes(para));
    const [resposta = { status: 599, corpo: { code: 'sem_resposta_definida' } }] = vez < 0 ? [] : respostas.splice(vez, 1);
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
