// Resposta das consultas para quem chega sem sessão.
export const SEM_LOGIN = { error: 'nao_autenticado', mensagem: 'Entre na sua conta.' };

// Lê o token da sessão (Supabase Auth) enviado pelo frontend.
export function lerToken(request) {
  const autorizacao = request.headers.authorization ?? '';
  return autorizacao.startsWith('Bearer ') ? autorizacao.slice(7).trim() : '';
}
