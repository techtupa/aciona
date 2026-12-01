// Variáveis de ambiente da API, lidas num lugar só.
export const port = Number(process.env.PORT ?? 3000);
export const revision = process.env.ACIONA_REVISION ?? 'local';

// Supabase: endereço do projeto e chave PÚBLICA (sb_publishable_...).
// A chave secreta / service_role nunca entra aqui: quem decide o acesso é a RLS,
// com a sessão da própria pessoa.
export const supabaseUrl = process.env.SUPABASE_URL;
export const supabaseKey = process.env.SUPABASE_PUBLISHABLE_KEY;

// Endereço do frontend que pode chamar a API pelo navegador (CORS).
export const origemPermitida = process.env.ALLOWED_ORIGIN ?? 'http://localhost:5173';

// IA (ORB-87): formato /chat/completions da OpenAI. Sem endereço, chave ou modelo, a integração fica desligada.
// Prazo de 10 s: na avaliação (docs/ia/resultados) a latência do gpt-6-luna variou de 2,2 s a quase 5 s
// no pior caso, e 5 s deu timeout em 3 de 65 chamadas. O front não espera esta resposta, então a folga
// não pesa para o morador; já um timeout deixa a ocorrência sem sugestão.
export const ia = {
  baseUrl: process.env.OPENAI_BASE_URL,
  chave: process.env.OPENAI_API_KEY,
  modelo: process.env.OPENAI_MODEL,
  reasoningEffort: process.env.OPENAI_REASONING_EFFORT || null,
  timeoutMs: 10000,
};
