// ORB-87: integração com o provedor de IA no formato /chat/completions da OpenAI, com fetch.
// Não lê variável de ambiente: a configuração vem de src/config.mjs (ou do script de avaliação).
// Nunca lança. status: ok | timeout | erro_http | resposta_invalida | desligada.

// Tira a chave de qualquer texto que vá para log. O provedor costuma repetir parte da chave
// na mensagem de erro ("sk-proj-****abcd"), então o padrão sk- também sai.
function semChave(texto, chave) {
  let limpo = String(texto ?? '');
  if (chave) limpo = limpo.split(chave).join('[chave]');
  return limpo.replace(/sk-[A-Za-z0-9_*\-]+/g, '[chave]').slice(0, 300);
}

export function criarIntegracaoIa({ baseUrl, chave, modelo, reasoningEffort, timeoutMs, maxTokens, fetch: fetchFn = globalThis.fetch }) {
  // Sem endereço, chave ou modelo, a integração fica desligada e ninguém fica esperando por ela.
  const ativa = Boolean(baseUrl && chave && modelo);
  const url = ativa ? `${String(baseUrl).replace(/\/+$/, '')}/chat/completions` : null;

  async function completar({ mensagens, formato, timeoutMs: prazoMs = timeoutMs }) {
    if (!ativa) return { status: 'desligada', conteudo: null, usage: null, duracaoMs: 0 };

    // temperature não vai: nem todo modelo aceita outro valor além do padrão (gpt-5-nano recusa 0).
    const corpo = { model: modelo, messages: mensagens, response_format: formato };
    if (maxTokens) corpo.max_completion_tokens = maxTokens;
    if (reasoningEffort) corpo.reasoning_effort = reasoningEffort;

    const inicio = performance.now();
    const duracao = () => Math.round(performance.now() - inicio);

    let resposta;
    let bruto;
    try {
      resposta = await fetchFn(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${chave}` },
        body: JSON.stringify(corpo),
        signal: AbortSignal.timeout(prazoMs),
      });
      bruto = await resposta.text();
    } catch (erro) {
      if (erro?.name === 'TimeoutError' || erro?.name === 'AbortError') {
        return { status: 'timeout', conteudo: null, usage: null, duracaoMs: duracao() };
      }
      return {
        status: 'erro_http', conteudo: null, usage: null, duracaoMs: duracao(),
        erro: { http: null, mensagem: semChave(`falha de rede: ${erro?.message}`, chave), param: null, codigo: null },
      };
    }

    let json = null;
    try { json = JSON.parse(bruto); } catch { /* corpo que não é JSON: tratado abaixo */ }

    if (!resposta.ok) {
      const e = json?.error ?? {};
      return {
        status: 'erro_http', conteudo: null, usage: null, duracaoMs: duracao(),
        erro: {
          http: resposta.status,
          mensagem: semChave(e.message ?? `HTTP ${resposta.status}`, chave),
          param: e.param ?? null,
          codigo: e.code ?? null,
        },
      };
    }

    const conteudo = json?.choices?.[0]?.message?.content;
    const usage = json?.usage ?? null;
    if (typeof conteudo !== 'string' || conteudo === '') {
      return {
        status: 'resposta_invalida', conteudo: null, usage, duracaoMs: duracao(),
        erro: { http: resposta.status, mensagem: json ? 'resposta sem conteúdo' : 'corpo não é JSON', param: null, codigo: null },
      };
    }
    return { status: 'ok', conteudo, usage, duracaoMs: duracao() };
  }

  return { ativa, modelo: ativa ? modelo : null, completar };
}
