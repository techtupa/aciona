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
    ocorrencias/        rotas.mjs, servico.mjs, repositorio.mjs e sugestao-categoria.mjs (prompt da IA)
    integracoes/        ia.mjs: chamada ao provedor de IA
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

| Rota | Quem chama | O que faz |
| --- | --- | --- |
| `POST /ocorrencias/{numero}/sugestao-categoria` | O front, logo depois do registro, com o token de quem registrou. Sem corpo. | Lê local e descrição do banco, pede a sugestão à IA, valida e grava. Se já houver sugestão ou decisão, devolve o estado atual sem chamar a IA. |
| `PATCH /ocorrencias/{numero}/categoria` | O síndico do condomínio. Corpo `{ "categoria": "<slug>" }`. | O mesmo slug da sugestão confirma; outro slug corrige. A sugestão original fica guardada. |
| `GET /ocorrencias?condominio_id=` | Já existia. | Cada item ganha o objeto `classificacao`. |

As três respondem com o mesmo objeto:

```json
{
  "numero": "AC-0042",
  "classificacao": {
    "estado": "sugerida",
    "sugestao": { "slug": "hidraulica", "nome": "Vazamentos e hidráulica", "motivo": "Ralo transbordando na rampa." },
    "categoria": null
  }
}
```

- `estado`: `a_classificar`, `sugerida`, `confirmada` ou `corrigida`. `a_classificar` é diferente da categoria `outros`.
- **A IA nunca é erro para quem chama.** Sem configuração, com timeout (10 s), erro ou resposta fora da lista: 200 com `a_classificar` e `sugestao: null`.
- **Tentativa:** com a IA ligada, toda chamada fica registrada no banco, mesmo sem sugestão. Com a IA desligada, não, para a ocorrência ainda poder receber sugestão depois.
- **Só local e descrição vão para a IA**, entre `<<<` e `>>>`, tratados como dado. Nada de token, nome ou dado de outro condomínio.
- **Quem não enxerga a ocorrência recebe 404**, igual a um número que não existe. A RLS esconde a linha, e assim a API não revela se o número existe em outro condomínio. No `PATCH`, quem enxerga mas não é síndico recebe 403.

### Erros

| Status | Quando | `error` |
| --- | --- | --- |
| 400 | `PATCH` com slug fora do catálogo ou corpo inválido | `dados_invalidos`, com `campos.categoria` |
| 401 | Sem token / token inválido | `nao_autenticado` / `sessao_invalida` |
| 403 | `PATCH` de quem enxerga a ocorrência, mas não é síndico do condomínio | `sem_acesso` |
| 404 | Número fora do formato `AC-0042`, que não existe ou que a pessoa não enxerga | `nao_encontrada` |
| 405 | Método errado | `method_not_allowed` |
| 415 | `PATCH` sem `Content-Type: application/json` | `tipo_nao_suportado` |
| 503 | Banco indisponível | `falha_consulta`, com `recuperavel: true` |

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

Quando o morador sai da página antes de o front pedir a sugestão, a ocorrência fica em `a_classificar` sem nenhuma tentativa. Ao abrir a fila, a API recupera essas ocorrências com o mesmo fluxo da sugestão. É o primeiro processamento em segundo plano do Aciona, sem fila de trabalho, worker nem cron. A reserva no banco está no [README do banco](../supabase/README.md#recuperação-das-sugestões-pendentes-ao-abrir-a-fila-orb-98).

- **Disparo:** só quando um **síndico** abre a **primeira página** da fila (`GET /ocorrencias`). A rota responde primeiro e chama `servico.recuperarSugestoes` sem esperar. **A resposta da fila nunca espera a IA nem muda por causa dela.**
- **IA desligada:** não reserva nada e não registra tentativa.
- **Um lote por condomínio por vez**, controlado em memória no processo. A reserva no banco é o que impede chamada duplicada; este controle só evita trabalho repetido.
- **Lote:** o banco reserva até **5** ocorrências elegíveis, das mais antigas, numa operação só e antes de chamar a IA. Elegíveis são as que estão em `a_classificar`, sem tentativa e criadas há mais de 2 minutos.
- **Uma de cada vez**, pelo mesmo `sugerirCategoria` da rota do ORB-87: relato do banco, IA, validação e gravação. Uma decisão do síndico tomada depois da reserva é preservada: a ocorrência é pulada sem chamar a IA, ou a gravação não muda nada.
- **Erros só vão para o log.** O método nunca rejeita.
  - Se a sessão do síndico expirar no meio, o lote para. As reservadas que faltam ficam em `a_classificar`, para ele classificar à mão.
  - A falha de uma ocorrência não impede as outras.
- **Telemetria:** a mesma linha da sugestão, com `"origem": "lote_fila"`. As linhas da rota do ORB-87 não mudaram.
- **Fica de fora:** nova tentativa para ocorrências que já tiveram tentativa, como quando a IA falhou na chamada do morador. Configuração de IA por condomínio (ORB-63) e reserva na rota do ORB-87 também ficam de fora.

**Como foi testado:**

- `test/ocorrencias-lote-servico.test.mjs`, com repositório e IA falsos:
  - limite de 5 enviado ao banco;
  - uma chamada à IA por vez, na ordem da reserva;
  - IA desligada sem reserva;
  - um lote por condomínio, com outro condomínio em paralelo;
  - sessão expirada no meio;
  - decisão do síndico no meio;
  - falhas da reserva e de uma ocorrência.
- `test/ocorrencias-lote.test.mjs`, pelo HTTP, com Supabase e IA falsos:
  - a fila responde igual com a IA lenta, com erro e desligada, antes da IA;
  - morador e página 2 não abrem lote;
  - duas aberturas seguidas abrem um lote só;
  - sessão recusada no meio não derruba a API.
- pgTAP `15_reserva_sugestoes`, mais duas sessões `psql` ao mesmo tempo (detalhes no README do banco).

## Consulta de áreas (ORB-55)

`GET /areas` devolve as áreas de atendimento ativas, cada uma com as suas categorias. É a consulta prevista para os consumidores do ORB-19 e do ORB-57. As decisões de modelagem estão no [README do banco](../supabase/README.md#catálogo-de-áreas-de-atendimento-orb-55).

### Contrato

- Método: `GET`, sem parâmetros. O `OPTIONS` do navegador (pré-voo) responde 204.
- Autenticação: `Authorization: Bearer <access_token>`, com o token da sessão do Supabase Auth. A API consulta o banco com esse token e a RLS decide. A chave `service_role` não é usada.
- Só áreas ativas, sem paginação, mesma resposta para morador e síndico. O catálogo é pequeno e fixo, por isso vem inteiro numa resposta só.
- As áreas vêm em ordem de nome. As categorias de cada área seguem a coluna `ordem` do banco, que não aparece na resposta.
- `total` é o número de áreas devolvidas. Área sem categoria vem com `"categorias": []`. Área inativa fica de fora, junto com as categorias dela.
- Não existe rota de escrita: manutenção só por migração/acesso administrativo ao banco.

Resposta 200, com o catálogo cadastrado pelas migrações (não há dado pessoal):

```json
{
  "total": 11,
  "areas": [
    { "id": 9, "slug": "convivencia-e-administracao", "nome": "Convivência e administração", "categorias": [{ "nome": "Barulho e convivência", "slug": "barulho" }, { "nome": "Garagem e vagas", "slug": "garagem" }] },
    { "id": 1, "slug": "eletrica", "nome": "Elétrica", "categorias": [{ "nome": "Elétrica e iluminação", "slug": "eletrica" }] },
    { "id": 4, "slug": "elevadores", "nome": "Elevadores", "categorias": [{ "nome": "Elevadores", "slug": "elevador" }] },
    { "id": 11, "slug": "gas-e-instalacoes", "nome": "Gás e instalações", "categorias": [{ "nome": "Gás", "slug": "gas" }] },
    { "id": 10, "slug": "geral-e-triagem", "nome": "Geral e triagem", "categorias": [{ "nome": "Outros", "slug": "outros" }] },
    { "id": 2, "slug": "hidraulica", "nome": "Hidráulica", "categorias": [{ "nome": "Vazamentos e hidráulica", "slug": "hidraulica" }] },
    { "id": 7, "slug": "jardinagem-e-areas-externas", "nome": "Jardinagem e áreas externas", "categorias": [{ "nome": "Jardinagem", "slug": "jardim" }] },
    { "id": 6, "slug": "limpeza-e-conservacao", "nome": "Limpeza e conservação", "categorias": [{ "nome": "Limpeza e lixo", "slug": "limpeza" }] },
    { "id": 3, "slug": "manutencao-predial", "nome": "Manutenção predial", "categorias": [{ "nome": "Estrutura (trincas e infiltração)", "slug": "estrutura" }, { "nome": "Áreas de lazer", "slug": "lazer" }] },
    { "id": 8, "slug": "residuos-e-saneamento", "nome": "Resíduos e saneamento", "categorias": [] },
    { "id": 5, "slug": "seguranca-e-acesso", "nome": "Segurança e acesso", "categorias": [{ "nome": "Portaria e acesso", "slug": "portaria" }, { "nome": "Segurança e câmeras", "slug": "seguranca" }] }
  ]
}
```

### Erros

| Status | Quando | Corpo |
| --- | --- | --- |
| 401 | Pedido sem `Authorization: Bearer` | `{"error":"nao_autenticado","mensagem":"Entre na sua conta."}` |
| 401 | Token inválido ou expirado | `{"error":"sessao_invalida","mensagem":"Sua sessão expirou. Entre de novo."}` |
| 405 | Método diferente de `GET` e `OPTIONS`; a resposta traz `Allow: GET, OPTIONS` | `{"error":"method_not_allowed"}` |
| 500 | Erro inesperado na API | `{"error":"erro_interno","recuperavel":true}` |
| 503 | O Supabase não respondeu ou devolveu um erro que não é de sessão, ou a API está sem a configuração dele | `{"error":"falha_consulta","mensagem":"Não foi possível carregar agora. Tente de novo.","recuperavel":true}` |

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

Abra um pull request de `develop` para `deploy/aciona-api` quando a API estiver pronta para publicação. O merge dispara **Publicar API do Aciona**, que usa uma chave exclusiva do ambiente `aciona-api` no GitHub. O servidor só aceita a revisão que estiver na ponta dessa branch. A publicação aplica somente o serviço `api` no projeto `aciona-api` e restaura a configuração anterior se a verificação falhar.

Para validar a revisão em execução:

```sh
node api/smoke.mjs https://api-aciona.techtupa.com.br SHA_COMPLETO
```

Para reverter uma publicação, abra um PR com a reversão e publique a nova revisão pela mesma branch. A checagem dos PRs para `develop` roda sem a chave de deploy. O frontend continua na branch `deploy/aciona`.

### Primeira publicação com a pasta `src` (ORB-73)

Siga a ordem. O passo 3 só pode acontecer depois dos passos 1 e 2. **Se a ordem não for seguida, a publicação falha e a API volta para a versão anterior, mas as migrações do workflow já terão sido aplicadas.**

Os comandos rodam na VPS, como root, na mesma sessão (`sudo -i`), sem publicação em andamento.

#### 1. Instalar o script e o modelo novos, os dois

Use o SHA completo do commit da `develop` que contém o ORB-73:

```sh
COMMIT=SHA_COMPLETO_DO_COMMIT
DIR=$(mktemp -d)
BASE=https://raw.githubusercontent.com/techtupa/aciona/$COMMIT/api
curl -fsSL "$BASE/ops/deploy" -o "$DIR/deploy"
curl -fsSL "$BASE/compose.vps.yaml" -o "$DIR/compose.yaml"
```

Valide antes de instalar:

```sh
bash -n "$DIR/deploy" && echo 'script ok'
NO_AR=$(docker inspect --format '{{range .Config.Env}}{{println .}}{{end}}' aciona-api-api-1 | sed -n 's/^ACIONA_REVISION=//p')
ACIONA_REVISION=$NO_AR docker compose --project-name aciona-api --project-directory /docker/aciona-api --file "$DIR/compose.yaml" config --quiet && echo 'modelo ok'
diff -u /usr/local/libexec/aciona-api/deploy "$DIR/deploy"
diff -u /etc/aciona-api/compose.yaml "$DIR/compose.yaml"
```

Use sempre `config --quiet`: sem ele, o comando imprime as variáveis do `runtime.env`. Nas diferenças, espere no script só o trecho que extrai a release (`git archive`) e, no modelo, só `source` e `target` do volume. Se aparecer outra diferença, como um ajuste feito direto na VPS, pare e combine com o time.

Guarde os arquivos atuais e instale os novos, mantendo dono e permissões:

```sh
BACKUP=/root/aciona-api-anterior-$(date +%Y%m%d%H%M%S)
install -d -m 0700 "$BACKUP"
cp -a /usr/local/libexec/aciona-api/deploy /etc/aciona-api/compose.yaml "$BACKUP/"

install "$DIR/deploy" /usr/local/libexec/aciona-api/deploy
chown --reference="$BACKUP/deploy" /usr/local/libexec/aciona-api/deploy
chmod --reference="$BACKUP/deploy" /usr/local/libexec/aciona-api/deploy
install "$DIR/compose.yaml" /etc/aciona-api/compose.yaml
chown --reference="$BACKUP/compose.yaml" /etc/aciona-api/compose.yaml
chmod --reference="$BACKUP/compose.yaml" /etc/aciona-api/compose.yaml
stat -c '%a %U:%G %n' /usr/local/libexec/aciona-api/deploy /etc/aciona-api/compose.yaml
```

#### 2. Republicar a revisão que já está no ar

Isso prova que o script e o modelo novos publicam uma revisão no formato antigo. O script só aceita a ponta da branch de publicação, então os dois valores abaixo precisam ser iguais:

```sh
PONTA=$(git ls-remote https://github.com/techtupa/aciona.git refs/heads/deploy/aciona-api | cut -f1)
printf 'no ar:  %s\nbranch: %s\n' "$NO_AR" "$PONTA"
```

Se forem diferentes (por exemplo, depois de uma publicação que falhou), pare e combine com o time. Se forem iguais:

```sh
/usr/local/libexec/aciona-api/deploy "$NO_AR"
curl -fsS https://api-aciona.techtupa.com.br/health; echo
docker inspect --format '{{range .Mounts}}{{.Source}} -> {{.Destination}}{{end}}' aciona-api-api-1
```

O esperado é `Aciona API publicada em <SHA>.`, o mesmo SHA no `/health` e a montagem `/var/lib/aciona-api/releases/<SHA> -> /app`. O contêiner é recriado, com uma interrupção curta.

Se falhar, o script restaura o contêiner anterior. Devolva os arquivos instalados e avise o time:

```sh
cp -a "$BACKUP/deploy" /usr/local/libexec/aciona-api/deploy
cp -a "$BACKUP/compose.yaml" /etc/aciona-api/compose.yaml
```

#### 3. Promover o ORB-73

Com o passo 2 confirmado, o time abre o PR de `develop` para `deploy/aciona-api`. Para testar o rollback nesta primeira publicação, faça antes o passo 4.

#### 4. Testar o rollback de propósito

**Antes do merge do PR de promoção**, o administrador quebra só o comando do modelo instalado:

```sh
sed -i 's|"/app/server.mjs"\]|"/app/rollback-de-proposito.mjs"]|' /etc/aciona-api/compose.yaml
grep -n 'command:' /etc/aciona-api/compose.yaml
```

Só então a promoção pode ser feita. A publicação deve falhar no passo **Publicar pelo acesso restrito da API**, com `Falha ao validar <SHA>. Restaurando a revisão anterior.` e `Revisão anterior restaurada.` A API fica indisponível durante a tentativa, que pode levar cerca de um minuto. Na VPS, o `/health` deve mostrar de novo o SHA de antes:

```sh
curl -fsS https://api-aciona.techtupa.com.br/health; echo
```

Devolva o modelo correto logo em seguida. Enquanto ele estiver quebrado, toda publicação falha.

```sh
install "$DIR/compose.yaml" /etc/aciona-api/compose.yaml
chown --reference="$BACKUP/compose.yaml" /etc/aciona-api/compose.yaml
chmod --reference="$BACKUP/compose.yaml" /etc/aciona-api/compose.yaml
grep -n 'command:' /etc/aciona-api/compose.yaml
```

O `command` deve voltar a apontar para `/app/server.mjs`. Com o modelo devolvido, a mesma execução é repetida no GitHub com **Re-run failed jobs**, sem novo merge. A publicação deve terminar com o smoke e a verificação de CORS aprovados, e o `/health` com o SHA novo.

### Preparação da publicação de ocorrências (ORB-49)

O Compose instalado em `/etc/aciona-api/compose.yaml` lê `/etc/aciona-api/runtime.env` (proprietário root, modo 0600). Nesse arquivo ficam `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` e `ALLOWED_ORIGIN=https://aciona.techtupa.com.br`. Use a chave publicável com a sessão do usuário. O arquivo `.env` gerado em cada release guarda o SHA. Antes da promoção, compare o template instalado com o versionado e preserve a configuração persistente e a revisão anterior.

1. Confira que a revisão candidata inclui as rotas de gravação, consulta e vínculos (PR #10). Revise todas as migrações presentes nesse SHA, inclusive o catálogo do PR #15 se estiver integrado. Ao preparar o PR de promoção, confira o workflow resultante e retire a simulação histórica fixada em uma revisão antiga. O fluxo normal executa a simulação e aplica as migrações da própria revisão antes do SSH, usando o segredo existente `ACIONASUPABASEDB_URL` no ambiente `aciona-api`. As migrações são aplicadas em ordem de data. Não promova uma migração com data anterior à última já aplicada no hospedado: o `db push` recusa, e a publicação para no meio.
2. Antes da aplicação, confira o histórico de migrações e a possibilidade de recuperação do banco. O rollback do serviço restaura Compose e revisão da API. Migrações já aplicadas exigem recuperação própria ou correção compatível. O deploy fixa a CLI do Supabase na versão 2.122.0. Localmente, o `npx supabase` usa a versão mais recente, o que não muda a aplicação do SQL das migrações.
3. O inventário de 26/11 confirmou o hospedado vazio (sem tabelas, contas ou histórico de migrações): a primeira publicação aplica todas as migrações do zero, e os condomínios e as contas da demo precisam ser criados. Com acesso autorizado ao projeto hospedado, confira se Vista e Aurora e suas contas fictícias já existem. Reutilize os IDs encontrados. Crie apenas os registros ausentes e vincule o morador e o síndico aos respectivos condomínios. O seed completo é de desenvolvimento.
4. Após a promoção, confirme o SHA com o smoke e execute `node api/verificar-cors.mjs https://api-aciona.techtupa.com.br https://aciona.techtupa.com.br`. Em caso de falha funcional após o deploy, confira a revisão em execução e use o procedimento de reversão acima.
5. Com as contas fictícias, valide o papel e os condomínios via `GET /meus-condominios`. Registre uma ocorrência no Vista, localize o mesmo número na fila após recarregar e confira o isolamento do Aurora. Registre ambiente, revisão e resultado no ORB-49. A validação pelo navegador depende das integrações de entrada, formulário e fila.

A publicação e a imagem levam só o `server.mjs` e a pasta `src/`. Se a API passar a precisar de outros arquivos ou de dependências, atualize o contrato da publicação com o administrador antes de enviar a versão.
