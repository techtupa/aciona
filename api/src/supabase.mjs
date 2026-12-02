import { supabaseKey, supabaseUrl } from './config.mjs';

// Pedido à API REST do Supabase NO NOME da pessoa, com a chave pública: a RLS decide o que ela vê e grava.
// Devolve null quando não dá para falar com o Supabase.
async function pedir(caminho, token, { headers, ...opcoes } = {}) {
  if (!supabaseUrl || !supabaseKey) {
    console.error('SUPABASE_URL ou SUPABASE_PUBLISHABLE_KEY não configurados');
    return null;
  }
  let resposta;
  try {
    resposta = await fetch(`${supabaseUrl}/rest/v1/${caminho}`, {
      ...opcoes,
      headers: { apikey: supabaseKey, Authorization: `Bearer ${token}`, ...headers },
      signal: AbortSignal.timeout(8000),
    });
  } catch (erro) {
    console.error('Falha ao falar com o Supabase:', erro.message);
    return null;
  }
  const corpo = await resposta.json().catch(() => null);
  return { resposta, corpo };
}

function sessaoRecusada(resposta, corpo) {
  return resposta.status === 401 || corpo?.code === 'PGRST301' || corpo?.code === 'PGRST303';
}

// O total vem no cabeçalho Content-Range: "0-19/359" quer dizer itens 0 a 19 de 359.
function lerTotal(resposta) {
  const total = Number(resposta.headers.get('content-range')?.split('/')[1]);
  return Number.isInteger(total) ? total : null;
}

// Consulta uma tabela, view ou função (GET). Devolve { dados, total } ou { falha }.
// Com paginacao ({ pagina, porPagina }), pede só aquela página e a contagem total.
// Com devolverRecusa, a recusa do banco (resposta de erro) volta como { erro: { status, corpo } },
// como em gravarPorRpc, para o serviço interpretar; sem ela, vira { falha: 'falha_consulta' }.
export async function consultar(caminho, token, { paginacao, devolverRecusa = false } = {}) {
  const intervalo = paginacao
    ? `&limit=${paginacao.porPagina}&offset=${(paginacao.pagina - 1) * paginacao.porPagina}`
    : '';
  const retorno = await pedir(caminho + intervalo, token, {
    headers: paginacao ? { Prefer: 'count=exact' } : {},
  });
  if (!retorno) return { falha: 'falha_consulta' };

  const { resposta, corpo } = retorno;
  if (sessaoRecusada(resposta, corpo)) return { falha: 'sessao_invalida' };
  // Página depois da última: o Supabase responde 416 (PGRST103). Para quem chama, é só uma página vazia.
  if (paginacao && corpo?.code === 'PGRST103') return { dados: [], total: lerTotal(resposta) };
  if (devolverRecusa && !resposta.ok) return { erro: { status: resposta.status, corpo } };
  if (!resposta.ok || !Array.isArray(corpo)) {
    console.error('Erro do banco ao consultar:', resposta.status, corpo);
    return { falha: 'falha_consulta' };
  }
  return { dados: corpo, total: lerTotal(resposta) };
}

// Grava por uma função do banco (RPC). Devolve { dados }, { falha } ou,
// quando o banco recusa a gravação, { erro: { status, corpo } } para o serviço interpretar.
export async function gravarPorRpc(funcao, parametros, token) {
  const retorno = await pedir(`rpc/${funcao}`, token, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(parametros),
  });
  if (!retorno) return { falha: 'falha_gravacao' };

  const { resposta, corpo } = retorno;
  if (resposta.ok) return { dados: corpo };
  if (sessaoRecusada(resposta, corpo)) return { falha: 'sessao_invalida' };
  return { erro: { status: resposta.status, corpo } };
}
