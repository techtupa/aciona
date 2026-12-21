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
// Prazo de 10 s. Com 5 s, o gpt-6-luna teve 3 timeouts em 01/12: 2 em 63 chamadas na avaliação
// (docs/ia/resultados/2026-12-01-categoria-2.md: mediana 2,2 s, p95 3,8 s, máximo 4,9 s) e 1 em 2 no
// teste ponta a ponta. O front não espera esta resposta, então a folga não pesa para o morador;
// já um timeout deixa a ocorrência sem sugestão.
export const ia = {
  baseUrl: process.env.OPENAI_BASE_URL,
  chave: process.env.OPENAI_API_KEY,
  modelo: process.env.OPENAI_MODEL,
  reasoningEffort: process.env.OPENAI_REASONING_EFFORT || null,
  timeoutMs: 10000,
  // Prazo fixo da avaliação síncrona de perguntas complementares (o morador espera na tela).
  timeoutPerguntasMs: 5000,
};

// A demo só liga com volume persistente configurado no servidor.
export const arquivoCotaDemo = process.env.ACIONA_DEMO_DB;
