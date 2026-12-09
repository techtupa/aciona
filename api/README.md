# Aciona · Base da API

A API usa o servidor HTTP do Node.js 24, sem dependências de aplicação. Sem Supabase configurado ela sobe e responde `/health`; as consultas e gravações precisam dele.

## Arquitetura do MVP

```mermaid
flowchart LR
    Browser["Navegador"] --> Web["Frontend React / Vite na Hostinger"]
    Browser --> Auth["Supabase Auth"]
    Browser -->|"HTTPS com sessão do usuário"| API["API do Aciona na VPS"]
    API --> DB["PostgreSQL no Supabase"]
```

Na aplicação, a API deverá validar a identidade e o vínculo com o condomínio em cada operação. O Supabase segue como provedor de autenticação e dados. A rota de saúde usa apenas uma resposta fixa e o SHA da revisão em execução.

## Estrutura

```
api/
  server.mjs            cria o servidor, registra as rotas e escuta a porta
  src/
    config.mjs          variáveis de ambiente, lidas só aqui
    supabase.mjs        consultas e RPCs com a chave pública e o token da pessoa
    http/               roteador, CORS, respostas, falhas, corpo JSON, paginação e token
    saude/              GET /health
    ocorrencias/        rotas.mjs, servico.mjs, repositorio.mjs, sugestao-categoria.mjs e sugestao-perguntas.mjs (prompts da IA)
    integracoes/        ia.mjs: chamada ao provedor de IA
    agrupamento/        rotas.mjs, servico.mjs, repositorio.mjs e sugestao-agrupamento.mjs (prompt da IA)
    condominios/        rotas.mjs, servico.mjs, repositorio.mjs
    areas/              rotas.mjs, repositorio.mjs
  test/                 testes com node --test
```

| Arquivo do domínio | Responsabilidade |
| --- | --- |
| `rotas.mjs` | Recebe o pedido, chama o serviço e devolve a resposta. Liga o serviço ao repositório. |
| `servico.mjs` | Validação e regras, sem saber de HTTP. Recebe o repositório por parâmetro e devolve o resultado ou o nome da falha. |
| `repositorio.mjs` | Consultas e RPCs. |

Um domínio sem regra própria não tem `servico.mjs`: a rota chama o repositório direto, como em `areas/`. O status e o corpo de cada falha ficam em [src/http/falhas.mjs](src/http/falhas.mjs). A regra de acesso fica no banco (RLS), e a chave `service_role` não é usada.

## Como rodar e testar

```sh
node api/server.mjs
```

Em outro terminal, execute `node api/smoke.mjs`. A rota `GET /health` responde HTTP 200 com `status`, `service` e `revision`. Um método diferente recebe HTTP 405, e uma rota desconhecida recebe HTTP 404.

Os testes automatizados rodam com o Node.js 24, sem instalar nada, na pasta `api/`:

```sh
npm test
```

Eles sobem a API como processo filho e usam um Supabase falso local ([test/apoio](test/apoio)). Os testes de serviço trocam o repositório por um falso. Nenhum teste chama serviço externo, e no CI eles rodam sem rede.

### Onde escrever um teste novo

- **Função simples**, sem servidor nem repositório: `test/<assunto>.test.mjs`. O exemplo mais curto é [token.test.mjs](test/token.test.mjs).
- **Regra de um serviço**: `test/<dominio>-servico.test.mjs`, com o repositório falso. Exemplo: [ocorrencias-servico.test.mjs](test/ocorrencias-servico.test.mjs).
- **Contrato HTTP** (status, corpo e cabeçalhos): `test/<dominio>.test.mjs`, ou `test/<dominio>-<assunto>.test.mjs` quando há mais de um, com o Supabase falso de [test/apoio](test/apoio). Exemplo: [ocorrencias-gravacao.test.mjs](test/ocorrencias-gravacao.test.mjs).
- O nome do arquivo termina em `.test.mjs`; sem isso o `npm test` não o encontra.
- Regra com vários limites: um caso por linha de uma tabela, lida por um `for`, como nos testes do registro em [ocorrencias-servico.test.mjs](test/ocorrencias-servico.test.mjs).
- O teste vem antes do código: veja [AGENTS.md](AGENTS.md#testes).

## Como criar uma rota

Escreva o teste antes e veja-o falhar. O exemplo abaixo é hipotético (não existe tabela `avisos`) e mostra uma consulta sem regra própria.

`src/avisos/repositorio.mjs`:

```js
import { consultar } from '../supabase.mjs';

export const repositorioAvisos = {
  listarAvisos: (token) => consultar('avisos?select=id,titulo&order=id', token),
};
```

`src/avisos/rotas.mjs`:

```js
import { responderFalha } from '../http/falhas.mjs';
import { sendJson } from '../http/respostas.mjs';
import { SEM_LOGIN, lerToken } from '../http/token.mjs';
import { repositorioAvisos } from './repositorio.mjs';

async function listarAvisos(request, response) {
  const token = lerToken(request);
  if (!token) {
    sendJson(response, 401, SEM_LOGIN);
    return;
  }
  const { dados, falha } = await repositorioAvisos.listarAvisos(token);
  if (falha) {
    responderFalha(response, { falha });
    return;
  }
  sendJson(response, 200, { avisos: dados });
}

export const rotaAvisos = { caminho: '/avisos', metodos: { GET: listarAvisos } };
```

Por fim, importe `rotaAvisos` no `server.mjs` e inclua na lista do `criarRoteador`. O roteador cuida do CORS, do pré-voo (`OPTIONS`), do 405 com `Allow`, do 404 e do 500. O terceiro argumento do handler traz os parâmetros da URL. Um trecho do caminho com `:nome` aceita qualquer valor não vazio (ex.: `/ocorrencias/:numero/categoria`), e o quarto argumento traz esses valores (`{ numero }`). O caminho sem `:` é comparado por inteiro.

Quando houver validação ou regra, crie o `servico.mjs` com uma fábrica que recebe o repositório (`criarServicoAvisos(repositorio)`), como em [src/condominios](src/condominios).

## Integrações externas

A primeira é a de IA (`src/integracoes/ia.mjs`, ORB-87). A convenção é:

- um arquivo por integração em `src/integracoes/<provedor>.mjs`;
- o serviço recebe a integração por parâmetro, como recebe o repositório;
- a chave vem só de variável de ambiente do servidor, lida em `src/config.mjs`;
- os testes usam sempre uma integração falsa e nunca chamam o serviço real.

### Integração de IA

- Chamada no formato `/chat/completions` compatível com a OpenAI, feita com `fetch`, sem biblioteca nova. O arquivo é `src/integracoes/ia.mjs`. `OPENAI` no nome das variáveis indica o formato da API: trocar de provedor compatível é trocar as variáveis de ambiente.
- As variáveis ficam só no ambiente do servidor. O [.env.example](.env.example) lista as quatro sem valor. Na VPS, entram no `/etc/aciona-api/runtime.env`.

| Variável | Conteúdo |
| --- | --- |
| `OPENAI_API_KEY` | Chave do provedor. |
| `OPENAI_BASE_URL` | Endereço base, sem `/chat/completions`, que o código acrescenta. Exemplo: `https://api.openai.com/v1`. |
| `OPENAI_MODEL` | Modelo. |
| `OPENAI_REASONING_EFFORT` | Opcional. Com valor, entra no pedido como `reasoning_effort`. Vazia, o parâmetro não é enviado. |

- Sem `OPENAI_BASE_URL`, `OPENAI_API_KEY` ou `OPENAI_MODEL`, a integração fica desligada: o serviço segue sem sugestão e registra um aviso no log, sem expor valores.
- O pedido leva `model`, `messages` e `response_format` do tipo `json_schema`, com a lista fechada de valores aceitos (por exemplo, as categorias do catálogo). O `reasoning_effort` vai só quando `OPENAI_REASONING_EFFORT` tiver valor. `temperature` não é enviado.
- Nem todo provedor compatível aceita `json_schema`: ao trocar de provedor, confirme o suporte.
- A chamada tem prazo curto e explícito.
- O servidor valida a resposta contra a lista fechada. Essa validação é obrigatória em qualquer caso.
- Erro, demora, resposta que não seja de sucesso ou valor fora da lista significam "sem sugestão". A integração nunca bloqueia o fluxo principal.
- Os testes injetam uma integração falsa no serviço e nunca chamam o provedor real.

## Classificação de categoria (ORB-87)

O contrato completo está no ORB-87 ("Contrato — sugestão de categoria"), e as regras do banco no [README do banco](../supabase/README.md). Toda ocorrência nasce em `a_classificar`. A IA sugere, e o síndico confirma ou corrige.

O contrato (as rotas, a resposta, as regras e os erros) está em [CONTRATOS.md](CONTRATOS.md#classificação-de-categoria-orb-87).

### Telemetria

Uma linha JSON no log por sugestão: `evento`, `numero`, `modelo`, `status` (`ok`, `timeout`, `erro_http`, `resposta_invalida`), `motivo_invalido`, tokens de entrada e saída, `duracao_ms` e o `resultado`. O texto do relato e a chave nunca vão para o log. O `numero` permite cruzar com a sugestão gravada no banco. As chamadas do lote da fila (ORB-98) trazem também `"origem": "lote_fila"`.

### Roteiro ponta a ponta (ORB-89)

O `api/teste-classificacao.mjs` demonstra os critérios do ORB-86 no Supabase local, com as contas do seed. Ele não roda no CI.

- **Casos cobertos:**
  - o ralo recebe sugestão;
  - o relato ambíguo fica `a_classificar`;
  - a sugestão repetida não chama a IA;
  - o síndico corrige e confirma, e a decisão continua na fila;
  - o morador recebe 403 e quem é só do Aurora recebe 404;
  - com a IA desligada, a sugestão responde 200 `a_classificar`.
- **API própria:** o script sobe a API duas vezes, uma com a IA do `api/.env` e outra sem ela. A API não precisa estar rodando. Ele conta as linhas de telemetria para mostrar quando a IA foi chamada.
- **Custo:** 3 chamadas à IA por execução pela rota da sugestão. Com o ORB-98, cada abertura da fila pelo síndico também pode recuperar até 5 ocorrências antigas do Vista sem tentativa. Essas chamadas aparecem à parte, e o script espera o lote terminar antes de encerrar.
- **Variáveis:** além das contas de `TESTE_EMAIL` e `TESTE_EMAIL_SINDICO`, preencha `TESTE_EMAIL_AURORA` e `TESTE_SENHA_AURORA`. Use o `sindico.aurora@teste.local`, porque o síndico do Vista também administra o Aurora no seed.
- **Saída:** se algum caso falhar, o script termina com código 1. A saída de uma execução fica em `docs/ia/evidencias/`.

```sh
node --env-file=api/.env api/teste-classificacao.mjs
```

### Avaliação dos modelos

O prompt, o schema e a validação ficam em [src/ocorrencias/sugestao-categoria.mjs](src/ocorrencias/sugestao-categoria.mjs). O script `ia/avaliar-modelos.mjs`, na raiz, usa esse mesmo módulo e a mesma integração para comparar modelos com os relatos fictícios de `docs/ia/casos-categoria.json`. Os resultados ficam em `docs/ia/resultados/`. Modelo recomendado: `gpt-6-luna`, com `OPENAI_REASONING_EFFORT=none`.

## Recuperação das sugestões pendentes (ORB-98)

Quando o morador sai da página antes de o front pedir a sugestão, a ocorrência fica em `a_classificar` sem nenhuma tentativa. Ao abrir a fila, a API recupera essas ocorrências com o mesmo fluxo da sugestão. Desde o ORB-102, o lote também faz a primeira análise de prioridade e uma nova tentativa depois de falha temporária, nos dois tipos. É o primeiro processamento em segundo plano do Aciona, sem fila de trabalho, worker nem cron. A reserva no banco está no [README do banco](../supabase/README.md#recuperação-das-sugestões-pendentes-ao-abrir-a-fila-orb-98).

- **Disparo:** só quando um **síndico** abre a **primeira página** da fila (`GET /ocorrencias`). A rota responde primeiro e chama `servico.recuperarSugestoes` sem esperar. **A resposta da fila nunca espera a IA nem muda por causa dela.**
- **IA desligada:** não reserva nada e não registra tentativa.
- **Um lote por condomínio por vez**, controlado em memória no processo. A reserva no banco é o que impede chamada duplicada; este controle só evita trabalho repetido.
- **Lote:** o banco reserva até **5** tarefas (`numero`, `tipo`, `tentativa`), somando categoria e prioridade, numa operação só e antes de chamar a IA. A ordem e quem entra estão no [README do banco](../supabase/README.md#nova-tentativa-e-prioridade-no-lote-orb-102): categoria nunca tentada, categoria com falha temporária, prioridade nunca tentada (depois da categoria) e prioridade com falha temporária. Ocorrência resolvida não entra.
- **Uma de cada vez, na ordem da reserva.** A categoria passa pelo mesmo `sugerirCategoria` da rota do ORB-87, e a prioridade pelo `sugerirPrioridade` do ORB-95, sem encadear uma na outra. Uma decisão do síndico tomada depois da reserva é preservada: a ocorrência é pulada sem chamar a IA, ou a gravação não muda nada. Tarefa de tipo desconhecido vai para o log e é pulada.
- **Falha (ORB-102):** toda tentativa sem sugestão grava se a falha foi `temporaria` (prazo, rede, HTTP 429 ou 5xx) ou `permanente` (outro 4xx, resposta sem conteúdo ou fora do schema), por `tipoDeFalha` (`src/ocorrencias/falha-ia.mjs`). Vale para as rotas e para o lote.
- **Erros só vão para o log.** O método nunca rejeita.
  - Se a sessão do síndico expirar no meio, o lote para. As reservadas que faltam voltam ao lote depois de 30 minutos, sem contar como tentativa (ORB-102); até lá, o síndico pode classificar à mão.
  - A falha de uma ocorrência não impede as outras.
- **Telemetria:** a mesma linha da sugestão, com `"origem": "lote_fila"` e o número da `tentativa`. Toda linha de categoria e de prioridade leva também a `falha`.
- **Fica de fora:** recalcular a prioridade `desatualizada`, configuração de IA por condomínio (ORB-63) e reserva nas rotas do ORB-87 e do ORB-95.

**Como foi testado:**

- `test/ocorrencias-lote-servico.test.mjs`, com repositório e IA falsos:
  - limite de 5 enviado ao banco;
  - uma chamada à IA por vez, na ordem da reserva;
  - IA desligada sem reserva;
  - um lote por condomínio, com outro condomínio em paralelo;
  - sessão expirada no meio;
  - decisão do síndico no meio;
  - falhas da reserva e de uma ocorrência;
  - tarefas de categoria e de prioridade na ordem da reserva, com a tentativa e a falha (ORB-102).
- `test/falha-ia.test.mjs`: cada status da integração como falha temporária, permanente ou nenhuma.
- `test/ocorrencias-lote.test.mjs`, pelo HTTP, com Supabase e IA falsos:
  - a fila responde igual com a IA lenta, com erro e desligada, antes da IA;
  - morador e página 2 não abrem lote;
  - duas aberturas seguidas abrem um lote só;
  - sessão recusada no meio não derruba a API.
- pgTAP `15_reserva_sugestoes` e `40_nova_tentativa_ia`, mais duas sessões `psql` ao mesmo tempo (detalhes no README do banco).

## Sugestão de perguntas complementares (ORB-83)

Avalia local e descrição antes do registro (`POST /ocorrencias`) para devolver até 2 perguntas curtas opcionais sobre fatos faltantes, com prazo fixo de `5000 ms`, sem gravar nada no banco. As respostas confirmadas pelo morador seguem no campo opcional `complementos` de `POST /ocorrencias` e são gravadas à parte em `complementos_ocorrencia`, preservando a `descricao` original intacta (até 2000 caracteres). O contrato completo das rotas está em [CONTRATOS.md](CONTRATOS.md#post-ocorrenciassugestao-perguntas).

### Telemetria

Uma linha JSON no log por chamada à IA: `evento` (`"sugestao_perguntas"`), `qtd_perguntas`, `truncada`, `modelo`, `status` (`ok`, `timeout`, `erro_http`, `resposta_invalida`), `motivo_invalido`, `tokens_entrada`, `tokens_saida`, `duracao_ms` e `resultado` (`com_perguntas`, `sem_perguntas` ou `indisponivel`). O texto do relato, as perguntas e a chave nunca vão para o log.

### Roteiro ponta a ponta com IA real

O `api/teste-perguntas.mjs` valida o fluxo completo contra o Supabase local e a IA configurada no `api/.env` (descrição vaga, relato completo, prompt injection, gravação com complementos separados preservando a descrição intacta e reenvio idempotente, isolamento Vista × Aurora, resposta inválida/timeout de 5 s e IA desligada). Não roda no CI.

```sh
node --env-file=api/.env api/teste-perguntas.mjs
```

### Avaliação dos modelos

O prompt, o schema e a validação ficam em [src/ocorrencias/sugestao-perguntas.mjs](src/ocorrencias/sugestao-perguntas.mjs). O script `ia/avaliar-perguntas.mjs`, na raiz, usa esse mesmo módulo e a mesma integração para avaliar os relatos fictícios de `docs/ia/casos-perguntas.json`. Os resultados ficam em `docs/ia/resultados/`.

## Sugestão de agrupamento (ORB-91)

O `POST /condominios/{condominio_id}/sugestoes-agrupamento/analisar` compara os relatos abertos do condomínio e sugere juntar os que tratam do mesmo problema num incidente. O síndico confirma ou rejeita. O contrato está em [CONTRATOS.md](CONTRATOS.md#agrupamento-de-relatos-orb-91), e as regras do banco no [README do banco](../supabase/README.md#agrupamento-de-relatos-orb-91).

- **Onde roda:** com o token do síndico, quando o front abre a fila. O morador só lê os próprios relatos e nunca acharia candidatos.
- **Candidatos:** vêm da `candidatos_agrupamento`, antes da IA (48 h, abertos, fora de incidente, no máximo 10).
- **Última análise:** a API guarda, por condomínio, os protocolos candidatos da última análise que contou. Relato novo é um protocolo que não estava entre eles; um relato que sai da lista não chama a IA. O grupo só de pendentes e o grupo que o banco não grava (sugestão nula) não contam na primeira vez: com o mesmo conjunto, a IA tem 1 nova tentativa, e na segunda a análise conta. A confirmação (`alterado: true`) apaga a última análise e a nova tentativa do condomínio, para o próximo `analisar` olhar os candidatos que sobraram; a rejeição não apaga. Fica na memória do processo: reiniciar, ou ter mais de uma instância, custa no máximo duas chamadas a mais, porque o banco não grava de novo um grupo já rejeitado.
- **IA:** schema estrito com o `enum` dos protocolos candidatos, um título de até 80 caracteres e o motivo de até 500. Cada campo vai entre os delimitadores, com o `neutralizarDelimitadores`, e a descrição vai cortada em 400 caracteres. Cada relato diz se já está numa sugestão pendente, e o grupo precisa ter pelo menos 1 fora dela. O servidor confere contra a lista fechada, tira os repetidos, exige pelo menos 2 relatos e trata um grupo só de relatos pendentes como sem grupo.
- **Falhas:** timeout, 429, outro erro ou resposta fora do formato não gravam nada e não contam como análise. A rota responde 200 com `analisada: false`.

### Telemetria

Uma linha JSON no log por chamada à IA: `evento` (`"sugestao_agrupamento"`), `condominio_id`, `candidatos`, `relatos` (no grupo), `modelo`, `status`, `motivo_invalido`, `tokens_entrada`, `tokens_saida`, `duracao_ms` e `resultado` (`gravada`, `sem_mudanca`, `nao_gravou`, `sem_grupo` ou `indisponivel`). O texto dos relatos, os protocolos, o título e a chave nunca vão para o log.

### Testes

- `test/agrupamento-ia.test.mjs`: o prompt, o schema e a validação.
- `test/agrupamento-analise.test.mjs`, com repositório e IA falsos: quando a IA não é chamada, a última análise por condomínio, a nova tentativa do grupo só de pendentes ou rejeitado, o relato que sai da lista, a confirmação que libera os candidatos que sobraram, a análise simultânea, timeout, 429, 500 e resposta inválida, cada resultado da gravação e a telemetria.
- `test/agrupamento-analise-http.test.mjs`, pelo HTTP, com Supabase e IA falsos.

## Consulta de áreas (ORB-55)

`GET /areas` devolve as áreas de atendimento ativas, cada uma com as suas categorias. É a consulta prevista para os consumidores do ORB-19 e do ORB-57. As decisões de modelagem estão no [README do banco](../supabase/README.md#catálogo-de-áreas-de-atendimento-orb-55).

O contrato (autenticação, resposta, exemplo e erros) está em [CONTRATOS.md](CONTRATOS.md#get-areas).

### Testes

No CI, o workflow **Validar API** roda o `npm test`, depois sobe o contêiner sem Supabase e roda o `smoke.mjs` e o `verificar-cors.mjs`. Para `/areas`, o smoke confere o 401 `nao_autenticado` sem token e o 405 do `POST` com `Allow: GET, OPTIONS`. O `verificar-cors.mjs` confere o pré-voo do `GET` com a origem do frontend. Como os dois passam a conferir `/areas`, só valem contra uma API que já tenha essa rota. Para conferir uma revisão anterior, use os scripts do commit dela.

O conteúdo da resposta e o acesso com login são testados no Supabase local pelo `api/teste-areas.mjs`, que não roda no CI. Ele cobre o pedido sem token, o token inválido (mesma resposta de `/ocorrencias`), o `POST` logado, o pré-voo, as 11 áreas com as 13 categorias na relação do teste pgTAP 07 e a resposta igual para o síndico. Se algum caso falhar, termina com código 1.

No `api/.env` (modelo em [.env.example](.env.example)), preencha o endereço e a chave publicável do Supabase local e as contas do seed: `morador.vista@teste.local` em `TESTE_EMAIL` e `TESTE_SENHA`, e `sindico.vista@teste.local` em `TESTE_EMAIL_SINDICO` e `TESTE_SENHA_SINDICO`. A senha fictícia está indicada no `supabase/seed.sql`. Na raiz do projeto:

```sh
npx supabase start
npx supabase db reset    # apaga o banco local e recria as contas do seed
node --env-file=api/.env api/server.mjs
```

Em outro terminal:

```sh
node --env-file=api/.env api/teste-areas.mjs
```

## Entrega na VPS

O projeto Docker `aciona-api` usa o proxy HTTPS existente na VPS. O contêiner entra em uma rede dedicada, publica sem abrir uma porta no host e monta em `/app`, em modo somente leitura, a pasta da release, com o `server.mjs` e o `src/` da revisão. O modelo [compose.vps.yaml](compose.vps.yaml) e o script [ops/deploy](ops/deploy) são mantidos na VPS por um administrador: o merge sozinho não os atualiza. A imagem do Node.js fica fixada por digest.

A publicação sai da branch `stage`. Um PR da `develop` para a `stage` (só por *merge commit*) leva para lá o que vai para produção, e o merge dispara **Publicar a stage do Aciona**, com três jobs, cada um no seu ambiente do GitHub. Quem aprova escolhe o que vai: só a API, só o front ou os dois.

- **`api`** (ambiente `aciona-api`): espera a aprovação, aplica as migrações, publica pelo acesso restrito (`ops/ssh-deploy`) e confere o `/health` e o CORS. O script da VPS só aceita o SHA que for a ponta da `stage` no GitHub, conferida por ele mesmo com `git ls-remote`, e restaura a configuração anterior se a verificação falhar.
- **`front-previa`** (ambiente `aciona-front`, **primeira aprovação do front**): gera o build do commit (`npm ci`, lint, `npm test` e build, com os endereços de produção lidos do ambiente), guarda o `dist` como artifact (com o `.htaccess`) e roda `web/ops/publicar-front --previa`. O log mostra o que o espelho enviaria e o que apagaria, e nada é enviado nem apagado.
- **`front`** (ambiente `aciona-front`, **segunda aprovação do front**): só roda depois da prévia (`needs`). Baixa o mesmo artifact, sem gerar outro build, e envia por FTPS para a pasta do site na Hostinger (`web/ops/publicar-front`, com `lftp`); depois confere o `versao.json` no site. O envio é um espelho: o que não está no build é apagado, exceto o `.well-known`, e a pasta só é espelhada se o `.htaccess` dela for o do Aciona. O `versao.json` traz o SHA. O rastro de cada publicação é o histórico de deployments do ambiente `aciona-front` (**Code > Deployments** no GitHub), com o SHA e quem aprovou.

A aprovação do ambiente é a decisão humana, e a promoção tem um lugar só, a `stage`. O front não passa por branch de implantação: a `deploy/aciona` deixa de ser usada e é encerrada depois da primeira publicação por FTP (veja [Encerrar a deploy/aciona](#encerrar-a-deployaciona)). Só a ponta da `stage` é publicada: o workflow, o `publicar-front` e o script da VPS conferem isso, então uma execução antiga, depois de outro merge na `stage`, é recusada.

### Configuração do GitHub (administrador)

- Ambiente `aciona-api`: revisor obrigatório, com **Prevent self-review**, e branches do ambiente limitadas a `stage`. Os segredos `ACIONA_DEPLOY_KEY` e `ACIONASUPABASEDB_URL` e a variável `ACIONA_SSH_HOST_KEY` ficam nele.
- Ruleset da `stage`: só por PR, sem force-push, sem apagar e com *merge commit* como único método de merge permitido (sem squash nem rebase: com eles, a `stage` divergiria da `develop` e cada PR seguinte conflitaria). Crie a `stage` **antes** do ruleset, na ordem de [Primeira publicação pela stage](#primeira-publicação-pela-stage), porque o ruleset bloqueia o push direto.
- Ruleset `release/**` e a branch `release/2026-12-03`: a branch foi removida em 03/12; falta só remover o ruleset `release/**`, **depois da primeira publicação pela `stage`**.
- Ambiente `aciona-front`: revisores obrigatórios (os mesmos do `aciona-api`), com **Prevent self-review**, sem bypass de administrador e com as branches do ambiente limitadas a `stage`. Como a prévia e o envio rodam nele, o front pede **duas aprovações** por publicação: a da prévia (confira no log o que será enviado e apagado) e a do envio. Toda `VITE_*` vai para o navegador: só valor público.
  - **Variáveis:** `VITE_API_URL` (`https://api-aciona.techtupa.com.br`), `VITE_SUPABASE_URL`, `ACIONA_FTP_URL` (servidor, protocolo e porta: `ftp://ftp.aciona.techtupa.com.br` para FTPS explícito, `ftps://host` para o implícito ou, se a hospedagem só oferecer SFTP, `sftp://host:porta`) e `ACIONA_FTP_PASTA` (a pasta do site no servidor, por exemplo `/public_html`).
  - **Só para SFTP:** a variável `ACIONA_FTP_HOST_KEY`, a linha do `known_hosts` do servidor (`ssh-keyscan -p PORTA host`, com o fingerprint conferido no painel da hospedagem). Sem ela, o job falha: ele não confia na chave do servidor sem conferir.
  - **Certificado fixado (opcional):** a variável `ACIONA_FTP_CERTIFICADO`, a impressão SHA-1 do certificado do servidor FTP. Só é preciso quando nenhum nome do certificado aponta para o servidor, como na Hostinger (veja [Certificado do FTP](#certificado-do-ftp)).
  - **Segredos:** `VITE_SUPABASE_PUBLISHABLE_KEY`, `ACIONA_FTP_USUARIO` e `ACIONA_FTP_SENHA`.
- Usuário FTP só para o Aciona, restrito à pasta do site (não use a conta principal da hospedagem). O envio exige TLS: sem `ACIONA_FTP_CERTIFICADO`, o certificado precisa ser válido para o nome do servidor; com ela, só o certificado com aquela impressão é aceito. Em qualquer caso, o job falha em vez de enviar sem proteção.

#### Certificado do FTP

O servidor FTP da Hostinger apresenta o certificado `*.hstgr.io` (Let's Encrypt, válido até 10/01/2027), e nenhum nome desse domínio aponta para o servidor do Aciona. A verificação normal do lftp, que confere o nome, recusaria a conexão. Em vez de desligá-la, o `ACIONA_FTP_CERTIFICADO` faz o `publicar-front` aceitar só aquele certificado exato: qualquer outro, mesmo válido, é recusado.

Para obter a impressão (SHA-1, o formato que o lftp usa), de uma máquina que alcance o servidor:

```sh
HOST=ftp.aciona.techtupa.com.br   # o mesmo de ACIONA_FTP_URL
openssl s_client -starttls ftp -connect "$HOST:21" -servername "$HOST" </dev/null 2>/dev/null > /tmp/ftp-cert.txt
openssl x509 -in /tmp/ftp-cert.txt -noout -subject -enddate -fingerprint -sha1
openssl x509 -in /tmp/ftp-cert.txt -noout -fingerprint -sha256
```

A saída do SHA-1 vem como `sha1 Fingerprint=AB:CD:...`: o valor da variável é só o que vem depois do `=`, em maiúsculas, com 20 pares separados por `:`. Antes de gravar a variável, rode os comandos de **duas redes diferentes** (por exemplo, a de quem configura e a de outra pessoa do time) e confira se a SHA-256 é a mesma: certificado diferente entre redes indica que alguém está no meio do caminho, e a impressão não deve ser usada.

**Situação atual (03/12/2026).** A variável `ACIONA_FTP_CERTIFICADO` já está cadastrada no ambiente `aciona-front`. A SHA-1 foi conferida pela SHA-256, que era a mesma vista de duas redes. O certificado atual vence em 10/01/2027.

**Renovação.** O certificado é Let's Encrypt, e a Let's Encrypt costuma renovar antes do vencimento, então a impressão pode mudar antes de 10/01/2027. Quando mudar, a publicação falha com `Certificate verification` e a impressão nova aparece no log (`... (AB:CD:...)`). Antes de atualizar a variável, repita a conferência acima, de duas redes, e confirme a SHA-256; só então troque o valor de `ACIONA_FTP_CERTIFICADO` no ambiente `aciona-front` e rode a publicação de novo.

### Instalação na VPS (administrador)

O comando roda como root (`sudo -i`), sem publicação em andamento. Use o SHA completo do commit da `develop` com a mudança. Ele valida o script e o modelo, guarda os atuais em `/root`, instala os novos mantendo dono e permissões, e mostra as diferenças:

```sh
( set -euo pipefail
COMMIT=SHA_COMPLETO_DO_COMMIT
DIR=$(mktemp -d); BASE=https://raw.githubusercontent.com/techtupa/aciona/$COMMIT/api
curl -fsSL "$BASE/ops/deploy" -o "$DIR/deploy"
curl -fsSL "$BASE/compose.vps.yaml" -o "$DIR/compose.yaml"
bash -n "$DIR/deploy" && echo 'script ok'
NO_AR=$(docker inspect --format '{{range .Config.Env}}{{println .}}{{end}}' aciona-api-api-1 | sed -n 's/^ACIONA_REVISION=//p')
ACIONA_REVISION=$NO_AR docker compose --project-name aciona-api --project-directory /docker/aciona-api --file "$DIR/compose.yaml" config --quiet && echo 'modelo ok'
BACKUP=/root/aciona-api-anterior-$(date +%Y%m%d%H%M%S); install -d -m 0700 "$BACKUP"
cp -a /usr/local/libexec/aciona-api/deploy /etc/aciona-api/compose.yaml "$BACKUP/"
install "$DIR/deploy" /usr/local/libexec/aciona-api/deploy
chown --reference="$BACKUP/deploy" /usr/local/libexec/aciona-api/deploy
chmod --reference="$BACKUP/deploy" /usr/local/libexec/aciona-api/deploy
install "$DIR/compose.yaml" /etc/aciona-api/compose.yaml
chown --reference="$BACKUP/compose.yaml" /etc/aciona-api/compose.yaml
chmod --reference="$BACKUP/compose.yaml" /etc/aciona-api/compose.yaml
stat -c '%a %U:%G %n' /usr/local/libexec/aciona-api/deploy /etc/aciona-api/compose.yaml
echo '== diff do script'; diff -u "$BACKUP/deploy" /usr/local/libexec/aciona-api/deploy || true
echo '== diff do modelo'; diff -u "$BACKUP/compose.yaml" /etc/aciona-api/compose.yaml || true
echo "cópia dos arquivos anteriores em $BACKUP" )
```

Use sempre `config --quiet`: sem ele, o comando imprime as variáveis do `runtime.env`.

Na primeira instalação, a produção ainda roda a revisão anterior à pasta `src`, e os dois diffs **não são vazios**:
- **Modelo:** só o volume muda, de arquivo para pasta. `source` deixa de terminar em `/server.mjs` e `target` deixa de ser `/app/server.mjs`: passam a ser a pasta da release e `/app`. O `command` continua `node /app/server.mjs`.
- **Script:** só a extração da release (`api/server.mjs` e `api/src`) e a conferência da branch, que passa de `release/*` para a `stage`.

Qualquer outra diferença, como um ajuste feito direto na VPS: pare e combine com o time. Para desfazer, copie os arquivos de `$BACKUP` de volta com `cp -a`. As publicações seguintes não mudam o modelo, e o diff dele sai vazio.

### Instalar só o script de deploy

Para quem administra a VPS, quando só o `ops/deploy` mudou (o modelo do Compose fica como está), como na troca de `release/*` para a `stage` (ORB-79). Rode como root (`sudo -i`), sem publicação em andamento, com o SHA completo do commit da `develop` que traz a mudança:

```sh
( set -euo pipefail
COMMIT=SHA_COMPLETO_DO_COMMIT
DIR=$(mktemp -d); BASE=https://raw.githubusercontent.com/techtupa/aciona/$COMMIT/api
curl -fsSL "$BASE/ops/deploy" -o "$DIR/deploy"
bash -n "$DIR/deploy" && echo 'script ok'
BACKUP=/root/aciona-api-anterior-$(date +%Y%m%d%H%M%S); install -d -m 0700 "$BACKUP"
cp -a /usr/local/libexec/aciona-api/deploy "$BACKUP/"
install "$DIR/deploy" /usr/local/libexec/aciona-api/deploy
chown --reference="$BACKUP/deploy" /usr/local/libexec/aciona-api/deploy
chmod --reference="$BACKUP/deploy" /usr/local/libexec/aciona-api/deploy
stat -c '%a %U:%G %n' /usr/local/libexec/aciona-api/deploy
echo '== diff do script'; diff -u "$BACKUP/deploy" /usr/local/libexec/aciona-api/deploy || true
echo "cópia do script anterior em $BACKUP" )
```

O diff deve mostrar só a conferência da branch: sai o `ls-remote` de `refs/heads/release/*` e entra o de `refs/heads/stage`. Qualquer outra diferença: pare e combine com o time. Para desfazer, copie `$BACKUP/deploy` de volta com `cp -a`. Depois desta troca, o script recusa `release/*` (saída 65): instale só quando a `stage` for a próxima publicação.

As funções de IA (ORB-87 e ORB-89) só ligam com as variáveis abaixo no `/etc/aciona-api/runtime.env`. O comando mostra quais já estão preenchidas, sem imprimir os valores:

```sh
for v in OPENAI_API_KEY OPENAI_BASE_URL OPENAI_MODEL OPENAI_REASONING_EFFORT; do
  grep -q "^$v=." /etc/aciona-api/runtime.env && echo "$v: preenchida" || echo "$v: ausente"
done
```

`OPENAI_REASONING_EFFORT` é opcional. Sem `OPENAI_BASE_URL`, `OPENAI_API_KEY` ou `OPENAI_MODEL`, a integração fica desligada e a API segue sem sugestão. Acrescente o que faltar antes da primeira publicação: o contêiner só lê o arquivo quando é recriado.

### Publicar pela stage

1. Abra um PR da `develop` para a `stage`, só com o que vai para produção, e peça a revisão. Faça o merge por *merge commit* (o ruleset só permite esse).
2. O merge dispara a execução. No GitHub, abra-a e **Review deployments**: esperam o `aciona-api` e a prévia do front (`aciona-front`). Outra pessoa revisa o que vai sair e aprova só o que entra. **Rejeite o que não vai**: a execução fica vermelha, o que é esperado, e o job rejeitado não deixa a fila parada.
3. Quando vão os dois, **aprove primeiro a API**: o front não deve chamar uma rota que a API ainda não tem. Espere o job `api` terminar e confira o SHA publicado: `node api/smoke.mjs https://api-aciona.techtupa.com.br SHA_COMPLETO` e `curl -fsS https://api-aciona.techtupa.com.br/health`.
4. **Primeira aprovação do front (prévia).** Aprove o `aciona-front` da prévia. O job gera o build e mostra, no passo "Prévia do que será enviado e apagado", a lista do que o espelho enviaria e apagaria. Leia a lista: o que não está no build e não é `.well-known` será apagado. Nada é enviado nem apagado nesse passo. Se a lista estiver errada, rejeite a segunda aprovação.
5. **Segunda aprovação do front (envio).** Terminada a prévia, o job `front` pede a sua aprovação. Aprovar publica o mesmo build da prévia (o artifact, sem novo build). O job termina quando o site serve a revisão (ele confere o `versao.json` por cerca de 1 minuto). Se o envio falhar no meio, o site pode ficar parcialmente atualizado: rode o job de novo (**Re-run failed jobs**, com nova aprovação). Confira você mesmo: `curl -fsS https://aciona.techtupa.com.br/versao.json` deve mostrar `{"sha":"SHA_COMPLETO"}`. Se só a última conferência falhar, o envio já terminou: veja o cache da hospedagem e abra o `versao.json` no navegador.
6. Não há branch para apagar: a `stage` fica. Reexecutar uma publicação antiga não é possível depois de outro merge, porque o SHA deixou de ser a ponta da `stage`.

A checagem dos PRs para `develop` roda sem a chave de deploy.

### Primeira publicação pela stage

A produção ainda está na revisão `29941be`, anterior à pasta `src`. A primeira publicação troca o formato (de arquivo para pasta) e aplica as 10 migrações que faltam no banco. Faça antes: a configuração do GitHub, a instalação na VPS e a conferência das variáveis `OPENAI_*`.

**A migração do ORB-87 apaga a categoria de todas as ocorrências existentes, sem volta.** Todas passam a `a_classificar`, inclusive as categorias que os moradores escolheram no formulário, e o síndico classifica de novo. Se a categoria atual interessa, faça a cópia **antes** de criar a `stage`, por exemplo com um backup do projeto no Supabase ou um dump da tabela `ocorrencias`. Depois das migrações, uma falha da publicação não as desfaz: a API anterior continua funcionando com o banco novo.

A ordem importa, porque **criar a `stage` dispara o workflow**. Ela só pode ser criada depois do merge do PR da `stage` na `develop`, e depois dos ajustes abaixo:
1. Merge deste PR na `develop`.
2. Quem administra a VPS reinstala o `ops/deploy` (comando em [Instalar só o script de deploy](#instalar-só-o-script-de-deploy)). Enquanto o script antigo estiver lá, ele só aceita `release/*` e recusa a `stage` (saída 65); com o novo, é o contrário.
3. Quem administra o GitHub troca as branches dos ambientes `aciona-api` e `aciona-front` de `release/*` para `stage`.
4. Conferir as variáveis `OPENAI_*` no `runtime.env` (comando acima) e decidir sobre a cópia das categorias.
5. Criar a `stage` a partir do commit que vai para produção e fazer o push; isso dispara a primeira execução. Em seguida, criar o ruleset da `stage`.
6. Aprovar no GitHub: a API primeiro; o front, se vai junto, depois, nas duas aprovações (veja [Publicar pela stage](#publicar-pela-stage)).
7. Conferir o `/health` e o smoke com o SHA publicado e, se o front foi, o `versao.json`.
8. Depois da primeira publicação conferida, remover o ruleset `release/**`.

O teste de rollback é opcional: veja [Teste de rollback](#teste-de-rollback-opcional-fora-de-semana-de-demo).

### Rollback

A reversão é um `git revert` na `develop` (sem apagar migrações) e um PR da `develop` para a `stage`, que mantém as migrações já aplicadas. Nunca publique um commit mais antigo do que as migrações já aplicadas: o `db push` pode recusar e a publicação parar no meio (comportamento esperado da CLI, não verificado). As migrações não têm volta; corrija o banco com uma migração compatível.

Em emergência, o administrador pode apontar para a pasta da release anterior, guardada na VPS pelo SHA em `/var/lib/aciona-api/releases/`. **Ainda não exercitado.** Confirme que a pasta existe e recrie só o serviço `api`:

```sh
SHA=SHA_COMPLETO_ANTERIOR
ls -d /var/lib/aciona-api/releases/$SHA
sed -i "s/^ACIONA_REVISION=.*/ACIONA_REVISION=$SHA/" /docker/aciona-api/.env
docker compose --project-name aciona-api --project-directory /docker/aciona-api --env-file /docker/aciona-api/.env --file /docker/aciona-api/docker-compose.yml up -d --no-deps --wait --wait-timeout 45 api
curl -fsS https://api-aciona.techtupa.com.br/health; echo
```

Isso não passa pelo script nem pelo GitHub: avise o time e corrija depois pelo caminho normal.

### Reverter o front

Pelo fluxo normal: reverta na `develop` o que mudou no front e leve a reversão à `stage` por PR. Aprove **só o `aciona-front`** (a prévia e o envio); rejeite o `aciona-api`. O SHA anterior está no histórico de deployments do ambiente `aciona-front` (**Code > Deployments**) e, para a publicação em curso, no `versao.json` do site. Confira com `curl -fsS https://aciona.techtupa.com.br/versao.json`. A execução roda o workflow do próprio commit da `stage`, então só dá para voltar a um estado que já tenha o job `front` por FTP.

#### Primeira publicação do front (emergência)

O build de 28/11 (`708adf8`) não registra o SHA nem passou por este fluxo: voltar a ele não é possível pela `stage`. **Procedimento de emergência, ainda não exercitado.** Um administrador, no próprio computador, com o `lftp` instalado e a tag `front-2026-11-28` (veja [Encerrar a deploy/aciona](#encerrar-a-deployaciona)), avisando o time. Ele envia o build do `708adf8` pelo mesmo script. O script confere a ponta da `stage` num repositório; por isso a emergência usa um repositório temporário com a `stage` apontando para o SHA, sem mexer na `stage` do GitHub nem na local:

```sh
SHA=$(git rev-parse front-2026-11-28^{commit})
REPO=$(mktemp -d); git init -q --bare "$REPO"; git push -q "$REPO" "$SHA:refs/heads/stage"
BUILD=$(mktemp -d); git archive "$SHA" | tar -x -C "$BUILD"
export ACIONA_FTP_URL=ftp://ftp.aciona.techtupa.com.br ACIONA_FTP_PASTA=/public_html ACIONA_FTP_USUARIO=USUARIO_FTP
read -rs LFTP_PASSWORD && export LFTP_PASSWORD   # digite a senha: ela não aparece nem fica no histórico
web/ops/publicar-front --previa "$BUILD" "$REPO" stage "$SHA"   # confira o que será enviado e apagado
web/ops/publicar-front "$BUILD" "$REPO" stage "$SHA"
rm -rf "$REPO" "$BUILD"
```

Use os mesmos valores das variáveis do ambiente `aciona-front`, inclusive `ACIONA_FTP_CERTIFICADO`, se ela existir lá. Depois, corrija pelo caminho normal: um PR para a `stage` com o front corrigido.

### Encerrar a deploy/aciona

A `deploy/aciona` deixa de receber o front. O administrador a encerra **depois da primeira publicação por FTP conferida** (o site abre, o login funciona, recarregar `/ocorrencias/fila` não dá 404 e o `versao.json` mostra o SHA publicado):

1. Criar uma tag no `708adf8`, o último build publicado por ela: `git tag front-2026-11-28 708adf8 && git push origin front-2026-11-28`. Sem a tag, o commit se perde quando a branch é apagada. A tag pode ser criada antes, sem risco.
2. No painel da Hostinger, desligar a implantação por Git do site do Aciona.
3. Apagar a branch `deploy/aciona`.

Enquanto a implantação por Git estiver ligada, não faça push na `deploy/aciona`: a Hostinger reimplantaria o conteúdo antigo por cima do que o FTP enviou.

### Teste de rollback (opcional, fora de semana de demo)

**Ainda não exercitado em produção.** Provoca uma falha de propósito para ver o script restaurar a revisão anterior. A API fica indisponível por cerca de um minuto na tentativa, e as migrações da publicação já terão sido aplicadas. Não faça em semana de demo.

1. Faça o merge do PR na `stage`. Com o job parado na aprovação, quebre só o comando do modelo instalado:

```sh
sed -i 's|"/app/server.mjs"\]|"/app/rollback-de-proposito.mjs"]|' /etc/aciona-api/compose.yaml
grep -n 'command:' /etc/aciona-api/compose.yaml
```

2. Aprove. A publicação deve falhar no passo **Publicar pelo acesso restrito da API**, com `Falha ao validar <SHA>. Restaurando a revisão anterior.` e `Revisão anterior restaurada.` O `/health` deve voltar a mostrar o SHA de antes.
3. Devolva o modelo correto logo em seguida, com os mesmos comandos `install`, `chown` e `chmod` da instalação, a partir de `$DIR/compose.yaml`. Enquanto ele estiver quebrado, toda publicação falha. Confira que o `command` voltou a `/app/server.mjs`.
4. No GitHub, **Re-run failed jobs**, com nova aprovação, sem novo merge. A publicação deve terminar com o smoke e o CORS aprovados e o `/health` com o SHA novo.

### Preparação da publicação de ocorrências (ORB-49)

O Compose instalado em `/etc/aciona-api/compose.yaml` lê `/etc/aciona-api/runtime.env` (proprietário root, modo 0600). Nesse arquivo ficam `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` e `ALLOWED_ORIGIN=https://aciona.techtupa.com.br`. Use a chave publicável com a sessão do usuário. O arquivo `.env` gerado em cada publicação guarda o SHA. Antes da promoção, compare o template instalado com o versionado e preserve a configuração persistente e a revisão anterior.

1. Confira que a revisão candidata inclui as rotas de gravação, consulta e vínculos (PR #10). Revise todas as migrações presentes nesse SHA, inclusive o catálogo do PR #15 se estiver integrado. Ao preparar a publicação ([Publicar pela stage](#publicar-pela-stage)), confira o workflow resultante e retire a simulação histórica fixada em uma revisão antiga. O fluxo normal executa a simulação e aplica as migrações da própria revisão antes do SSH, usando o segredo existente `ACIONASUPABASEDB_URL` no ambiente `aciona-api`. As migrações são aplicadas em ordem de data. Não promova uma migração com data anterior à última já aplicada no hospedado: o `db push` recusa, e a publicação para no meio.
2. Antes da aplicação, confira o histórico de migrações e a possibilidade de recuperação do banco. O rollback do serviço restaura Compose e revisão da API. Migrações já aplicadas exigem recuperação própria ou correção compatível. O deploy fixa a CLI do Supabase na versão 2.122.0. Localmente, o `npx supabase` usa a versão mais recente, o que não muda a aplicação do SQL das migrações.
3. O inventário de 26/11 confirmou o hospedado vazio (sem tabelas, contas ou histórico de migrações): a primeira publicação aplica todas as migrações do zero, e os condomínios e as contas da demo precisam ser criados. Com acesso autorizado ao projeto hospedado, confira se Vista e Aurora e suas contas fictícias já existem. Reutilize os IDs encontrados. Crie apenas os registros ausentes e vincule o morador e o síndico aos respectivos condomínios. O seed completo é de desenvolvimento.
4. Após a promoção, confirme o SHA com o smoke e execute `node api/verificar-cors.mjs https://api-aciona.techtupa.com.br https://aciona.techtupa.com.br`. Em caso de falha funcional após o deploy, confira a revisão em execução e use o procedimento de reversão acima.
5. Com as contas fictícias, valide o papel e os condomínios via `GET /meus-condominios`. Registre uma ocorrência no Vista, localize o mesmo número na fila após recarregar e confira o isolamento do Aurora. Registre ambiente, revisão e resultado no ORB-49. A validação pelo navegador depende das integrações de entrada, formulário e fila.

A publicação e a imagem levam só o `server.mjs` e a pasta `src/`. Se a API passar a precisar de outros arquivos ou de dependências, atualize o contrato da publicação com o administrador antes de enviar a versão.
