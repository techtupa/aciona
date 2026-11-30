# API do Aciona: regras para mudanças

Valem para qualquer alteração em `api/`. Detalhes e exemplos no [README.md](README.md).

## Camadas

- `server.mjs`: só cria o servidor, registra as rotas e escuta a porta.
- `src/<dominio>/rotas.mjs`: recebe o pedido e devolve a resposta.
- `src/<dominio>/servico.mjs`: validação e regras, sem saber de HTTP. Recebe o repositório por parâmetro ou fábrica; não importa o repositório.
- `src/<dominio>/repositorio.mjs`: consultas e RPCs, por `src/supabase.mjs`.
- `src/http/`: o que é comum às rotas. `src/config.mjs`: único lugar que lê variável de ambiente.
- Domínio sem regra própria não tem serviço. Não crie arquivo ou pasta vazia.

## Rota nova

Declare `{ caminho, metodos }` no `rotas.mjs` do domínio e registre no `server.mjs`. CORS, pré-voo, 404, 405 e 500 vêm do roteador; não os repita no handler.

## Testes

- TDD: escreva o teste antes, veja-o falhar e só então escreva o código.
- `npm test` em `api/`, com Node.js 24.
- Serviço se testa com repositório falso; o contrato HTTP, com o Supabase falso de `test/apoio`.
- Testes nunca chamam serviço externo real.

## Limites

- Sem `service_role`: quem decide o acesso é a RLS, com o token da própria pessoa.
- Sem dependência nova: só o Node.js 24 e o que vem com ele.
- Contrato HTTP (status, corpos, cabeçalhos e mensagens) não muda sem card.
- Sem código morto e sem TODO.
- A publicação leva só `server.mjs` e `src/`.

## Integrações externas

- Arquivo em `src/integracoes/<provedor>.mjs`, injetado no serviço como o repositório.
- Chave só em variável de ambiente do servidor.
- Testes sempre com integração falsa.

### IA

- `/chat/completions` compatível com a OpenAI, com `fetch`, em `src/integracoes/ia.mjs`. `OPENAI` nas variáveis indica o formato da API: qualquer provedor compatível funciona trocando só as variáveis.
- Variáveis: `OPENAI_API_KEY`, `OPENAI_BASE_URL` (endereço base, sem `/chat/completions`; ex.: `https://api.openai.com/v1`), `OPENAI_MODEL` e `OPENAI_REASONING_EFFORT` (opcional).
- Sem `OPENAI_API_KEY` ou sem `OPENAI_MODEL`, a integração fica desligada: segue sem sugestão e registra um aviso no log, sem expor valores.
- Pedido só com `model` e `messages`. Única exceção: com valor em `OPENAI_REASONING_EFFORT`, vai também `reasoning_effort`; vazia, não vai. Sem `response_format` nem outro parâmetro específico de provedor. O formato da resposta vai no prompt.
- Prazo curto e explícito.
- Resposta validada no servidor contra uma lista fechada. Erro, demora, resposta sem sucesso ou valor fora da lista = sem sugestão. Nunca bloqueia o fluxo principal.
