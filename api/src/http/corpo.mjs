const LIMITE_CORPO = 16 * 1024; // 16 KB é bem mais do que um relato precisa

// Lê o corpo do pedido como JSON, com limite de tamanho.
export async function lerJson(request) {
  const tipo = request.headers['content-type'] ?? '';
  if (!tipo.startsWith('application/json')) {
    return { erro: 415, corpo: { error: 'tipo_nao_suportado', mensagem: 'Envie os dados em JSON.' } };
  }
  let tamanho = 0;
  const partes = [];
  for await (const parte of request) {
    tamanho += parte.length;
    if (tamanho > LIMITE_CORPO) {
      return { erro: 413, corpo: { error: 'corpo_grande_demais' } };
    }
    partes.push(parte);
  }
  try {
    return { dados: JSON.parse(Buffer.concat(partes).toString('utf8')) };
  } catch {
    return { erro: 400, corpo: { error: 'json_invalido', mensagem: 'O corpo do pedido não é um JSON válido.' } };
  }
}
