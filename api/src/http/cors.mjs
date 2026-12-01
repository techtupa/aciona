import { origemPermitida } from '../config.mjs';

// Libera o frontend para ler a resposta no navegador. Vale para tudo o que for respondido depois.
export function liberarOrigem(request, response) {
  const origin = request.headers.origin;
  if (!origin || origin !== origemPermitida) return;
  response.setHeader('Access-Control-Allow-Origin', origin);
  response.setHeader('Vary', 'Origin');
}

// "pré-voo" do navegador antes de um pedido vindo de outro endereço
export function responderPreVoo(response, metodos) {
  response.writeHead(204, {
    'Access-Control-Allow-Methods': metodos,
    'Access-Control-Allow-Headers': 'Authorization, Content-Type',
    'Access-Control-Max-Age': '600',
  });
  response.end();
}
