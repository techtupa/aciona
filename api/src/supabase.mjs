import { supabaseKey, supabaseUrl } from './config.mjs';

// O total vem no cabeçalho Content-Range: "0-19/359" quer dizer itens 0 a 19 de 359.
function lerTotal(resposta) {
  const total = Number(resposta.headers.get('content-range')?.split('/')[1]);
  return Number.isInteger(total) ? total : null;
}

// Consulta a API REST do Supabase NO NOME da pessoa (a RLS filtra o que ela pode ver).
// Devolve { dados, total } ou { erro: [status, corpo] } pronto para responder. O total só vem quando contar é true.
export async function consultarSupabase(caminho, token, { contar = false } = {}) {
  if (!supabaseUrl || !supabaseKey) {
    console.error('SUPABASE_URL ou SUPABASE_PUBLISHABLE_KEY não configurados');
    return { erro: [503, { error: 'falha_consulta', mensagem: 'Não foi possível carregar agora. Tente de novo.', recuperavel: true }] };
  }
  let resposta;
  try {
    resposta = await fetch(`${supabaseUrl}/rest/v1/${caminho}`, {
      headers: {
        apikey: supabaseKey,
        Authorization: `Bearer ${token}`,
        ...(contar ? { Prefer: 'count=exact' } : {}),
      },
      signal: AbortSignal.timeout(8000),
    });
  } catch (erro) {
    console.error('Falha ao falar com o Supabase:', erro.message);
    return { erro: [503, { error: 'falha_consulta', mensagem: 'Não foi possível carregar agora. Tente de novo.', recuperavel: true }] };
  }
  const corpo = await resposta.json().catch(() => null);
  if (resposta.status === 401 || corpo?.code === 'PGRST301' || corpo?.code === 'PGRST303') {
    return { erro: [401, { error: 'sessao_invalida', mensagem: 'Sua sessão expirou. Entre de novo.' }] };
  }
  // Página depois da última: o Supabase responde 416 (PGRST103). Para quem chama, é só uma página vazia.
  if (contar && corpo?.code === 'PGRST103') {
    return { dados: [], total: lerTotal(resposta) };
  }
  if (!resposta.ok || !Array.isArray(corpo)) {
    console.error('Erro do banco ao consultar:', resposta.status, corpo);
    return { erro: [503, { error: 'falha_consulta', mensagem: 'Não foi possível carregar agora. Tente de novo.', recuperavel: true }] };
  }
  return { dados: corpo, total: lerTotal(resposta) };
}
