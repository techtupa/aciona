import { sendJson } from './respostas.mjs';

// Status e corpo de cada falha que os serviços e repositórios devolvem pelo nome.
const FALHAS = {
  dados_invalidos: [400, { error: 'dados_invalidos' }],
  sessao_invalida: [401, { error: 'sessao_invalida', mensagem: 'Sua sessão expirou. Entre de novo.' }],
  nao_encontrada: [404, { error: 'nao_encontrada', mensagem: 'Ocorrência não encontrada.' }],
  sem_acesso: [403, { error: 'sem_acesso', mensagem: 'Sua conta não tem acesso a este condomínio.' }],
  conflito: [409, { error: 'conflito', mensagem: 'Gere um novo envio e tente de novo.' }],
  responsavel_alterado: [409, { error: 'responsavel_alterado' }],
  ocorrencia_concluida: [409, { error: 'ocorrencia_concluida' }],
  sugestao_alterada: [409, { error: 'sugestao_alterada' }],
  prioridade_alterada: [409, { error: 'prioridade_alterada' }],
  prioridade_nao_revisavel: [409, { error: 'prioridade_nao_revisavel' }],
  falha_consulta: [503, { error: 'falha_consulta', mensagem: 'Não foi possível carregar agora. Tente de novo.', recuperavel: true }],
  falha_gravacao: [503, { error: 'falha_gravacao', mensagem: 'Não foi possível salvar agora. Tente de novo.', recuperavel: true }],
};

// Os detalhes que vierem junto da falha (campos ou mensagem) entram no corpo da resposta.
export function responderFalha(response, { falha, ...detalhes }) {
  const [status, corpo] = FALHAS[falha];
  sendJson(response, status, { ...corpo, ...detalhes });
}
