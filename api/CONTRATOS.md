# Contratos da API

O contrato muda no mesmo PR que muda a rota; rota nova chega com a sua seção, escrita por quem faz o card.

O contrato de cada rota que está na `develop`: `GET /health`, `POST /ocorrencias`, `GET /ocorrencias`, `GET /ocorrencias/{numero}`, `GET /meus-condominios`, `GET /meu-perfil`, `GET /condominios/{condominio_id}/pessoas-elegiveis`, `GET /condominios/{condominio_id}/responsaveis`, `PUT` e `DELETE /condominios/{condominio_id}/areas/{area_id}/responsavel`, `GET` e `PUT /ocorrencias/{numero}/encaminhamento`, `POST /ocorrencias/{numero}/conclusao`, as rotas do [agrupamento de relatos](#agrupamento-de-relatos-orb-91) em `/condominios/{condominio_id}/` (`GET` e `POST .../analisar` de `sugestoes-agrupamento`, `POST .../confirmacao` e `.../rejeicao` de uma sugestão, e `GET .../incidentes`), `GET /areas`, `POST /ocorrencias/sugestao-perguntas`, `POST /ocorrencias/{numero}/sugestao-categoria`, `PATCH /ocorrencias/{numero}/categoria`, `POST /ocorrencias/{numero}/sugestao-prioridade` e `PATCH /ocorrencias/{numero}/prioridade`. Foi conferido contra o código de `api/src/` e os testes de `api/test/`. O que depende de regra do banco (RLS, funções, restrições) foi conferido contra as migrações e os testes pgTAP de `supabase/tests/`, porque o Supabase falso dos testes da API não prova essas regras. Em cada seção, "Testes" diz qual arquivo confere o contrato.

## Comum a todas as rotas

### Idioma das novas sugestões (ORB-154)

O cliente envia a preferência em `Accept-Language`. Uma primeira opção `en` ou `en-US` pede os textos livres em inglês. Com `pt-BR` ou sem um idioma reconhecido, a API preserva o português. A preferência vale por pedido, inclusive no processamento assíncrono da fila e da prioridade encadeada. Abrange perguntas, motivos de categoria e prioridade, título e motivo de agrupamento. Identificadores, enumerações e protocolos continuam iguais. Os relatos e as sugestões já armazenados mantêm o texto original. Alternar o idioma não dispara uma nova tradução de registros antigos.

- **Resposta:** sempre JSON em UTF-8, com `Cache-Control: no-store`. O formato dos erros está na [decisão 0002](../docs/decisoes/0002-formato-de-erro.md).
- **Autenticação** (todas, menos `/health`): `Authorization: Bearer <access_token>`, com o token da sessão do Supabase Auth. O esquema é `Bearer`, com `B` maiúsculo. A API consulta o banco com esse token e a RLS decide ([decisão 0001](../docs/decisoes/0001-acesso-ao-banco.md)). Token inválido ou expirado responde 401 `sessao_invalida`.
- **CORS:** a API devolve `Access-Control-Allow-Origin` e `Vary: Origin` só quando o `Origin` do pedido é igual a `ALLOWED_ORIGIN` (padrão `http://localhost:5173`). O pré-voo (`OPTIONS`) responde 204, sem corpo, com `Access-Control-Allow-Methods` (os métodos da rota e `OPTIONS`), `Access-Control-Allow-Headers: Authorization, Content-Type` e `Access-Control-Max-Age: 600`.
- **Paginação** (`GET /ocorrencias`, `GET /meus-condominios` e `GET /condominios/{condominio_id}/pessoas-elegiveis`):

  | Parâmetro | Valor | Padrão |
  | --- | --- | --- |
  | `pagina` | inteiro de 1 a 999999 | 1 |
  | `por_pagina` | inteiro de 1 a 100 | 20 |

  Valor fora disso responde 400 `dados_invalidos`, com `campos.pagina` ("Use um número inteiro a partir de 1.") e/ou `campos.por_pagina` ("Use um número de 1 a 100."). O `total` vem do banco e é `null` quando ele não informa. Uma página além da última devolve a lista vazia com o `total`.
- **Trecho variável no caminho:** um trecho `:nome` na rota (ex.: `/ocorrencias/:numero/categoria`) aceita qualquer valor não vazio ali, e o roteador entrega o valor ao handler pelo nome. O resto do caminho é comparado por inteiro, e o número de trechos tem de ser o mesmo. Quem confere o formato do valor é o serviço: `/ocorrencias/AC-42/categoria` chega ao handler e responde 404 `nao_encontrada`. Com o trecho vazio (`/ocorrencias//categoria`), o caminho não existe.
- **Caminho que não existe** (também com barra no fim, ou endereço malformado): 404 `{"error":"not_found"}`, sem CORS.
- **Erro inesperado na API:** 500 `{"error":"erro_interno","recuperavel":true}`.
- **Supabase sem resposta** em 8 s, com erro que não é de sessão, ou API sem a configuração dele: 503, com o código de cada rota.

## GET /health

- **Autenticação:** nenhuma. Não tem CORS nem pré-voo.
- **Entrada:** nenhuma. Parâmetros na URL são ignorados.
- **Sucesso:** 200

  ```json
  { "status": "ok", "service": "aciona-api", "revision": "local" }
  ```

  `revision` é o SHA da revisão publicada (`ACIONA_REVISION`); sem a variável vale `"local"`.
- **Erros:**

  | Status | Código | Quando |
  | --- | --- | --- |
  | 405 | `method_not_allowed` | `POST`, `PUT`, `DELETE`, `OPTIONS` ou `HEAD`. Traz `Allow: GET`. Corpo: `{"error":"method_not_allowed"}` |
  | 404 | `not_found` | `/health/`, com barra no fim |

- **Testes:** `test/saude.test.mjs`.

## POST /ocorrencias

Registra a ocorrência enviada pelo formulário, em nome da pessoa logada.

- **Autenticação:** Bearer. Sem ele, 401 `nao_autenticado`.
- **Entrada:** corpo JSON de até 16 KB (16384 bytes), com `Content-Type: application/json` (aceita `; charset=utf-8`).

  | Campo | Tipo e limites | Obrigatório |
  | --- | --- | --- |
  | `condominio_id` | número inteiro maior que zero (não aceita texto) | sim |
  | `local` | texto de 1 a 120 caracteres, sem contar os espaços das pontas | sim |
  | `descricao` | texto de 1 a 2000 caracteres, sem contar os espaços das pontas | sim |
  | `categoria` | `null`, ausente ou texto de `a-z` e `_`, de 1 a 30 caracteres | não |
  | `id_solicitacao` | UUID (aceita maiúsculas), criado pelo front para cada envio | sim |
  | `complementos` | `null`, ausente ou lista de 0 a 2 objetos `{ pergunta, resposta }` confirmados (`pergunta` de 1 a 160 caracteres; `resposta` de 1 a 500 caracteres, sem contar espaços das pontas) | não |

  Os textos são gravados sem os espaços das pontas (`descricao` permanece intacta, sem concatenação das respostas). Quando `complementos` traz 1 ou 2 itens, eles são gravados à parte na tabela `complementos_ocorrencia` em ordem (chaves extras em cada item são ignoradas); no reenvio idempotente com o mesmo `id_solicitacao` (`ja_existia: true`), os complementos já gravados não são duplicados nem sobrescritos. Demais campos a mais no corpo são ignorados, e a origem da ocorrência é sempre `formulario`. Se `categoria` vier preenchida, o banco confere se ela existe no catálogo (`GET /areas`); hoje o valor não é gravado, porque a ocorrência nasce sem categoria, a classificar ([README do banco](../supabase/README.md#classificação-das-ocorrências-orb-87)).
- **Ordem das conferências:** token, tipo e tamanho do corpo, JSON, campos e, por último, o banco. Com campos errados, o banco não é chamado.
- **Sucesso:**

  | Status | Quando | Corpo |
  | --- | --- | --- |
  | 201 | ocorrência nova | `{"numero":"AC-0001","ja_existia":false}` |
  | 200 | reenvio com o mesmo `id_solicitacao`, no mesmo condomínio | `{"numero":"AC-0001","ja_existia":true}` |

  O `numero` tem `AC-` e pelo menos 4 dígitos.
- **Erros:**

  | Status | Código | Quando | Corpo |
  | --- | --- | --- | --- |
  | 401 | `nao_autenticado` | sem `Authorization: Bearer`, com outro esquema ou com `Bearer` vazio | `{"error":"nao_autenticado","mensagem":"Entre na sua conta para registrar."}` |
  | 401 | `sessao_invalida` | token inválido ou expirado | `{"error":"sessao_invalida","mensagem":"Sua sessão expirou. Entre de novo."}` |
  | 415 | `tipo_nao_suportado` | `Content-Type` que não é JSON, ou ausente | `{"error":"tipo_nao_suportado","mensagem":"Envie os dados em JSON."}` |
  | 413 | `corpo_grande_demais` | corpo acima de 16 KB | `{"error":"corpo_grande_demais"}` |
  | 400 | `json_invalido` | corpo que não é JSON, ou vazio | `{"error":"json_invalido","mensagem":"O corpo do pedido não é um JSON válido."}` |
  | 400 | `dados_invalidos` | algum campo fora das regras acima (veja as mensagens abaixo). Todos os campos errados vêm juntos, na ordem da tabela de entrada | `{"error":"dados_invalidos","campos":{ … }}` |
  | 400 | `dados_invalidos` | o banco recusou a `categoria` (não existe no catálogo) | `{"error":"dados_invalidos","campos":{"categoria":"Tópico inválido."}}` |
  | 400 | `dados_invalidos` | o banco recusou o texto de `local` ou `descricao` | `{"error":"dados_invalidos","mensagem":"Confira o local e a descrição."}` |
  | 403 | `sem_acesso` | a conta não tem vínculo com o condomínio (também quando o condomínio não existe: a RLS responde igual), ou o `id_solicitacao` já foi usado em outro condomínio | `{"error":"sem_acesso","mensagem":"Sua conta não tem acesso a este condomínio."}` |
  | 405 | `method_not_allowed` | `PUT`, `PATCH`, `DELETE` ou `HEAD`. Traz `Allow: GET, POST, OPTIONS` | `{"error":"method_not_allowed"}` |
  | 409 | `conflito` | o `id_solicitacao` já foi usado num registro que esta conta não enxerga, ou o banco respondeu sem o número | `{"error":"conflito","mensagem":"Gere um novo envio e tente de novo."}` |
  | 503 | `falha_gravacao` | Supabase fora do ar ou sem resposta, erro desconhecido do banco, ou API sem a configuração dele | `{"error":"falha_gravacao","mensagem":"Não foi possível salvar agora. Tente de novo.","recuperavel":true}` |

  Mensagens de `campos`:

  | Campo | Mensagem |
  | --- | --- |
  | `condominio_id` | `Informe o condomínio.` |
  | `local` | `Informe o local do problema.` (vazio ou só espaços); `Use no máximo 120 caracteres.` |
  | `descricao` | `Descreva o problema.` (vazia ou só espaços); `Use no máximo 2000 caracteres.` |
  | `categoria` | `Tópico inválido.` |
  | `id_solicitacao` | `Identificador de envio ausente ou inválido.` |
  | `complementos` | `Envie uma lista de complementos.` (não é lista); `Envie no máximo 2 complementos.`; `Cada complemento precisa de pergunta e resposta.` (item inválido ou campo ausente/vazio); `Use no máximo 160 caracteres em cada pergunta.`; `Use no máximo 500 caracteres em cada resposta.` |

  Corpo `null` ou lista conta como corpo sem campos: devolve os erros de `condominio_id`, `local`, `descricao` e `id_solicitacao`.
- **Testes:** `test/ocorrencias-gravacao.test.mjs` (contrato), `test/ocorrencias-servico.test.mjs` (regras de cada campo e tradução dos erros do banco), `test/supabase-indisponivel.test.mjs` (503). O reenvio e os complementos no banco: `supabase/tests/10_ocorrencias_reenvio_condominio.test.sql` e `supabase/tests/32_complementos_ocorrencia.test.sql`.

## GET /ocorrencias

A fila de um condomínio. Para o síndico, vem ordenada pela prioridade vigente mais alta primeiro (`urgente`, `alta`, `media`, `baixa`, e relatos sem prioridade por último), empatando pelas mais recentes, e sem os relatos que estão num incidente (ORB-91 e ORB-135). Para o morador, traz só as ocorrências que ele registrou, ordenadas por `ultima_atualizacao` decrescente e, no empate, por `id` decrescente (ORB-144).

- **Autenticação:** Bearer. Sem ele, 401 `nao_autenticado`.
- **Entrada** (parâmetros da URL):

  | Parâmetro | Tipo e limites | Obrigatório |
  | --- | --- | --- |
  | `condominio_id` | inteiro de 1 a 999999999, sem zero à esquerda | sim |
  | `pagina`, `por_pagina` | ver "Paginação" | não |

- **Ordem das conferências:** token, `condominio_id`, paginação e, por último, o banco. Com `condominio_id` inválido, só ele aparece em `campos`.
- **Lote da IA (ORB-98 e ORB-102):** quando o síndico abre a primeira página com a IA ligada, a API responde e só depois processa até 5 sugestões pendentes do condomínio, de categoria e de prioridade, categoria primeiro. Entram a primeira tentativa que nunca aconteceu e uma única nova tentativa depois de uma falha temporária, 10 minutos depois. A resposta da fila não espera nem muda por causa do lote ([README da API](README.md#recuperação-das-sugestões-pendentes-orb-98)).
- **Sucesso:** 200

  ```json
  {
    "condominio_id": 1,
    "papel": "sindico",
    "pagina": 1,
    "por_pagina": 20,
    "total": 359,
    "ocorrencias": [
      {
        "numero": "AC-0002",
        "categoria": null,
        "local": "Hall da Torre A",
        "resumo": "Lâmpada apagada",
        "status": "registrada",
        "origem": "formulario",
        "criado_em": "2026-11-20T12:00:00Z",
        "classificacao": { "estado": "a_classificar", "sugestao": null, "categoria": null },
        "prioridade": { "estado": "indisponivel", "nivel": null, "nome": null, "motivo": null },
        "prioridade_vigente": null,
        "responsavel": null
      }
    ]
  }
  ```

  - `papel`: `sindico` ou `morador`, o da pessoa nesse condomínio. O prestador não consulta a fila: recebe 403 `sem_acesso`, mesmo com a conta ativa (a API confere o papel antes de consultar a fila).
  - `categoria`: **só nos itens do síndico.** Nome da categoria já decidida, ou `null` enquanto ninguém decidiu.
  - `resumo`: os primeiros 120 caracteres da descrição.
  - `status`: `registrada`, `em_andamento` ou `resolvida`.
  - `origem`: **só nos itens do síndico.** `formulario`, `whatsapp`, `portaria` ou `app`.
  - `criado_em`: data e hora no formato do banco.
  - `classificacao`: **só nos itens do síndico.** O mesmo objeto das rotas de [classificação de categoria](#classificação-de-categoria-orb-87).
  - `prioridade`: **só nos itens do síndico.** O mesmo objeto da [prioridade sugerida](#prioridade-sugerida-orb-95).
  - `prioridade_vigente` (ORB-135): **só nos itens do síndico.** `{ "nivel", "nome", "origem" }` (`origem`: `"sindico"` ou `"ia"`), ou `null` quando não há decisão humana nem sugestão válida (`indisponivel`, `revisao_humana` ou `desatualizada`). Para o morador a chave não vem, nem como `null`.
  - `responsavel`: **só nos itens do síndico.** `{ "usuario_id", "nome_completo" }` de quem responde pela ocorrência, ou `null` sem [encaminhamento](#encaminhamento-da-ocorrência-orb-116). Para o morador a chave não vem, nem como `null`. Não muda a ordem, a paginação nem o `total`.
  - **Relatos num incidente (ORB-91):** para o síndico, `ocorrencias` e `total` trazem só os relatos fora de incidente ativo; os agrupados aparecem no bloco do incidente, em [`GET /condominios/{condominio_id}/incidentes`](#get-condominioscondominio_idincidentes). O filtro é da consulta da fila, não da view `fila_ocorrencias`: o detalhe, a categoria e a prioridade de um relato agrupado continuam funcionando. Para o morador, nada muda.
  - **Resposta do morador (ORB-144):** traz só os relatos próprios, ordenados por `ultima_atualizacao` decrescente (e `id` decrescente no empate), sem `categoria`, `origem`, `classificacao`, `prioridade`, `responsavel` nem `id` interno:

    ```json
    {
      "condominio_id": 1,
      "papel": "morador",
      "pagina": 1,
      "por_pagina": 20,
      "total": 2,
      "ocorrencias": [
        {
          "numero": "AC-0042",
          "local": "Rampa da garagem",
          "resumo": "Água na rampa",
          "status": "resolvida",
          "criado_em": "2026-12-05T00:55:40.349123+00:00",
          "ultima_atualizacao": "2026-12-05T14:40:51.906112+00:00"
        }
      ]
    }
    ```

    `ultima_atualizacao` é a data do último `encaminhamento` ou `conclusao` em `eventos_ocorrencia`, ou `criado_em` quando não há eventos (inclusive numa ocorrência resolvida antiga, anterior ao ORB-133). A API chama `GET /rest/v1/rpc/minhas_ocorrencias?p_condominio_id=...&order=ultima_atualizacao.desc,id.desc`, com `limit`, `offset` e `Prefer: count=exact`.
- **Erros:**

  | Status | Código | Quando | Corpo |
  | --- | --- | --- | --- |
  | 401 | `nao_autenticado` | sem `Authorization: Bearer`, com outro esquema ou com `Bearer` vazio | `{"error":"nao_autenticado","mensagem":"Entre na sua conta."}` |
  | 401 | `sessao_invalida` | token inválido ou expirado | `{"error":"sessao_invalida","mensagem":"Sua sessão expirou. Entre de novo."}` |
  | 400 | `dados_invalidos` | `condominio_id` ausente ou fora do formato | `{"error":"dados_invalidos","campos":{"condominio_id":"Informe o condomínio."}}` |
  | 400 | `dados_invalidos` | `pagina` ou `por_pagina` fora do formato | `{"error":"dados_invalidos","campos":{"pagina":"Use um número inteiro a partir de 1."}}` (e/ou `por_pagina`: "Use um número de 1 a 100.") |
  | 403 | `sem_acesso` | sem vínculo com o condomínio, ou com papel prestador | `{"error":"sem_acesso","mensagem":"Sua conta não tem acesso a este condomínio."}` |
  | 405 | `method_not_allowed` | `PUT`, `PATCH`, `DELETE` ou `HEAD`. Traz `Allow: GET, POST, OPTIONS` | `{"error":"method_not_allowed"}` |
  | 503 | `falha_consulta` | Supabase fora do ar ou sem resposta, erro do banco, ou API sem a configuração dele | `{"error":"falha_consulta","mensagem":"Não foi possível carregar agora. Tente de novo.","recuperavel":true}` |

- **Testes:** `test/ocorrencias-consulta.test.mjs` (contrato) e `test/ocorrencias-servico.test.mjs` (`validarCondominio`, a regra do vínculo e a montagem da lista do morador). A `classificacao` e a `prioridade` de cada item estão em `test/ocorrencias-consulta.test.mjs` e `test/ocorrencias-prioridade-servico.test.mjs`; o `responsavel`, em `test/ocorrencias-consulta.test.mjs`, e no banco em `supabase/tests/38_responsavel_da_ocorrencia.test.sql`. O filtro dos relatos agrupados está em `test/ocorrencias-consulta.test.mjs` e `test/ocorrencias-servico.test.mjs`, e o `incidente_id` da view em `supabase/tests/45_agrupamento_estrutura.test.sql`. As funções `minhas_ocorrencias` e `andamento_das_ocorrencias` estão em `supabase/tests/53_andamento_das_ocorrencias.test.sql`.

## GET /ocorrencias/{numero}

O detalhe de uma ocorrência, conforme o papel da pessoa no condomínio dela. Para o síndico, traz o relato completo, as perguntas e respostas complementares e quem a registrou (ORB-120), o histórico e a conclusão (ORB-133). Para o morador que registrou a ocorrência, traz o andamento (`ultima_atualizacao`) e, quando resolvida com solução registrada, a nota e a data da conclusão, sem identidade de quem concluiu nem dados internos (ORB-144). A fila só traz o `resumo`.

- **Autenticação:** Bearer. Sem ele, 401 `nao_autenticado`. Consultam o síndico do condomínio e o morador que registrou a ocorrência, ambos com vínculo e conta ativos. Qualquer outro caso recebe 404.
- **Entrada:** só o `{numero}` no caminho, no formato que o banco gera: `AC-` e pelo menos 4 dígitos, sem zeros a mais à esquerda (`AC-0042`, nunca `AC-42`, `AC-00042` nem `ac-0042`).
- **Sem paginação:** é uma ocorrência só, com no máximo 2 complementos. Parâmetros na URL são ignorados.
- **Ordem das conferências:** token, número, o cabeçalho da ocorrência no banco, o papel da pessoa no condomínio dela e:
  - para o **síndico**, quatro leituras juntas: a descrição e os complementos, quem registrou, o histórico e a prioridade vigente; se mais de uma falhar, vale a primeira nessa ordem;
  - para o **morador**, apenas `andamento_das_ocorrencias` (não lê relato completo, registro nem histórico);
  - para prestador ou sem vínculo, 404.
  Número fora do formato responde 404 sem consultar o banco.
- **Sucesso:** 200

  **Síndico:**

  ```json
  {
    "papel": "sindico",
    "numero": "AC-0042",
    "condominio_id": 1,
    "condominio": "Vista",
    "local": "Rampa da garagem",
    "resumo": "Desde cedo tem água descendo pela rampa da garagem, perto da vaga 12. O ralo do pé da rampa transbordou e a água já cheg",
    "status": "resolvida",
    "criado_em": "2026-12-05T00:55:40.349123+00:00",
    "descricao": "Desde cedo tem água descendo pela rampa da garagem, perto da vaga 12. O ralo do pé da rampa transbordou e a água já chega ao portão de pedestres.",
    "complementos": [
      { "ordem": 1, "pergunta": "A água continua correndo agora?", "resposta": "Sim, sem parar." },
      { "ordem": 2, "pergunta": "A água chegou a algum equipamento elétrico?", "resposta": "Ainda não." }
    ],
    "registrado_por": { "usuario_id": "00000000-0000-0000-0000-0000000000a1", "nome_completo": "Marina Moradora Vista" },
    "historico": [
      {
        "tipo": "registro",
        "autor": { "usuario_id": "00000000-0000-0000-0000-0000000000a1", "nome_completo": "Marina Moradora Vista" },
        "criado_em": "2026-12-05T00:55:40.349123+00:00"
      },
      {
        "tipo": "prioridade",
        "prioridade_anterior": { "nivel": "media", "nome": "Média" },
        "prioridade_nova": { "nivel": "alta", "nome": "Alta" },
        "justificativa": "Água avançando pelo corredor.",
        "autor": { "usuario_id": "00000000-0000-0000-0000-0000000000a2", "nome_completo": "Sérgio Síndico Vista" },
        "criado_em": "2026-12-05T08:15:00.000000+00:00"
      },
      {
        "tipo": "encaminhamento",
        "autor": { "usuario_id": "00000000-0000-0000-0000-0000000000a2", "nome_completo": "Sérgio Síndico Vista" },
        "responsavel": { "usuario_id": "00000000-0000-0000-0000-0000000000a1", "nome_completo": "Marina Moradora Vista" },
        "criado_em": "2026-12-05T09:12:03.120784+00:00"
      },
      {
        "tipo": "conclusao",
        "autor": { "usuario_id": "00000000-0000-0000-0000-0000000000a1", "nome_completo": "Marina Moradora Vista" },
        "nota": "Ralo desentupido e rampa limpa.",
        "criado_em": "2026-12-05T14:40:51.906112+00:00"
      }
    ],
    "conclusao": {
      "nota": "Ralo desentupido e rampa limpa.",
      "autor": { "usuario_id": "00000000-0000-0000-0000-0000000000a1", "nome_completo": "Marina Moradora Vista" },
      "criado_em": "2026-12-05T14:40:51.906112+00:00"
    },
    "em_incidente": false,
    "prioridade": {
      "sugestao": { "estado": "sugerida", "nivel": "media", "nome": "Média", "motivo": "Vazamento no ralo." },
      "vigente": { "nivel": "alta", "nome": "Alta" },
      "origem": "sindico",
      "decisao": {
        "nivel": "alta",
        "nome": "Alta",
        "justificativa": "Água avançando pelo corredor.",
        "autor": { "usuario_id": "00000000-0000-0000-0000-0000000000a2", "nome_completo": "Sérgio Síndico Vista" },
        "criado_em": "2026-12-05T08:15:00.000000+00:00"
      },
      "versao": 47
    }
  }
  ```

  Síndico, ocorrência sem complementos, sem quem registrou, sem eventos e sem prioridade:

  ```json
  {
    "papel": "sindico",
    "numero": "AC-0043",
    "condominio_id": 1,
    "condominio": "Vista",
    "local": "Hall da Torre A",
    "resumo": "Lâmpada apagada",
    "status": "registrada",
    "criado_em": "2026-12-05T01:10:02.518734+00:00",
    "descricao": "Lâmpada apagada",
    "complementos": [],
    "registrado_por": null,
    "historico": [
      { "tipo": "registro", "autor": null, "criado_em": "2026-12-05T01:10:02.518734+00:00" }
    ],
    "conclusao": null,
    "em_incidente": false,
    "prioridade": {
      "sugestao": { "estado": "indisponivel", "nivel": null, "nome": null, "motivo": null },
      "vigente": null,
      "origem": null,
      "decisao": null,
      "versao": null
    }
  }
  ```

  **Morador (ORB-144):**

  Em atendimento (ou registrada, sem conclusão):

  ```json
  {
    "papel": "morador",
    "numero": "AC-0044",
    "condominio_id": 1,
    "condominio": "Vista",
    "local": "Portão da garagem",
    "resumo": "Portão da garagem travando",
    "status": "em_andamento",
    "criado_em": "2026-12-05T01:10:02.518734+00:00",
    "ultima_atualizacao": "2026-12-05T09:12:03.120784+00:00",
    "conclusao": null
  }
  ```

  Resolvida com solução registrada:

  ```json
  {
    "papel": "morador",
    "numero": "AC-0042",
    "condominio_id": 1,
    "condominio": "Vista",
    "local": "Rampa da garagem",
    "resumo": "Água na rampa",
    "status": "resolvida",
    "criado_em": "2026-12-05T00:55:40.349123+00:00",
    "ultima_atualizacao": "2026-12-05T14:40:51.906112+00:00",
    "conclusao": {
      "nota": "Ralo desentupido e rampa limpa.",
      "criado_em": "2026-12-05T14:40:51.906112+00:00"
    }
  }
  ```

  - `papel`: `"sindico"` ou `"morador"`, o da pessoa no condomínio da ocorrência.
  - `resumo`, `status` e `criado_em`: como na [fila](#get-ocorrencias).
  - `ultima_atualizacao` (**só para o morador**, ORB-144): data do último `encaminhamento` ou `conclusao` em `eventos_ocorrencia`, ou `criado_em` quando não há eventos (inclusive na resolvida antiga, sem conclusão).
  - `descricao` (**só para o síndico**): inteira, como foi gravada. O registro pela API aceita até 2000 caracteres.
  - `complementos` (**só para o síndico**): os pares respondidos no registro, em ordem de `ordem` (1 e 2); `[]` quando não há nenhum.
  - `registrado_por` (**só para o síndico**): `{ "usuario_id", "nome_completo" }` da conta que registrou a ocorrência, ou `null` quando o banco não tem essa informação (ocorrência sem `criado_por`, como as antigas ou as de uma conta apagada). `nome_completo` é `null` quando a conta não tem perfil. Telefone e e-mail não vêm. A data do registro é o `criado_em`.
  - `historico` (**só para o síndico**, ORB-133 e ORB-135): a linha do tempo da ocorrência, com o `registro` sempre primeiro e depois os eventos, em ordem de `criado_em` e, na mesma data, de gravação.
    - `registro`: `autor` é o mesmo que `registrado_por`, e `criado_em` é o da ocorrência.
    - `prioridade` (ORB-135): `prioridade_anterior` (`{ "nivel", "nome" }`, ou `null` quando era "Sem prioridade"), `prioridade_nova` (`{ "nivel", "nome" }`), `justificativa` e `autor`.
    - `encaminhamento`: `autor` é quem encaminhou, e `responsavel` (`usuario_id` e `nome_completo`) é quem recebeu. `autor.usuario_id` igual a `responsavel.usuario_id` quer dizer que a pessoa assumiu. Vêm todos os encaminhamentos.
    - `conclusao`: `autor` é quem concluiu, e `nota` é o que foi feito.
    - `autor` vem `null` quando o banco não tem a informação (ocorrência antiga ou conta apagada). `nome_completo` de `autor` ou de `responsavel` vem `null` quando a conta não tem perfil.
    - Ocorrência sem eventos, inclusive uma resolvida antiga, traz só o `registro`.
  - `conclusao` (ORB-133 / ORB-144): para o síndico, `{ "nota", "autor", "criado_em" }`, igual ao último item do `historico` sem o `tipo`; para o morador, `{ "nota", "criado_em" }`, sem `autor`. Em ambos os perfis, vem `null` quando a ocorrência não foi concluída pela [conclusão](#post-ocorrenciasnumeroconclusao). **`status: "resolvida"` nem sempre vem com `conclusao`**: as resolvidas antes do ORB-133 não têm.
  - `em_incidente` (**só para o síndico**, ORB-135): `true` quando o relato faz parte de um incidente ativo (`incidente_id` não nulo), `false` para relato avulso.
  - `prioridade` (**só para o síndico**, ORB-135):
    - `sugestao`: o objeto da [prioridade sugerida](#prioridade-sugerida-orb-95) (sempre preservado para consulta no detalhe, mesmo após decisão humana).
    - `vigente`: `{ "nivel", "nome" }` (da última decisão do síndico ou, na falta dela, da sugestão válida da IA) ou `null` quando sem prioridade.
    - `origem`: `"sindico"`, `"ia"` ou `null`.
    - `decisao`: `{ "nivel", "nome", "justificativa", "autor", "criado_em" }` da última revisão humana, ou `null` quando ainda não houve decisão do síndico.
    - `versao`: inteiro (`id` do último evento `prioridade`) que o `PATCH` pede de volta, ou `null` quando ainda não houve decisão humana.
  - Para o síndico, `historico` e `conclusao` vêm `null` só se o banco não devolver a linha do histórico, o que não acontece com a conta ativa. Para o morador, se `andamento_das_ocorrencias` não devolver linha, a resposta é 404.
  - Responsável e classificação atuais não vêm aqui: são do encaminhamento (ORB-116).
- **Erros:**

  | Status | Código | Quando | Corpo |
  | --- | --- | --- | --- |
  | 401 | `nao_autenticado` | sem `Authorization: Bearer`, com outro esquema ou com `Bearer` vazio | `{"error":"nao_autenticado","mensagem":"Entre na sua conta."}` |
  | 401 | `sessao_invalida` | token inválido ou expirado | `{"error":"sessao_invalida","mensagem":"Sua sessão expirou. Entre de novo."}` |
  | 404 | `nao_encontrada` | número fora do formato, que não existe ou que a pessoa não pode consultar (ocorrência de outra pessoa, outro condomínio, prestador, sem vínculo, conta bloqueada ou função sem linha), sempre com a mesma resposta | `{"error":"nao_encontrada","mensagem":"Ocorrência não encontrada."}` |
  | 405 | `method_not_allowed` | `POST`, `PUT`, `PATCH`, `DELETE` ou `HEAD`. Traz `Allow: GET, OPTIONS` | `{"error":"method_not_allowed"}` |
  | 503 | `falha_consulta` | Supabase fora do ar ou sem resposta, erro do banco, ou API sem a configuração dele | `{"error":"falha_consulta","mensagem":"Não foi possível carregar agora. Tente de novo.","recuperavel":true}` |

- **Testes:** `test/ocorrencias-detalhe.test.mjs` (contrato), `test/ocorrencias-detalhe-servico.test.mjs` (regras do serviço) e `test/rotas.test.mjs` (401, 405 e CORS). Quem enxerga o quê está no banco: `supabase/tests/17_conta_ativa.test.sql`, `20_papel_prestador.test.sql`, `32_complementos_ocorrencia.test.sql`, `41_registro_da_ocorrencia.test.sql` (função `registro_da_ocorrencia`, chamada em `GET /rest/v1/rpc/registro_da_ocorrencia?p_id=`), `44_historico_da_ocorrencia.test.sql` (`GET /rest/v1/rpc/historico_da_ocorrencia?p_id=`) e `53_andamento_das_ocorrencias.test.sql` (`GET /rest/v1/rpc/andamento_das_ocorrencias?p_ids=`). A prioridade vigente é conferida em `54_revisao_prioridade.test.sql`.

## GET /meus-condominios

Os condomínios da pessoa logada e o papel dela em cada um. O front usa para preencher o `condominio_id` do formulário e o seletor da fila.

- **Autenticação:** Bearer. Sem ele, 401 `nao_autenticado`.
- **Entrada:** parâmetros da URL, todos opcionais:

  | Parâmetro | Tipo e limites |
  | --- | --- |
  | `papel` | `sindico`, `morador` ou `prestador`; mais de um separado por vírgula, sem espaços (`papel=sindico,morador`) |
  | `pagina`, `por_pagina` | ver "Paginação" |

  Com `papel`, o banco filtra antes de paginar: o `total` e as páginas contam só os vínculos com aqueles papéis, na mesma ordem. Sem ele, vêm todos.
- **Sucesso:** 200

  ```json
  {
    "pagina": 1,
    "por_pagina": 20,
    "total": 2,
    "condominios": [
      { "id": 1, "nome": "Vista", "sigla": "VIS", "papel": "morador" },
      { "id": 2, "nome": "Aurora", "sigla": "AUR", "papel": "sindico" }
    ]
  }
  ```

  A lista vem em ordem de `id` do condomínio. O `total` conta os vínculos da pessoa. Todo vínculo traz o seu condomínio, porque a política de `condominios` libera os condomínios em que a pessoa tem vínculo; por isso o `total` é o número de itens de `condominios` (no exemplo, 2). A API descarta um vínculo que chegue sem condomínio, o que o banco de hoje não produz. `papel`: `sindico`, `morador` ou `prestador`.
- **Conta bloqueada** (`banned_until` no futuro) **com um token ainda válido:** responde 200 com `"total": 0` e `"condominios": []`, e não 403. A política restritiva `"vinculos: conta ativa"` esconde os vínculos da conta, então a consulta volta vazia, sem erro. O login novo e a renovação da sessão são recusados pelo Auth. Quando a conta é liberada, o mesmo token volta a listar os condomínios. Conferido no pgTAP (`supabase/tests/17_conta_ativa.test.sql`: "banida: o síndico não lê vínculo" e "banida: o síndico não lê condomínio") e no banco local, com o token do síndico do seed antes e depois do bloqueio e do desbloqueio.
- **Erros:**

  | Status | Código | Quando | Corpo |
  | --- | --- | --- | --- |
  | 401 | `nao_autenticado` | sem `Authorization: Bearer`, com outro esquema ou com `Bearer` vazio | `{"error":"nao_autenticado","mensagem":"Entre na sua conta."}` |
  | 401 | `sessao_invalida` | token inválido ou expirado | `{"error":"sessao_invalida","mensagem":"Sua sessão expirou. Entre de novo."}` |
  | 400 | `dados_invalidos` | `papel` vazio ou com um valor desconhecido. Aparece junto com os erros de paginação | `{"error":"dados_invalidos","campos":{"papel":"Use sindico, morador ou prestador."}}` |
  | 400 | `dados_invalidos` | `pagina` ou `por_pagina` fora do formato | `{"error":"dados_invalidos","campos":{"pagina":"Use um número inteiro a partir de 1."}}` (e/ou `por_pagina`: "Use um número de 1 a 100.") |
  | 405 | `method_not_allowed` | `POST`, `PUT`, `DELETE` ou `HEAD`. Traz `Allow: GET, OPTIONS` | `{"error":"method_not_allowed"}` |
  | 503 | `falha_consulta` | Supabase fora do ar ou sem resposta, erro do banco, ou API sem a configuração dele | `{"error":"falha_consulta","mensagem":"Não foi possível carregar agora. Tente de novo.","recuperavel":true}` |

- **Testes:** `test/condominios.test.mjs` (contrato) e `test/condominios-servico.test.mjs` (montagem da lista).

## GET /meu-perfil

O nome de quem está logado. A tela de encaminhamento o mostra antes de a pessoa assumir uma ocorrência.

- **Autenticação:** Bearer. A API consulta o banco com esse token, e a RLS só devolve o perfil da própria pessoa. A `service_role` não é usada.
- **Entrada:** nenhuma. Parâmetros na URL são ignorados.
- **Sucesso:** 200, igual para qualquer papel.

  ```json
  { "nome_completo": "Sérgio Síndico Vista" }
  ```

  Sem perfil cadastrado:

  ```json
  { "nome_completo": null }
  ```

  Só o nome: telefone e e-mail não vêm.
- **Conta bloqueada** (`banned_until` no futuro) **com um token ainda válido:** também recebe o próprio nome. Isso vem da política: `"perfis: ver o meu"` (`20261202164935_criar_perfis.sql:16`) só compara o id, e a restritiva de conta ativa vale para `vinculos` (`20261202170500_conta_ativa.sql:17-19`), não para `perfis`. É o dado da própria pessoa, e o encaminhamento já responde 404 para a conta bloqueada: ele lê a fila primeiro, e ela não tem linhas (`supabase/tests/38_responsavel_da_ocorrencia.test.sql:115`).
- **Erros:**

  | Status | Código | Quando | Corpo |
  | --- | --- | --- | --- |
  | 401 | `nao_autenticado` | sem `Authorization: Bearer`, com outro esquema ou com `Bearer` vazio | `{"error":"nao_autenticado","mensagem":"Entre na sua conta."}` |
  | 401 | `sessao_invalida` | token inválido ou expirado | `{"error":"sessao_invalida","mensagem":"Sua sessão expirou. Entre de novo."}` |
  | 405 | `method_not_allowed` | `POST`, `PUT`, `DELETE` ou `HEAD`. Traz `Allow: GET, OPTIONS` | `{"error":"method_not_allowed"}` |
  | 503 | `falha_consulta` | Supabase fora do ar ou sem resposta, erro do banco, ou API sem a configuração dele | `{"error":"falha_consulta","mensagem":"Não foi possível carregar agora. Tente de novo.","recuperavel":true}` |

- **Testes:** `test/perfil.test.mjs` (contrato) e `test/rotas.test.mjs` (405 e CORS). Quem lê qual perfil está em `supabase/tests/16_perfis.test.sql`.

## GET /condominios/{condominio_id}/pessoas-elegiveis

As pessoas elegíveis a responsável num condomínio, para o síndico escolher quem atende uma ocorrência. Elegível é quem tem pelo menos uma **área ativa** associada ao seu vínculo com esse condomínio (`vinculos_areas`), em qualquer papel (morador, síndico ou prestador) e mesmo com a conta bloqueada. A associação de área não muda o papel de acesso. A regra de elegibilidade está na função `pessoas_elegiveis` do banco ([README do banco](../supabase/README.md)); a API só repassa a consulta.

- **Autenticação:** Bearer. Sem ele, 401 `nao_autenticado`. Só o síndico do condomínio, com a conta ativa, consulta; a função do banco confere isso por dentro.
- **Entrada:**

  | Parâmetro | Onde | Tipo e limites | Obrigatório |
  | --- | --- | --- | --- |
  | `condominio_id` | caminho | inteiro de 1 a 999999999, sem zero à esquerda | sim |
  | `busca` | URL | parte do nome, de 1 a 80 caracteres depois de tirar os espaços das pontas; não diferencia maiúsculas, e `%` e `_` valem como texto | não |
  | `area_id` | URL | id de uma área, de 1 a 999999999: traz **só** quem atende essa área | não; não combina com `area_primeiro` |
  | `area_primeiro` | URL | id de uma área, de 1 a 999999999: traz **todos** os elegíveis, com quem atende essa área na frente | não; não combina com `area_id` |
  | `pagina`, `por_pagina` | URL | ver "Paginação" | não |

- **Ordem das conferências:** token e, em seguida, `condominio_id`, `busca`, `area_id` e `area_primeiro`, e paginação (todos os campos inválidos aparecem juntos em `campos`, nessa ordem); por último, o banco. O condomínio de que a pessoa não é síndico e o que não existe respondem igual: 403.
- **Sucesso:** 200

  ```json
  {
    "condominio_id": 1,
    "pagina": 1,
    "por_pagina": 20,
    "total": 2,
    "pessoas": [
      {
        "usuario_id": "00000000-0000-0000-0000-000000002402",
        "nome_completo": "Ana Eletricista",
        "papel": "prestador",
        "areas": [{ "id": 1, "nome": "Elétrica" }, { "id": 2, "nome": "Hidráulica" }],
        "telefone": "11 90000-2402"
      },
      {
        "usuario_id": "00000000-0000-0000-0000-000000002404",
        "nome_completo": "Carla Moradora",
        "papel": "morador",
        "areas": [{ "id": 7, "nome": "Jardinagem e áreas externas" }],
        "telefone": null
      }
    ]
  }
  ```

  - Em ordem de nome; com `area_primeiro`, quem atende a área vem antes, em ordem de nome, e depois os demais, em ordem de nome. `total` e a paginação vêm do banco, sobre essa ordem.
  - A resposta tem os mesmos campos com ou sem área. Uma área que não existe ou está inativa não é erro: com `area_id` a lista vem vazia, e com `area_primeiro` ninguém passa à frente.
  - `papel`: o papel de acesso da pessoa nesse condomínio: `sindico`, `morador` ou `prestador`.
  - `areas`: só as áreas ativas, em ordem de nome. Quem só tem áreas inativas não aparece. Quem não tem perfil (nome) também não.
  - `telefone`: o do perfil da pessoa, como texto, ou `null` quando não houver. É a **única** resposta da API que traz telefone, e só o síndico do condomínio a consulta (decisão do PO de 04/12, [decisão 0003](../docs/decisoes/0003-responsavel-por-area.md)). E-mail nunca vem.
  - Quem está com a conta bloqueada aparece (a elegibilidade não depende do login).
  - Sem ninguém elegível, ou com a busca sem resultado: `"pessoas": []` e `"total": 0`.
- **Erros:**

  | Status | Código | Quando | Corpo |
  | --- | --- | --- | --- |
  | 401 | `nao_autenticado` | sem `Authorization: Bearer`, com outro esquema ou com `Bearer` vazio | `{"error":"nao_autenticado","mensagem":"Entre na sua conta."}` |
  | 401 | `sessao_invalida` | token inválido ou expirado | `{"error":"sessao_invalida","mensagem":"Sua sessão expirou. Entre de novo."}` |
  | 400 | `dados_invalidos` | `condominio_id` fora do formato | `{"error":"dados_invalidos","campos":{"condominio_id":"Informe o condomínio."}}` |
  | 400 | `dados_invalidos` | `busca` vazia, só com espaços ou com mais de 80 caracteres | `{"error":"dados_invalidos","campos":{"busca":"Use de 1 a 80 caracteres."}}` |
  | 400 | `dados_invalidos` | `area_id` ou `area_primeiro` fora do formato | `{"error":"dados_invalidos","campos":{"area_id":"Informe a área."}}` (ou `area_primeiro`, com a mesma mensagem) |
  | 400 | `dados_invalidos` | `area_id` e `area_primeiro` juntos. Com `area_id` também fora do formato, os dois campos vêm | `{"error":"dados_invalidos","campos":{"area_primeiro":"Use area_id ou area_primeiro."}}` |
  | 400 | `dados_invalidos` | `pagina` ou `por_pagina` fora do formato | `{"error":"dados_invalidos","campos":{"pagina":"Use um número inteiro a partir de 1."}}` (e/ou `por_pagina`: "Use um número de 1 a 100.") |
  | 403 | `sem_acesso` | quem consulta não é síndico do condomínio (morador, prestador, outro condomínio ou condomínio inexistente) ou está com a conta bloqueada | `{"error":"sem_acesso","mensagem":"Sua conta não tem acesso a este condomínio."}` |
  | 405 | `method_not_allowed` | `POST`, `PUT`, `DELETE` ou `HEAD`. Traz `Allow: GET, OPTIONS` | `{"error":"method_not_allowed"}` |
  | 503 | `falha_consulta` | Supabase fora do ar ou sem resposta, erro do banco que não é a recusa acima, ou API sem a configuração dele | `{"error":"falha_consulta","mensagem":"Não foi possível carregar agora. Tente de novo.","recuperavel":true}` |

- **Banco:** `supabase/tests/24_pessoas_elegiveis.test.sql` confere a regra (síndico do condomínio e conta ativa, 42501 nos outros casos, áreas ativas, busca, ordem, telefone do perfil ou nulo), e `39_pessoas_elegiveis_area.test.sql`, o filtro e a ordem por área. A API chama `GET /rest/v1/rpc/pessoas_elegiveis` com `p_condominio_id`, `p_busca`, `p_area_id`, `p_area_primeiro`, `order=atende_area.desc,nome_completo.asc,usuario_id.asc`, `limit` e `offset`; o 42501 do banco vira o 403. A coluna `atende_area` serve só à ordem e não sai na resposta.
- **Testes:** `test/condominios-pessoas-elegiveis.test.mjs` (contrato), `test/condominios-servico.test.mjs` (montagem da lista, `validarBusca` e a tradução do 42501) e `test/rotas.test.mjs` (405 e CORS).

## Responsáveis por área e condomínio (ORB-57)

Quem **é** o responsável de cada área num condomínio. É diferente de quem **pode** sê-lo (`pessoas-elegiveis`, ORB-60): o síndico escolhe, entre os elegíveis para aquela área, uma pessoa por área. A regra, o histórico e a concorrência estão na função do banco e na [decisão 0003](../docs/decisoes/0003-responsavel-por-area.md); a API só valida o pedido e repassa.

| Rota | O que faz |
| --- | --- |
| `GET /condominios/{condominio_id}/responsaveis` | Cada área ativa com o responsável vigente, ou `null`. |
| `PUT /condominios/{condominio_id}/areas/{area_id}/responsavel` | Associa o responsável de uma área sem ninguém, ou substitui o atual. |
| `DELETE /condominios/{condominio_id}/areas/{area_id}/responsavel?designacao_id=` | Desassocia o responsável atual; a área fica sem responsável. |

- **Autenticação:** Bearer nas três. Sem ele, 401 `nao_autenticado`. Só o síndico do condomínio, com a conta ativa, consulta e altera; a função do banco confere isso por dentro.
- **Sem histórico na API.** Substituir e desassociar fecham a designação e guardam quem fez e quando, mas o histórico só existe no banco: nenhuma rota o devolve.
- **Nunca vêm telefone nem e-mail** em nenhuma resposta destas três rotas. O telefone só sai em `GET /condominios/{id}/pessoas-elegiveis`; e-mail não sai em rota nenhuma.

### `GET /condominios/{condominio_id}/responsaveis`

- **Entrada:** `condominio_id` no caminho (inteiro de 1 a 999999999, sem zero à esquerda). Não pagina: devolve todas as áreas ativas e ignora `pagina` e `por_pagina`.
- **Sucesso:** 200

  ```json
  {
    "condominio_id": 1,
    "areas": [
      {
        "area": { "id": 1, "nome": "Elétrica", "slug": "eletrica" },
        "responsavel": {
          "designacao_id": 7,
          "usuario_id": "00000000-0000-0000-0000-0000000000a7",
          "nome_completo": "Paulo Prestador Vista",
          "papel": "prestador",
          "desde": "2026-12-02T20:00:00+00:00",
          "designado_por": { "id": "00000000-0000-0000-0000-0000000000a2", "nome_completo": "Sérgio Síndico Vista" }
        }
      },
      { "area": { "id": 2, "nome": "Hidráulica", "slug": "hidraulica" }, "responsavel": null }
    ]
  }
  ```

  - Só as **áreas ativas**, em ordem de nome (como o `GET /areas`). A área inativa fica de fora, mesmo com responsável: a designação continua no banco e volta à lista se a área for reativada.
  - `responsavel: null` é "esta área não tem responsável configurado". O front mostra isso, em vez de supor alguém.
  - `designacao_id` é a versão que o `PUT` e o `DELETE` pedem de volta.
  - `papel`: o papel de acesso da pessoa nesse condomínio (`sindico`, `morador` ou `prestador`). Ser responsável não muda o acesso de ninguém.
  - A lista mostra a designação aberta **como está no banco**: quem perdeu o perfil continua responsável, com `nome_completo: null`, para o síndico poder trocá-lo. Quem designou pode vir como `designado_por: null` (conta apagada) ou com `nome_completo: null`.
  - Quem perde a área no vínculo deixa de ser responsável (o banco fecha a designação) e a área volta a `responsavel: null`. Recuperar a área não traz a designação de volta.
  - Sem nenhuma área ativa: `"areas": []`.

### `PUT /condominios/{condominio_id}/areas/{area_id}/responsavel`

- **Entrada:** `condominio_id` e `area_id` no caminho (inteiros de 1 a 999999999, sem zero à esquerda) e um corpo JSON de até 16 KB (16384 bytes), com `Content-Type: application/json`:

  | Campo | Tipo e limites | Obrigatório |
  | --- | --- | --- |
  | `usuario_id` | uuid de quem passa a responder pela área (aceita maiúsculas) | sim |
  | `designacao_atual_id` | inteiro de 1 a 2147483647: o `designacao_id` que o cliente viu na lista; `null` explícito se a área estava sem responsável | sim: o campo ausente é 400 |

  Campos a mais são ignorados. Corpo `null`, lista ou texto conta como os dois campos ausentes. O `null` é explícito de propósito: quem esquece o campo não sobrescreve às cegas.
- **Ordem das conferências:** token, tipo e tamanho do corpo, JSON, depois `condominio_id`, `area_id`, `usuario_id` e `designacao_atual_id` (todos os inválidos aparecem juntos em `campos`, nessa ordem) e, por último, o banco. Com pedido inválido, o banco não é chamado.
- **Sucesso:** 200

  ```json
  {
    "condominio_id": 1,
    "area_id": 2,
    "responsavel": {
      "designacao_id": 9,
      "usuario_id": "00000000-0000-0000-0000-0000000000a1",
      "nome_completo": "Marina Moradora Vista",
      "papel": "morador",
      "desde": "2026-12-02T20:05:00+00:00",
      "designado_por": { "id": "00000000-0000-0000-0000-0000000000a2", "nome_completo": "Sérgio Síndico Vista" }
    },
    "alterado": true
  }
  ```

  - `alterado: true` quando gravou (associou ou substituiu: o `designacao_id` é novo e o anterior ficou no histórico).
  - **Repetir não é erro:** se a pessoa pedida já é a responsável vigente, a resposta é 200 com `alterado: false` e o mesmo `designacao_id`, sem gravar nada. O mesmo vale para repetir um pedido que acabou de dar certo.
- **Pessoa inelegível tem uma resposta só**, qualquer que seja o motivo (não tem a área no vínculo daquele condomínio, é de outro condomínio, não tem perfil ou não existe): 400 `dados_invalidos` em `campos.usuario_id`. Assim ninguém descobre quem existe em outro condomínio. A conta bloqueada pode ser escolhida: a designação não dá acesso.

### `DELETE /condominios/{condominio_id}/areas/{area_id}/responsavel?designacao_id=`

- **Entrada:** `condominio_id` e `area_id` no caminho (como no `PUT`) e `designacao_id` na URL (inteiro de 1 a 999999999, sem zero à esquerda): a designação que o cliente viu. Sem corpo.
- **Ordem das conferências:** token, `condominio_id`, `area_id` e `designacao_id` (juntos, nessa ordem) e o banco. Outros parâmetros da URL são ignorados.
- **Sucesso:** 200 `{ "condominio_id": 1, "area_id": 2, "responsavel": null, "alterado": true }`. Repetir a desassociação (a designação já foi desassociada, e a área continua sem responsável) devolve 200 com `alterado: false`. A área inativa pode ser desassociada: o ORB-54 só impede associações novas.

### Concorrência: o 409 `responsavel_alterado`

O `PUT` e o `DELETE` dizem qual designação o cliente viu. Se, desde então, outra pessoa mudou o responsável da área (ou duas sessões abriram a área ao mesmo tempo), o banco recusa com `23505` e a API responde **409 `{"error":"responsavel_alterado"}`, sem corpo além do código**. A API não relê a lista nem devolve o responsável atual: o front faz o `GET /condominios/{condominio_id}/responsaveis` de novo, mostra o que mudou e deixa o síndico decidir. Nada é sobrescrito em silêncio. A prova com duas sessões está em `docs/evidencias/2026-12-02-orb-57-corrida-de-duas-sessoes.txt`.

### Erros

| Status | Código | Quando | Corpo |
| --- | --- | --- | --- |
| 401 | `nao_autenticado` | sem `Authorization: Bearer`, com outro esquema ou com `Bearer` vazio | `{"error":"nao_autenticado","mensagem":"Entre na sua conta."}` |
| 401 | `sessao_invalida` | token inválido ou expirado | `{"error":"sessao_invalida","mensagem":"Sua sessão expirou. Entre de novo."}` |
| 415 | `tipo_nao_suportado` | `PUT` sem `Content-Type: application/json` | `{"error":"tipo_nao_suportado","mensagem":"Envie os dados em JSON."}` |
| 413 | `corpo_grande_demais` | `PUT` com corpo acima de 16 KB | `{"error":"corpo_grande_demais"}` |
| 400 | `json_invalido` | `PUT` com corpo que não é JSON, ou vazio | `{"error":"json_invalido","mensagem":"O corpo do pedido não é um JSON válido."}` |
| 400 | `dados_invalidos` | `condominio_id` fora do formato | `campos.condominio_id`: "Informe o condomínio." |
| 400 | `dados_invalidos` | `area_id` fora do formato | `campos.area_id`: "Informe a área." |
| 400 | `dados_invalidos` | `usuario_id` ausente ou que não é uuid (`PUT`) | `campos.usuario_id`: "Informe a pessoa responsável." |
| 400 | `dados_invalidos` | `designacao_atual_id` ausente, ou que não é inteiro positivo nem `null` (`PUT`) | `campos.designacao_atual_id`: "Informe a designação atual, ou null se a área estava sem responsável." |
| 400 | `dados_invalidos` | `designacao_id` ausente ou fora do formato (`DELETE`) | `campos.designacao_id`: "Informe a designação." |
| 400 | `dados_invalidos` | pessoa inelegível para a área, qualquer motivo (`PUT`) | `campos.usuario_id`: "Escolha uma pessoa elegível para esta área." |
| 400 | `dados_invalidos` | a área está inativa (`PUT`) | `campos.area_id`: "Esta área está inativa e não aceita responsável." |
| 403 | `sem_acesso` | não é síndico do condomínio (morador, prestador, síndico de outro condomínio ou condomínio inexistente) ou a conta está bloqueada | `{"error":"sem_acesso","mensagem":"Sua conta não tem acesso a este condomínio."}` |
| 404 | `nao_encontrada` | a área não existe, ou a designação não é daquela área e daquele condomínio (`PUT` e `DELETE`) | `{"error":"nao_encontrada","mensagem":"Área ou designação não encontrada."}` |
| 405 | `method_not_allowed` | método fora do que a rota aceita. Traz `Allow: GET, OPTIONS` (lista) ou `Allow: PUT, DELETE, OPTIONS` (área) | `{"error":"method_not_allowed"}` |
| 409 | `responsavel_alterado` | o responsável da área mudou desde o que o cliente viu, ou duas sessões abriram a área juntas (`PUT` e `DELETE`) | `{"error":"responsavel_alterado"}` |
| 503 | `falha_consulta` | (`GET`) Supabase fora do ar ou sem resposta, erro do banco que não é a recusa acima, ou API sem a configuração dele | `{"error":"falha_consulta","mensagem":"Não foi possível carregar agora. Tente de novo.","recuperavel":true}` |
| 503 | `falha_gravacao` | (`PUT` e `DELETE`) o mesmo, na gravação, ou sucesso do banco sem a linha esperada | `{"error":"falha_gravacao","mensagem":"Não foi possível salvar agora. Tente de novo.","recuperavel":true}` |

Do erro do banco ao HTTP (o código vem da função do banco, no `PUT` e no `DELETE`):

| Banco | Quando | HTTP | `error` |
| --- | --- | --- | --- |
| `42501` | não é síndico do condomínio, conta bloqueada ou condomínio inexistente | 403 | `sem_acesso` |
| `P0002` | área ou designação inexistente | 404 | `nao_encontrada` |
| `22023` | pessoa inelegível, qualquer motivo | 400 | `dados_invalidos` (`campos.usuario_id`) |
| `23514` | área inativa (só no `PUT`) | 400 | `dados_invalidos` (`campos.area_id`) |
| `23505` | o responsável mudou, ou duas sessões abriram a área juntas | 409 | `responsavel_alterado` |
| outro | erro desconhecido do banco | 503 | `falha_gravacao` (`falha_consulta` no `GET`) |

- **Banco:** `supabase/tests/25` a `31` conferem as regras: histórico imutável, um aberto por área e condomínio, elegibilidade por área, substituir, desassociar e repetir, conflito de versão, perda da área, área inativa, a listagem e o seed. A API chama `GET /rest/v1/rpc/listar_responsaveis?p_condominio_id=` e `POST /rest/v1/rpc/definir_responsavel` e `desassociar_responsavel`; o 42501 do `GET` vira o 403.
- **Testes:** `test/condominios-responsaveis.test.mjs` (`GET`), `test/condominios-responsavel-da-area.test.mjs` (`PUT` e `DELETE`), `test/condominios-servico.test.mjs` (montagem, validadores e tradução dos erros) e `test/rotas.test.mjs` (405 e CORS).

## Encaminhamento da ocorrência (ORB-116)

Quem responde por uma ocorrência. O síndico assume ou delega; é diferente do [responsável da área](#responsáveis-por-área-e-condomínio-orb-57), que é só configuração. As regras e o porquê estão nas funções do banco e na [decisão 0004](../docs/decisoes/0004-encaminhamento-da-ocorrencia.md); a API só valida o pedido e repassa.

| Rota | O que faz |
| --- | --- |
| `GET /ocorrencias/{numero}/encaminhamento` | O status, a classificação, o responsável atual e quem encaminhou. |
| `PUT /ocorrencias/{numero}/encaminhamento` | Assume ou delega. |

- **Autenticação:** Bearer nas duas. Sem ele, 401 `nao_autenticado`. Só o síndico do condomínio da ocorrência, com a conta ativa.
- **Entrada:** o `{numero}` no caminho, no formato que o banco gera (o mesmo da [sugestão de categoria](#post-ocorrenciasnumerosugestao-categoria)).
- **Quem não enxerga a ocorrência recebe 404**, igual a um número que não existe. Quem enxerga e não é síndico (o morador que registrou) recebe 403. A conta bloqueada não enxerga a ocorrência e recebe 404.
- **Resposta:** sem `condominio_id`.

### `GET /ocorrencias/{numero}/encaminhamento`

- **Sucesso:** 200

  ```json
  {
    "numero": "AC-0042",
    "status": "em_andamento",
    "classificacao": {
      "estado": "confirmada",
      "sugestao": { "slug": "eletrica", "nome": "Elétrica e iluminação", "motivo": "Lâmpada apagada no hall." },
      "categoria": { "slug": "eletrica", "nome": "Elétrica e iluminação" }
    },
    "responsavel": { "usuario_id": "00000000-0000-0000-0000-0000000000a7", "nome_completo": "Paulo Prestador Vista" },
    "encaminhamento": {
      "autor": { "usuario_id": "00000000-0000-0000-0000-0000000000a2", "nome_completo": "Sérgio Síndico Vista" },
      "criado_em": "2026-12-07T06:20:53.831+00:00"
    }
  }
  ```

  - `classificacao`: o mesmo objeto das rotas de [classificação de categoria](#classificação-de-categoria-orb-87).
  - Sem encaminhamento: `"responsavel": null` e `"encaminhamento": null`, qualquer que seja o `status`.
  - `nome_completo` é `null` quando a pessoa ficou sem perfil. `autor` é `null` quando a conta de quem encaminhou foi apagada.
  - Nunca vêm telefone nem e-mail.

### `PUT /ocorrencias/{numero}/encaminhamento`

- **Entrada:** corpo JSON de até 16 KB (16384 bytes), com `Content-Type: application/json`:

  ```json
  { "acao": "assumir" }
  { "acao": "delegar", "usuario_id": "00000000-0000-0000-0000-0000000000a7" }
  ```

  | Campo | Tipo e limites | Obrigatório |
  | --- | --- | --- |
  | `acao` | `assumir` ou `delegar` | sim |
  | `usuario_id` | uuid de quem passa a responder (aceita maiúsculas) | sim em `delegar`; em `assumir` não pode vir, nem como `null` |

  Outros campos são ignorados. O autor é sempre o do token, e em `assumir` ele também é o responsável.
- **Ordem das conferências:** token, tipo e tamanho do corpo, JSON, número, `acao` e depois `usuario_id`, a leitura da ocorrência, o papel e, por último, a gravação pelo banco. Com número ou corpo inválido, o banco não é chamado.
- **Quem pode receber:** em `delegar`, quem tem vínculo com o condomínio, perfil e ao menos uma área ativa nele, de qualquer área e mesmo com a conta bloqueada (a regra de `pessoas-elegiveis`). `assumir` não exige área.
- **Sucesso:** 200, o objeto do `GET` mais `alterado`.
  - `alterado: true`: gravou o encaminhamento, e o `status` passa a `em_andamento`.
  - **Repetir não é erro:** se a pessoa pedida já responde pela ocorrência, a resposta é 200 com `alterado: false`, sem gravar nada, mesmo com a ocorrência já resolvida.
- **Conflito:** se a ocorrência já tem outro responsável, ou está resolvida, a resposta é **409 `{"error":"responsavel_alterado"}`**, sem corpo além do código. A API não relê o estado: o front faz o `GET` de novo. Não há troca de responsável. A prova com duas sessões está em `docs/evidencias/2026-12-07-orb-116-corrida-encaminhamento.txt`.

### Erros

| Status | Código | Quando | Corpo |
| --- | --- | --- | --- |
| 401 | `nao_autenticado` | sem `Authorization: Bearer`, com outro esquema ou com `Bearer` vazio | `{"error":"nao_autenticado","mensagem":"Entre na sua conta."}` |
| 401 | `sessao_invalida` | token inválido ou expirado | `{"error":"sessao_invalida","mensagem":"Sua sessão expirou. Entre de novo."}` |
| 415 | `tipo_nao_suportado` | `PUT` sem `Content-Type: application/json` | `{"error":"tipo_nao_suportado","mensagem":"Envie os dados em JSON."}` |
| 413 | `corpo_grande_demais` | `PUT` com corpo acima de 16 KB | `{"error":"corpo_grande_demais"}` |
| 400 | `json_invalido` | `PUT` com corpo que não é JSON, ou vazio | `{"error":"json_invalido","mensagem":"O corpo do pedido não é um JSON válido."}` |
| 400 | `dados_invalidos` | `acao` ausente ou desconhecida (`PUT`) | `campos.acao`: "Use assumir ou delegar." |
| 400 | `dados_invalidos` | `delegar` sem `usuario_id`, ou com um que não é uuid | `campos.usuario_id`: "Informe a pessoa responsável." |
| 400 | `dados_invalidos` | `assumir` com `usuario_id` no corpo | `campos.usuario_id`: "Não informe a pessoa ao assumir." |
| 400 | `dados_invalidos` | pessoa inelegível, qualquer motivo | `campos.usuario_id`: "Escolha uma pessoa elegível neste condomínio." |
| 403 | `sem_acesso` | enxerga a ocorrência, mas não é síndico do condomínio; ou o banco recusou a gravação (conta bloqueada depois da leitura) | `{"error":"sem_acesso","mensagem":"Sua conta não tem acesso a este condomínio."}` |
| 404 | `nao_encontrada` | número fora do formato, que não existe ou que a pessoa não enxerga | `{"error":"nao_encontrada","mensagem":"Ocorrência não encontrada."}` |
| 405 | `method_not_allowed` | método diferente de `GET`, `PUT` e `OPTIONS`. Traz `Allow: GET, PUT, OPTIONS` | `{"error":"method_not_allowed"}` |
| 409 | `responsavel_alterado` | outro responsável, ou ocorrência resolvida (`PUT`) | `{"error":"responsavel_alterado"}` |
| 503 | `falha_consulta` | Supabase fora do ar ou sem resposta, erro do banco ou API sem a configuração dele, em qualquer leitura (`GET` e `PUT`) | `{"error":"falha_consulta","mensagem":"Não foi possível carregar agora. Tente de novo.","recuperavel":true}` |
| 503 | `falha_gravacao` | o mesmo na gravação do `PUT`, ou sucesso do banco sem a linha esperada | `{"error":"falha_gravacao","mensagem":"Não foi possível salvar agora. Tente de novo.","recuperavel":true}` |

Do erro do banco na gravação ao HTTP:

| Banco | Quando | HTTP | `error` |
| --- | --- | --- | --- |
| `23505` | outro responsável, ou ocorrência resolvida | 409 | `responsavel_alterado` |
| `22023` | pessoa inelegível | 400 | `dados_invalidos` (`campos.usuario_id`) |
| `42501` | não é síndico do condomínio ou conta bloqueada | 403 | `sem_acesso` |
| `P0002` | ocorrência inexistente | 404 | `nao_encontrada` |
| outro | erro desconhecido do banco | 503 | `falha_gravacao` |

- **Banco:** `supabase/tests/36` a `38` conferem o histórico imutável, quem encaminha, o reenvio, o conflito, a elegibilidade e quem enxerga o responsável. A API lê `fila_ocorrencias` e `vinculos`, chama `GET /rest/v1/rpc/encaminhamento_da_ocorrencia?p_id=` e grava por `POST /rest/v1/rpc/encaminhar_ocorrencia` (`p_usuario_id` nulo em `assumir`).
- **Testes:** `test/ocorrencias-encaminhamento.test.mjs` (contrato), `test/ocorrencias-encaminhamento-servico.test.mjs` (regras do serviço) e `test/rotas.test.mjs` (401, 405 e CORS).

## POST /ocorrencias/{numero}/conclusao

Conclui a ocorrência com uma nota do que foi feito (ORB-133). Grava o status `resolvida` e o evento de conclusão no histórico juntos, com o autor tirado do token e a data do servidor. As regras e o porquê estão na função `concluir_ocorrencia` do banco e na [decisão 0004](../docs/decisoes/0004-encaminhamento-da-ocorrencia.md); a API só valida a nota e repassa.

- **Autenticação:** Bearer. Sem ele, 401 `nao_autenticado`.
- **Quem conclui:** o síndico do condomínio da ocorrência, ou o responsável atual (o do último [encaminhamento](#encaminhamento-da-ocorrência-orb-116)) com vínculo no condomínio, os dois com a conta ativa. O síndico pode concluir uma ocorrência `registrada`, sem encaminhamento, e a de um responsável que perdeu o vínculo, em seu próprio nome.
- **A API não lê a ocorrência antes:** o responsável prestador não a enxerga pela RLS. Quem decide é o banco, numa chamada só, e a resposta diz:
  - 403 `sem_acesso` para quem enxerga a ocorrência (o morador que a registrou), mas não é síndico nem o responsável;
  - 404 `nao_encontrada` para qualquer outro caso, igual a um número que não existe: outro condomínio, prestador ou morador sem atribuição, responsável sem vínculo, conta bloqueada. Assim o número não vaza entre condomínios.
- **Entrada:** o `{numero}` no caminho, no formato que o banco gera (o mesmo do [detalhe](#get-ocorrenciasnumero)), e o corpo:

  ```json
  { "nota": "Lâmpada do hall trocada." }
  ```

  | Campo | Tipo e limites |
  | --- | --- |
  | `nota` | texto obrigatório, de 1 a 1000 caracteres depois de tirar os espaços e as quebras de linha das pontas, que não são gravados. Cada caractere conta um, inclusive um emoji. |

  Outros campos do corpo são ignorados: o autor vem sempre do token.
- **Ordem das conferências:** token, tipo e tamanho do corpo, JSON, número, `nota` e, por último, o banco, numa chamada só: o acesso (404 ou 403), a nota de novo (a mesma regra da API), a trava da ocorrência (`FOR UPDATE`) e o conflito com uma conclusão que já existe (409 ou `alterado: false`). Número fora do formato e nota inválida respondem sem chamar o banco. A API não lê a ocorrência antes: o acesso é decidido no banco.
- **Sucesso:** 200

  ```json
  {
    "numero": "AC-0042",
    "status": "resolvida",
    "conclusao": {
      "nota": "Lâmpada do hall trocada.",
      "autor": { "usuario_id": "00000000-0000-0000-0000-0000000000a2", "nome_completo": "Sérgio Síndico Vista" },
      "criado_em": "2026-12-08T19:00:53.425311+00:00"
    },
    "historico": [
      { "tipo": "registro", "autor": { "usuario_id": "00000000-0000-0000-0000-0000000000a1", "nome_completo": "Marina Moradora Vista" }, "criado_em": "2026-12-08T10:02:11.004519+00:00" },
      { "tipo": "conclusao", "autor": { "usuario_id": "00000000-0000-0000-0000-0000000000a2", "nome_completo": "Sérgio Síndico Vista" }, "nota": "Lâmpada do hall trocada.", "criado_em": "2026-12-08T19:00:53.425311+00:00" }
    ],
    "alterado": true
  }
  ```

  - `conclusao` e `historico`: no mesmo formato do [detalhe](#get-ocorrenciasnumero), para a tela não precisar de outro `GET`.
  - `historico` vem `null` quando quem concluiu não é síndico (o responsável), porque o histórico mostra o nome de quem registrou e só o síndico o vê.
  - **Repetir não é erro:** a mesma pessoa com a mesma nota (depois de tirar os espaços das pontas) recebe 200 com `alterado: false` e a conclusão que já estava gravada, sem gravar nada.
- **Conflito:** se a ocorrência já foi concluída por outra pessoa ou com outra nota, ou já está resolvida sem conclusão (as antigas), a resposta é **409 `{"error":"ocorrencia_concluida"}`**, sem corpo além do código. A API não relê o estado: o front faz o `GET` do detalhe de novo. Há uma conclusão só por ocorrência, garantida também por um índice único no banco. A prova com duas sessões está em `docs/evidencias/2026-12-08-orb-133-corrida-conclusao.txt`.
- **Falha:** a ocorrência fica como estava. O front mantém a nota no campo para tentar de novo.

### Erros

| Status | Código | Quando | Corpo |
| --- | --- | --- | --- |
| 401 | `nao_autenticado` | sem `Authorization: Bearer`, com outro esquema ou com `Bearer` vazio | `{"error":"nao_autenticado","mensagem":"Entre na sua conta."}` |
| 401 | `sessao_invalida` | token inválido ou expirado | `{"error":"sessao_invalida","mensagem":"Sua sessão expirou. Entre de novo."}` |
| 415 | `tipo_nao_suportado` | sem `Content-Type: application/json` | `{"error":"tipo_nao_suportado","mensagem":"Envie os dados em JSON."}` |
| 413 | `corpo_grande_demais` | corpo acima de 16 KB | `{"error":"corpo_grande_demais"}` |
| 400 | `json_invalido` | corpo que não é JSON, ou vazio | `{"error":"json_invalido","mensagem":"O corpo do pedido não é um JSON válido."}` |
| 400 | `dados_invalidos` | `nota` ausente, que não é texto, vazia ou só com espaços | `campos.nota`: "Descreva o que foi feito." |
| 400 | `dados_invalidos` | `nota` com mais de 1000 caracteres | `campos.nota`: "Use no máximo 1000 caracteres." |
| 403 | `sem_acesso` | enxerga a ocorrência (registrou como morador), mas não é síndico nem o responsável | `{"error":"sem_acesso","mensagem":"Sua conta não tem acesso a este condomínio."}` |
| 404 | `nao_encontrada` | número fora do formato, que não existe, ou qualquer outro caso de quem não pode concluir | `{"error":"nao_encontrada","mensagem":"Ocorrência não encontrada."}` |
| 405 | `method_not_allowed` | método diferente de `POST` e `OPTIONS`. Traz `Allow: POST, OPTIONS` | `{"error":"method_not_allowed"}` |
| 409 | `ocorrencia_concluida` | já concluída por outra pessoa ou com outra nota, ou resolvida sem conclusão | `{"error":"ocorrencia_concluida"}` |
| 503 | `falha_gravacao` | Supabase fora do ar ou sem resposta, erro desconhecido do banco, API sem a configuração dele, ou sucesso do banco sem a linha esperada | `{"error":"falha_gravacao","mensagem":"Não foi possível salvar agora. Tente de novo.","recuperavel":true}` |

Do erro do banco ao HTTP:

| Banco | Quando | HTTP | `error` |
| --- | --- | --- | --- |
| `P0002` | ocorrência inexistente, ou a pessoa não pode concluir nem a enxerga | 404 | `nao_encontrada` |
| `42501` | quem registrou e enxerga, sem ser síndico nem o responsável | 403 | `sem_acesso` |
| `22023` | nota vazia ou longa demais (a mesma regra da API) | 400 | `dados_invalidos` (`campos.nota`) |
| `23505` | já concluída, ou resolvida sem conclusão | 409 | `ocorrencia_concluida` |
| outro | erro desconhecido do banco | 503 | `falha_gravacao` |

- **Banco:** `supabase/tests/42` a `44` conferem a conclusão no histórico (campos por tipo, uma por ocorrência, nota imutável), quem conclui e quem não, a nota, o reenvio, o conflito e o histórico. A API grava por `POST /rest/v1/rpc/concluir_ocorrencia` (`p_numero` e `p_nota`, já sem os espaços das pontas).
- **Testes:** `test/ocorrencias-conclusao.test.mjs` (contrato), `test/ocorrencias-conclusao-servico.test.mjs` (regras do serviço) e `test/rotas.test.mjs` (401, 405 e CORS).

## Agrupamento de relatos (ORB-91)

Sugestões de agrupar relatos parecidos num incidente, e a confirmação ou a rejeição do síndico (ORB-90). A sugestão vem da IA, pelo `analisar` (PR 2 do ORB-91), e o banco a grava pela `registrar_sugestao_agrupamento`. As regras e o porquê estão nas funções do banco (`supabase/README.md`, "Agrupamento de relatos (ORB-91)").

Todas as rotas usam Bearer e são só do síndico do condomínio. A API não lê nada antes: cada rota faz um pedido só ao banco, e a função confere o vínculo de síndico e a conta ativa.

Erros comuns:
- 401 `nao_autenticado` / `sessao_invalida`;
- 400 `dados_invalidos`, com `campos`;
- 403 `sem_acesso`: não é síndico do condomínio (inclui morador, prestador, conta bloqueada e condomínio inexistente);
- 404 `nao_encontrada`, com a mensagem "Sugestão não encontrada.": a sugestão não existe ou é de outro condomínio;
- 503 `falha_consulta` nas leituras e no `analisar`, e `falha_gravacao` na confirmação e na rejeição, como no encaminhamento e na conclusão.

Formato de cada relato: `{ numero, local, resumo, status, criado_em }`, em ordem de `criado_em` crescente.

```json
{ "numero": "AC-0360", "local": "Garagem, subsolo 1, rampa de acesso", "resumo": "Água entrando pela rampa da garagem depois da chuva.", "status": "registrada", "criado_em": "2026-12-08T12:22:15.423708+00:00" }
```

- `resumo`: os primeiros 120 caracteres da descrição, como na fila.
- `status`: o atual. Na sugestão pendente aparecem apenas relatos abertos e fora de incidente. Com menos de dois, ela não é oferecida. O motivo usa o conjunto atual (inclusive nas sugestões antigas); o incidente confirmado conserva os vínculos e o motivo da última revisão aceita.

### Erros

| Status | Código | Quando | Corpo |
| --- | --- | --- | --- |
| 401 | `nao_autenticado` | sem `Authorization: Bearer`, com outro esquema ou com `Bearer` vazio | `{"error":"nao_autenticado","mensagem":"Entre na sua conta."}` |
| 401 | `sessao_invalida` | token inválido ou expirado | `{"error":"sessao_invalida","mensagem":"Sua sessão expirou. Entre de novo."}` |
| 415 | `tipo_nao_suportado` | confirmação e rejeição sem `Content-Type: application/json` | `{"error":"tipo_nao_suportado","mensagem":"Envie os dados em JSON."}` |
| 413 | `corpo_grande_demais` | confirmação e rejeição com corpo acima de 16 KB | `{"error":"corpo_grande_demais"}` |
| 400 | `json_invalido` | confirmação e rejeição com corpo que não é JSON, ou vazio | `{"error":"json_invalido","mensagem":"O corpo do pedido não é um JSON válido."}` |
| 400 | `dados_invalidos` | `condominio_id` fora do formato (inteiro de 1 a 999999999, sem zero à esquerda) | `{"error":"dados_invalidos","campos":{"condominio_id":"Informe o condomínio."}}` |
| 400 | `dados_invalidos` | `base` ausente, vazia ou fora do formato (32 caracteres hexadecimais em minúsculas) | `{"error":"dados_invalidos","campos":{"base":"Informe a base da sugestão."}}` |
| 403 | `sem_acesso` | não é síndico do condomínio (inclui morador, prestador, conta bloqueada e condomínio inexistente) | `{"error":"sem_acesso","mensagem":"Sua conta não tem acesso a este condomínio."}` |
| 404 | `nao_encontrada` | a sugestão não existe, é de outro condomínio ou tem o `sugestao_id` fora do formato | `{"error":"nao_encontrada","mensagem":"Sugestão não encontrada."}` |
| 405 | `method_not_allowed` | método que a rota não aceita. Traz `Allow` com os métodos dela e `OPTIONS` | `{"error":"method_not_allowed"}` |
| 409 | `sugestao_alterada` | confirmação ou rejeição com a base diferente, ou de uma sugestão já decidida de outro jeito | `{"error":"sugestao_alterada"}` |
| 503 | `falha_consulta` | leituras e `analisar`: Supabase fora do ar ou sem resposta, erro desconhecido do banco, ou API sem a configuração dele | `{"error":"falha_consulta","mensagem":"Não foi possível carregar agora. Tente de novo.","recuperavel":true}` |
| 503 | `falha_gravacao` | confirmação e rejeição: Supabase fora do ar ou sem resposta, erro desconhecido do banco, API sem a configuração dele, ou sucesso do banco sem a linha esperada | `{"error":"falha_gravacao","mensagem":"Não foi possível salvar agora. Tente de novo.","recuperavel":true}` |

Do erro do banco ao HTTP: `42501` vira 403 `sem_acesso`; `P0002`, 404 `nao_encontrada`; `22023`, 400 `dados_invalidos` (`campos.base`); `23505`, 409 `sugestao_alterada`; outro código, 503 `falha_consulta` nas leituras e `falha_gravacao` na confirmação e na rejeição.

### GET /condominios/{condominio_id}/sugestoes-agrupamento

As sugestões pendentes, das mais recentes para as mais antigas, no máximo 20. Sem paginação: `pagina` e `por_pagina` são ignorados.

- **Ordem das conferências:** token, `condominio_id` e, por último, o banco.
- **Sucesso:** 200

  ```json
  {
    "condominio_id": 1,
    "sugestoes": [
      {
        "id": 1,
        "titulo": "Alagamento na garagem",
        "motivo": "Três relatos de água no subsolo 1 da garagem nas últimas horas.",
        "base": "c2c6befa96add76c57e0b67a2a4f387e",
        "criado_em": "2026-12-08T19:22:15.423708+00:00",
        "relatos": [
          { "numero": "AC-0360", "local": "Garagem, subsolo 1, rampa de acesso", "resumo": "Água entrando pela rampa da garagem depois da chuva.", "status": "registrada", "criado_em": "2026-12-08T12:22:15.423708+00:00" },
          { "numero": "AC-0361", "local": "Garagem, subsolo 1, vaga 12", "resumo": "Alagamento perto da vaga 12.", "status": "registrada", "criado_em": "2026-12-08T16:22:15.423708+00:00" }
        ]
      }
    ]
  }
  ```

  - `base`: o retrato do conjunto naquele momento (cada relato, o status, o vínculo a incidente e o texto com os complementos). Muda se um relato for resolvido, agrupado, editado ou complementado, ou se a sugestão crescer. A confirmação e a rejeição levam a `base` que a tela mostrou.
  - Sem pendentes, `sugestoes` vem `[]`.

### POST /condominios/{condominio_id}/sugestoes-agrupamento/analisar

O front chama depois de carregar a fila, sem bloquear a lista. Responde sempre 200 com `{ analisada: true|false, sugestoes }`, no formato da rota 1. Se o relato novo tiver relação com uma sugestão pendente, ela cresce e a base muda.

- **Entrada:** só o caminho. O corpo, se vier, é ignorado.
- **Ordem das conferências:** token, `condominio_id` e, por último, o banco: os candidatos, a IA, a gravação do grupo e as pendentes.
- **Candidatos:** os relatos do condomínio abertos (`registrada` ou `em_andamento`), das últimas 48 h e fora de incidente, os 10 mais recentes. Um candidato só conta como reservado se a sugestão ainda tiver pelo menos dois relatos abertos e fora de incidente. Se restar apenas um, ele pode formar outro grupo numa análise futura; resolver o outro relato não dispara a IA por si só.
- **Quando a IA é chamada:** só com a IA configurada, pelo menos 2 candidatos, pelo menos 1 fora de sugestão pendente e algum relato novo desde a última análise do condomínio. Relato novo é um protocolo que não estava entre os candidatos da última análise: a mesma lista em outra ordem não é novidade, e um relato que sai da lista (resolvido, ou passou das 48 horas) também não chama a IA. Três relatos registrados antes de o síndico abrir a fila viram uma chamada só. Duas análises ao mesmo tempo no mesmo condomínio também viram uma: a segunda responde com as pendentes, sem esperar a primeira.
- **O que a IA faz:** escolhe no máximo um grupo, só entre os candidatos, com título e motivo. O grupo precisa ter pelo menos 1 relato fora de sugestão pendente; um grupo só com relatos que já estão numa pendente conta como sem grupo. Se o grupo tocar uma sugestão pendente, ela cresce, e a base muda. O banco não grava o grupo que toca duas pendentes, nem um grupo exatamente igual ao de uma sugestão já rejeitada no condomínio. Com um relato a mais, ou só com uma parte do grupo rejeitado, a sugestão pode aparecer.
- **Nova tentativa:** quando a IA devolve um grupo só de relatos pendentes, ou o banco não grava o grupo (rejeitado, ou tocando duas pendentes), a análise ainda não conta. A próxima abertura, com os mesmos candidatos, chama a IA mais uma vez. Se a resposta de novo não servir, a análise conta, e a IA só volta com um relato novo. Os outros casos contam na primeira vez: grupo gravado, sem mudança, sem grupo, `23505` e `22023`.
- **`analisada`:** `true` quando a IA respondeu nesta chamada, com grupo ou sem, mesmo que o banco não tenha gravado nada. `false` quando a IA está desligada, não houve o que analisar, não houve relato novo, outra análise do condomínio estava em andamento, ou a IA falhou (timeout de 10 s, 429, outro erro ou resposta fora do formato). **Falha da IA nunca vira erro:** responde 200 com as pendentes, não grava nada, e a próxima abertura tenta de novo.
- **Sucesso:** 200

  ```json
  { "analisada": true, "sugestoes": [] }
  ```

  - `sugestoes`: as pendentes depois da análise, no formato da rota 1.
- **Erros:** os comuns (401, 400 do `condominio_id`, 403 e 503 `falha_consulta`). O 403 e o 503 vêm do banco, nunca da IA.

### POST /condominios/{condominio_id}/sugestoes-agrupamento/{sugestao_id}/confirmacao

Confirma a sugestão: nasce o incidente com os relatos, que mantêm os números originais. O autor vem do token e a data, do servidor.

- **Entrada:** o corpo `{ "base": "c2c6befa96add76c57e0b67a2a4f387e" }`, com a `base` que a sugestão trouxe.
- **Ordem das conferências:** token, tipo e tamanho do corpo, JSON, `condominio_id`, `sugestao_id`, `base` e, por último, o banco, numa chamada só: o síndico, a sugestão do condomínio, a trava da sugestão e depois dos relatos (`FOR UPDATE`, em ordem de id) e a base atual. `sugestao_id` fora do formato e `base` inválida respondem sem chamar o banco.
- **Sucesso:** 200

  ```json
  {
    "alterado": true,
    "incidente": {
      "id": 1,
      "titulo": "Alagamento na garagem",
      "motivo": "Três relatos de água no subsolo 1 da garagem nas últimas horas.",
      "criado_em": "2026-12-08T21:23:21.093652+00:00",
      "relatos": [
        { "numero": "AC-0360", "local": "Garagem, subsolo 1, rampa de acesso", "resumo": "Água entrando pela rampa da garagem depois da chuva.", "status": "registrada", "criado_em": "2026-12-08T12:22:15.423708+00:00" }
      ]
    }
  }
  ```

  - **Repetir não é erro:** repetir com a mesma base devolve o mesmo incidente, com `alterado: false`.
  - **Próximo `analisar`:** a confirmação com `alterado: true` apaga a última análise e a nova tentativa do condomínio na API. Os relatos confirmados saem dos candidatos, e o próximo `analisar` chama a IA com os que sobraram, mesmo sem relato novo. Com {A, B} e {C, D}, o síndico confirma {A, B} e o próximo `analisar` pode sugerir {C, D}. A confirmação repetida (`alterado: false`) e a rejeição não apagam.
- **Conflito:** se a base mudou, restam menos de dois elegíveis ou a sugestão foi rejeitada, não cria incidente nem vínculo. Responde **409 `{"error":"sugestao_alterada"}`**, e o front refaz o `GET` da rota 1. A API não relê o estado. Um relato fica em um incidente só, garantido também por um índice único no banco. A prova com duas sessões está em `docs/evidencias/2026-12-08-orb-91-corrida-agrupamento.txt`.

### POST /condominios/{condominio_id}/sugestoes-agrupamento/{sugestao_id}/rejeicao

Rejeita a sugestão: os relatos seguem separados e saem da pendência. O grupo rejeitado é o conjunto de protocolos exibidos na revisão que o síndico rejeitou. O banco não volta a oferecer exatamente esse conjunto no condomínio, nem como nova sugestão nem ao ampliar uma pendente. Um conjunto diferente pode ser sugerido. Para rejeições anteriores ao registro da lista revisada, a comparação continua usando os vínculos históricos, sem recalcular a decisão pelo estado atual dos relatos.

- **Entrada e ordem das conferências:** as mesmas da confirmação.
- **Sucesso:** 200

  ```json
  { "id": 1, "estado": "rejeitada", "alterado": true }
  ```

  - **Repetir não é erro:** repetir com a mesma base devolve `alterado: false`.
- **Limitação conhecida:** a rejeição não apaga a última análise, porque os candidatos continuam os mesmos e a IA só repetiria o grupo rejeitado. Por isso, depois de rejeitar {A, B}, um segundo grupo {C, D} que já estava entre os candidatos só é analisado quando entrar um relato novo no condomínio.
- **Conflito:** se a base mudou, restam menos de dois relatos elegíveis ou a sugestão já foi confirmada, responde **409 `sugestao_alterada`**.

### GET /condominios/{condominio_id}/incidentes

Os incidentes ativos, dos mais recentes para os mais antigos, no máximo 20. Sem paginação. Nesta entrega não há como desfazer um incidente, então todos são ativos.

- **Ordem das conferências:** token, `condominio_id` e, por último, o banco.
- **Sucesso:** 200

  ```json
  {
    "condominio_id": 1,
    "incidentes": [
      {
        "id": 1,
        "titulo": "Alagamento na garagem",
        "motivo": "Três relatos de água no subsolo 1 da garagem nas últimas horas.",
        "criado_em": "2026-12-08T21:23:21.093652+00:00",
        "confirmado_por": { "usuario_id": "00000000-0000-0000-0000-0000000000a2", "nome_completo": "Sérgio Síndico Vista" },
        "relatos": [
          { "numero": "AC-0360", "local": "Garagem, subsolo 1, rampa de acesso", "resumo": "Água entrando pela rampa da garagem depois da chuva.", "status": "registrada", "criado_em": "2026-12-08T12:22:15.423708+00:00" }
        ]
      }
    ]
  }
  ```

  - `confirmado_por`: o nome, nunca o telefone nem o e-mail. `nome_completo` vem `null` quando a conta não tem perfil, e `confirmado_por` inteiro vem `null` quando a conta foi apagada.

- **Banco:** `supabase/tests/45` a `50` conferem as tabelas e a RLS, a base, o registrar, a confirmação, a rejeição e as leituras, com conta bloqueada, Vista × Aurora, um incidente por relato, o 409 e a repetição.
- **Testes da API:** `test/agrupamento.test.mjs` (contrato), `test/agrupamento-servico.test.mjs` (regras do serviço) e `test/rotas.test.mjs` (401, 405 e CORS).

## GET /areas

As áreas de atendimento ativas, cada uma com as suas categorias. As decisões de modelagem estão no [README do banco](../supabase/README.md#catálogo-de-áreas-de-atendimento-orb-55).

- **Autenticação:** Bearer. A API consulta o banco com esse token, e a RLS decide. A `service_role` não é usada.
- **Entrada:** nenhuma. Sem paginação: o catálogo é pequeno e fixo, por isso vem inteiro, e parâmetros na URL são ignorados.
- **Sucesso:** 200, igual para morador e síndico.
  - Só áreas ativas, em ordem de nome. As categorias de cada área seguem a coluna `ordem` do banco, que não aparece na resposta.
  - `total` é o número de áreas devolvidas. Área sem categoria vem com `"categorias": []`. Área inativa fica de fora, junto com as categorias dela.
  - Não existe rota de escrita: a manutenção do catálogo é por migração.

  Resposta com o catálogo cadastrado pelas migrações (não há dado pessoal):

  ```json
  {
    "total": 11,
    "areas": [
      { "id": 9, "slug": "convivencia-e-administracao", "nome": "Convivência e administração", "categorias": [{ "slug": "barulho", "nome": "Barulho e convivência" }, { "slug": "garagem", "nome": "Garagem e vagas" }] },
      { "id": 1, "slug": "eletrica", "nome": "Elétrica", "categorias": [{ "slug": "eletrica", "nome": "Elétrica e iluminação" }] },
      { "id": 4, "slug": "elevadores", "nome": "Elevadores", "categorias": [{ "slug": "elevador", "nome": "Elevadores" }] },
      { "id": 11, "slug": "gas-e-instalacoes", "nome": "Gás e instalações", "categorias": [{ "slug": "gas", "nome": "Gás" }] },
      { "id": 10, "slug": "geral-e-triagem", "nome": "Geral e triagem", "categorias": [{ "slug": "outros", "nome": "Outros" }] },
      { "id": 2, "slug": "hidraulica", "nome": "Hidráulica", "categorias": [{ "slug": "hidraulica", "nome": "Vazamentos e hidráulica" }] },
      { "id": 7, "slug": "jardinagem-e-areas-externas", "nome": "Jardinagem e áreas externas", "categorias": [{ "slug": "jardim", "nome": "Jardinagem" }] },
      { "id": 6, "slug": "limpeza-e-conservacao", "nome": "Limpeza e conservação", "categorias": [{ "slug": "limpeza", "nome": "Limpeza e lixo" }] },
      { "id": 3, "slug": "manutencao-predial", "nome": "Manutenção predial", "categorias": [{ "slug": "estrutura", "nome": "Estrutura (trincas e infiltração)" }, { "slug": "lazer", "nome": "Áreas de lazer" }] },
      { "id": 8, "slug": "residuos-e-saneamento", "nome": "Resíduos e saneamento", "categorias": [] },
      { "id": 5, "slug": "seguranca-e-acesso", "nome": "Segurança e acesso", "categorias": [{ "slug": "portaria", "nome": "Portaria e acesso" }, { "slug": "seguranca", "nome": "Segurança e câmeras" }] }
    ]
  }
  ```
- **Erros:**

  | Status | Código | Quando | Corpo |
  | --- | --- | --- | --- |
  | 401 | `nao_autenticado` | sem `Authorization: Bearer`, com outro esquema ou com `Bearer` vazio | `{"error":"nao_autenticado","mensagem":"Entre na sua conta."}` |
  | 401 | `sessao_invalida` | token inválido ou expirado | `{"error":"sessao_invalida","mensagem":"Sua sessão expirou. Entre de novo."}` |
  | 405 | `method_not_allowed` | `POST`, `PUT`, `DELETE` ou `HEAD`. Traz `Allow: GET, OPTIONS` | `{"error":"method_not_allowed"}` |
  | 503 | `falha_consulta` | Supabase fora do ar ou sem resposta, erro do banco, ou API sem a configuração dele | `{"error":"falha_consulta","mensagem":"Não foi possível carregar agora. Tente de novo.","recuperavel":true}` |

- **Testes:** `test/areas.test.mjs`. O conteúdo da resposta e o acesso com login são testados também no Supabase local, pelo `api/teste-areas.mjs` (ver o [README](README.md#testes)).

## Classificação de categoria (ORB-87)

| Rota | Quem chama | O que faz |
| --- | --- | --- |
| `POST /ocorrencias/{numero}/sugestao-categoria` | O front, logo depois do registro, com o token de quem registrou. Sem corpo. | Lê local e descrição do banco, pede a sugestão à IA, valida e grava. Se já houver sugestão ou decisão, devolve o estado atual sem chamar a IA. Depois de responder 200, pede a prioridade ([ORB-119](#post-ocorrenciasnumerosugestao-categoria)). |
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

## POST /ocorrencias/{numero}/sugestao-categoria

Pede à IA a categoria de uma ocorrência e grava a sugestão. O front chama logo depois do registro, sem corpo e sem esperar a resposta. As regras gerais e o objeto da resposta estão em [Classificação de categoria](#classificação-de-categoria-orb-87).

- **Autenticação:** Bearer, a mesma de quem registrou a ocorrência (ou a do síndico do condomínio). Sem ele, 401 `nao_autenticado`.
- **Entrada:** só o `{numero}` no caminho, no formato que o banco gera: `AC-` e pelo menos 4 dígitos, sem zeros a mais à esquerda (`AC-0042`, nunca `AC-42`, `AC-00042` nem `ac-0042`). A API não lê o corpo.
- **Ordem das conferências:** token, número, estado da ocorrência no banco e, só se ela ainda estiver `a_classificar` e a IA estiver ligada, o relato, o catálogo, a IA e a gravação. Número fora do formato responde 404 sem consultar o banco.
- **Sucesso:** 200, sempre com o objeto `{ numero, classificacao }`.

  | Situação | `estado` | `sugestao` | A IA é chamada? |
  | --- | --- | --- | --- |
  | A IA sugeriu uma categoria do catálogo | `sugerida` | preenchida | sim |
  | A IA falhou, demorou, respondeu fora da lista ou ficou em dúvida (`a_classificar`) | `a_classificar` | `null` | sim; o banco registra só a tentativa |
  | IA sem configuração | `a_classificar` | `null` | não; nada é registrado |
  | Já `sugerida`, `confirmada` ou `corrigida` | o atual | o atual | não |
  | O síndico decidiu enquanto a IA respondia | o da decisão | `null` (a sugestão da IA é descartada) | sim; o banco não sobrescreve a decisão |

  Se o banco não conseguir registrar só a tentativa, a resposta continua 200 `a_classificar`, e o erro vai para o log.

  **Falha da tentativa (ORB-102):** a tentativa sem sugestão grava se a falha foi temporária (prazo, rede, HTTP 429 ou 5xx) ou permanente (outro 4xx, resposta sem conteúdo ou fora da lista). A dúvida da IA (`a_classificar`) não é falha. Só a temporária volta, uma vez, pelo lote da fila, 10 minutos depois. A telemetria leva a `falha`. A resposta não muda.
- **Erros:**

  | Status | Código | Quando | Corpo |
  | --- | --- | --- | --- |
  | 401 | `nao_autenticado` | sem `Authorization: Bearer`, com outro esquema ou com `Bearer` vazio | `{"error":"nao_autenticado","mensagem":"Entre na sua conta."}` |
  | 401 | `sessao_invalida` | token inválido ou expirado | `{"error":"sessao_invalida","mensagem":"Sua sessão expirou. Entre de novo."}` |
  | 404 | `nao_encontrada` | número fora do formato, que não existe ou que a pessoa não enxerga | `{"error":"nao_encontrada","mensagem":"Ocorrência não encontrada."}` |
  | 405 | `method_not_allowed` | qualquer método que não seja `POST` ou `OPTIONS`. Traz `Allow: POST, OPTIONS` | `{"error":"method_not_allowed"}` |
  | 503 | `falha_consulta` | Supabase fora do ar ou sem resposta, erro do banco, falha ao gravar uma sugestão válida, ou API sem a configuração dele | `{"error":"falha_consulta","mensagem":"Não foi possível carregar agora. Tente de novo.","recuperavel":true}` |

  Esta rota não responde 403: quem não enxerga a ocorrência recebe 404.
- **Prioridade encadeada (ORB-119):** depois de responder 200, em qualquer `estado` (inclusive `a_classificar` por falha da IA), a rota pede a prioridade da mesma ocorrência, com o mesmo token, como o [`POST /ocorrencias/{numero}/sugestao-prioridade`](#post-ocorrenciasnumerosugestao-prioridade).
  - A resposta da categoria não muda e não espera a prioridade. O resultado da prioridade, inclusive falha, vai só para o log.
  - A prioridade lê a categoria que vale. Se a IA não sugeriu categoria, a prioridade sai sem categoria, com peso neutro.
  - Com 401, 404 ou 503, a rota não pede a prioridade.
  - Só esta rota encadeia. No lote da fila, a prioridade é uma tarefa própria da reserva (ORB-102), nunca encadeada na categoria.
  - Sem nova chamada à IA no reenvio: se a prioridade já existir, ela só é lida. Cada relato faz até 2 chamadas à IA, uma para a categoria e uma para a prioridade.
  - A telemetria dessa prioridade leva `"origem": "rota_categoria"`.
- **Testes:** `test/ocorrencias-classificacao.test.mjs` (contrato, com o Supabase e a IA falsos), `test/ocorrencias-categoria-prioridade.test.mjs` (a prioridade encadeada), `test/ocorrencias-classificacao-servico.test.mjs` (regras do serviço), `test/sugestao-categoria.test.mjs` (prompt e validação da resposta da IA) e `test/integracao-ia.test.mjs` (a chamada ao provedor).

## PATCH /ocorrencias/{numero}/categoria

O síndico confirma ou corrige a categoria de uma ocorrência. O mesmo slug da sugestão confirma; outro slug corrige, e a sugestão original fica guardada. Quem decide entre `confirmada` e `corrigida` é o banco.

- **Autenticação:** Bearer. Sem ele, 401 `nao_autenticado`. Só o síndico do condomínio decide; quem enxerga a ocorrência mas não é síndico recebe 403.
- **Entrada:** o `{numero}` no caminho (mesmo formato da sugestão) e um corpo JSON de até 16 KB (16384 bytes), com `Content-Type: application/json`:

  | Campo | Tipo e limites | Obrigatório |
  | --- | --- | --- |
  | `categoria` | texto de `a-z` e `_`, de 1 a 30 caracteres: o `slug` de uma categoria do catálogo (`GET /areas`) | sim |

  Campos a mais são ignorados. Corpo `null`, lista ou sem `categoria` conta como `categoria` ausente.
- **Ordem das conferências:** token, tipo e tamanho do corpo, JSON, número, campo `categoria`, leitura da ocorrência com o token da pessoa e, por último, a gravação pelo banco. Com corpo inválido, o banco não é chamado.
- **Leitura antes da gravação:** a função do banco ignora a RLS e responderia 403 também para uma ocorrência de outro condomínio, revelando que o número existe. Por isso a API lê a ocorrência antes, com o token da pessoa: quem não a enxerga recebe 404, igual a um número que não existe.
- **Sucesso:** 200, com o objeto `{ numero, classificacao }`. `estado` é `confirmada` ou `corrigida`, `categoria` traz o `slug` e o `nome` da decisão e `sugestao` mantém a sugestão original (ou `null`, se a IA não sugeriu nada).
- **Erros:**

  | Status | Código | Quando | Corpo |
  | --- | --- | --- | --- |
  | 401 | `nao_autenticado` | sem `Authorization: Bearer`, com outro esquema ou com `Bearer` vazio | `{"error":"nao_autenticado","mensagem":"Entre na sua conta."}` |
  | 401 | `sessao_invalida` | token inválido ou expirado | `{"error":"sessao_invalida","mensagem":"Sua sessão expirou. Entre de novo."}` |
  | 415 | `tipo_nao_suportado` | `Content-Type` que não é JSON, ou ausente | `{"error":"tipo_nao_suportado","mensagem":"Envie os dados em JSON."}` |
  | 413 | `corpo_grande_demais` | corpo acima de 16 KB | `{"error":"corpo_grande_demais"}` |
  | 400 | `json_invalido` | corpo que não é JSON, ou vazio | `{"error":"json_invalido","mensagem":"O corpo do pedido não é um JSON válido."}` |
  | 400 | `dados_invalidos` | `categoria` ausente, que não é texto ou fora de `a-z` e `_` com 1 a 30 caracteres | `{"error":"dados_invalidos","campos":{"categoria":"Escolha uma categoria do catálogo."}}` |
  | 400 | `dados_invalidos` | o banco não achou o slug no catálogo | `{"error":"dados_invalidos","campos":{"categoria":"Escolha uma categoria do catálogo."}}` |
  | 403 | `sem_acesso` | a pessoa enxerga a ocorrência, mas não é síndico do condomínio | `{"error":"sem_acesso","mensagem":"Sua conta não tem acesso a este condomínio."}` |
  | 404 | `nao_encontrada` | número fora do formato, que não existe ou que a pessoa não enxerga | `{"error":"nao_encontrada","mensagem":"Ocorrência não encontrada."}` |
  | 405 | `method_not_allowed` | qualquer método que não seja `PATCH` ou `OPTIONS`. Traz `Allow: PATCH, OPTIONS` | `{"error":"method_not_allowed"}` |
  | 503 | `falha_consulta` | Supabase fora do ar ou sem resposta, erro desconhecido do banco, ou API sem a configuração dele | `{"error":"falha_consulta","mensagem":"Não foi possível carregar agora. Tente de novo.","recuperavel":true}` |

  Aqui o 503 é sempre `falha_consulta`, também na gravação, como no contrato do ORB-87.
- **Testes:** `test/ocorrencias-classificacao.test.mjs` (contrato) e `test/ocorrencias-classificacao-servico.test.mjs` (regras do serviço). As regras do banco (papel e decisão) estão em `supabase/tests/13_decisao_sindico.test.sql`.

## Prioridade sugerida (ORB-95)

| Rota | Quem chama | O que faz |
| --- | --- | --- |
| `POST /ocorrencias/{numero}/sugestao-prioridade` | No fluxo normal, a rota de categoria, depois de responder (ORB-119). A rota continua para chamar direto, com o token de quem registrou ou do síndico (roteiros de teste; a nova tentativa depois de uma falha vem do lote da fila, ORB-102). Sem corpo. | Lê do banco o local, a descrição e as respostas complementares, pede a prioridade à IA, valida e grava. Se já houver sugestão, devolve o estado atual sem chamar a IA. |
| `GET /ocorrencias?condominio_id=` | Já existia. | Cada item ganha o objeto `prioridade`, depois de `classificacao`. A ordem da fila não muda. |

As duas respondem com o mesmo objeto:

```json
{
  "numero": "AC-0042",
  "prioridade": {
    "estado": "sugerida",
    "nivel": "alta",
    "nome": "Alta",
    "motivo": "A água continua espalhando pelo piso da garagem."
  }
}
```

| `estado` | `nivel` | `nome` | `motivo` | Quando |
| --- | --- | --- | --- | --- |
| `indisponivel` | `null` | `null` | `null` | Ainda sem sugestão: não tentada, IA desligada, ou a IA falhou, demorou ou respondeu fora da escala |
| `sugerida` | `urgente`, `alta`, `media` ou `baixa` | `Urgente`, `Alta`, `Média` ou `Baixa` | o porquê, só com fatos do relato (até 200 caracteres) | A IA sugeriu um nível |
| `revisao_humana` | `null` | `null` | o que esclarecer | O relato não permite saber qual é o problema, ou falta um fato que pode levar a `alta` ou `urgente` |
| `desatualizada` | `null` | `null` | `null` | O local, a descrição ou as respostas complementares mudaram depois da análise |

- **Escala (critérios do ORB-14):** `urgente` (risco físico a alguém agora, relatado; falha de segurança ou de acesso sem risco físico é `alta`), `alta` (dano em andamento, piora rápida ou serviço essencial parado sem alternativa adequada), `media` (dano ou perda de uso com impacto real, mesmo antigo ou estável, inclusive serviço parado com alternativa) e `baixa` (incômodo ou conservação, só quando nada deixou de funcionar). O `nome` vem da API, com acento em "Média"; o front não traduz o `nivel`.
- **`urgente` é só um rótulo.** Não avisa ninguém e não muda a ordem da fila. Escalar o risco é o ORB-16.
- **`revisao_humana` fica no lugar do nível**, nunca junto com ele. Quando o relato já descreve risco imediato, a falta de outros detalhes mantém `urgente`.
- **A IA nunca é erro para quem chama.** Sem configuração, timeout (10 s), erro ou resposta fora da escala: 200 com `indisponivel`.
- **Tentativa:** com a IA ligada, toda chamada fica registrada no banco, mesmo sem sugestão. Com a IA desligada, não, para a ocorrência ainda poder receber sugestão depois.
- **Nova tentativa (ORB-102):** a tentativa sem sugestão grava o tipo da falha. Temporária: prazo esgotado, erro de rede, HTTP 429 ou 5xx. Permanente: outro 4xx, resposta sem conteúdo ou fora do schema. `revisao_humana` não é falha. Só a temporária volta, uma vez, pelo lote da fila, 10 minutos depois; com 2 tentativas, a prioridade fica `indisponivel` para tratamento manual. Vale igual para a categoria, que fica `a_classificar`. Nenhum corpo de resposta muda.
- **O que vai para a IA:** só local, descrição, as perguntas e respostas complementares (`complementos_ocorrencia`) e, se houver, o nome da categoria que vale, cada um entre `<<<` e `>>>`, tratados como dado, mais o sinal do peso dessa categoria. Nada de token, nome de pessoa, número, slug ou dado de outro condomínio.
- **Desatualizada:** o banco guarda, com a sugestão, um resumo (md5) do que foi analisado: local, descrição e complementos em ordem. Se o resumo atual ficar diferente, o estado passa a `desatualizada`, e a sugestão antiga deixa de ser mostrada. Uma resposta da IA que chega depois de o relato mudar é descartada, e conta só a tentativa. Hoje ninguém edita o relato pela API; a regra protege a edição que vier depois ([README do banco](../supabase/README.md#prioridade-sugerida-orb-95)).
- **Categoria usada na análise (ORB-119):** a API lê a categoria que vale (a decidida pelo síndico, senão a sugerida pela IA) e o peso dela no catálogo, e grava a categoria junto com a sugestão. A categoria vai para a IA como dica: o nome e o sinal do peso (neutro; verificar dano ativo ou interrupção sem alternativa; conferir sinais de risco físico). O prompt diz que ela pode estar errada, que só aponta o que procurar no relato e que não muda o nível em nenhuma direção: nunca sobe sem um fato do relato, nunca baixa um nível que os fatos sustentam e nunca tira um `urgente`; a `revisao_humana` vem só do relato, nunca da categoria. Sem categoria, a dica não vai, o que equivale ao peso neutro. A resposta HTTP não muda. A categoria não entra no resumo da análise: corrigir a categoria depois não deixa a prioridade `desatualizada`. Os pesos estão no [README do banco](../supabase/README.md#peso-de-prioridade-por-categoria-orb-119).
- **Só relatos avulsos.** Os incidentes do ORB-90 ficam fora.
- **Quem não enxerga a ocorrência recebe 404**, igual a um número que não existe. O prestador não enxerga ocorrências e também recebe 404.
- **Não há decisão do síndico aqui.** Confirmar ou trocar a prioridade é o ORB-15.

## POST /ocorrencias/{numero}/sugestao-prioridade

Pede à IA a prioridade de uma ocorrência e grava a sugestão. No fluxo normal, quem pede é a [rota de categoria](#post-ocorrenciasnumerosugestao-categoria), depois de responder (ORB-119); esta rota continua para chamar direto, sem corpo. As regras gerais e o objeto da resposta estão em [Prioridade sugerida](#prioridade-sugerida-orb-95).

- **Autenticação:** Bearer, de quem registrou a ocorrência (morador ou síndico com conta ativa) ou do síndico do condomínio. Sem ele, 401 `nao_autenticado`.
- **Entrada:** só o `{numero}` no caminho, no formato que o banco gera (`AC-0042`; nunca `AC-42`, `AC-00042` nem `ac-0042`). A API não lê o corpo.
- **Ordem das conferências:** token, número, estado da prioridade no banco e, só se ela ainda estiver `indisponivel` e a IA estiver ligada, o relato com os complementos, a IA e a gravação. Número fora do formato responde 404 sem consultar o banco.
- **Sucesso:** 200, sempre com o objeto `{ numero, prioridade }`.

  | Situação | `estado` | A IA é chamada? |
  | --- | --- | --- |
  | A IA sugeriu um nível da escala | `sugerida` | sim |
  | A IA disse que o relato não basta | `revisao_humana` | sim |
  | A IA falhou, demorou (10 s) ou respondeu fora da escala | `indisponivel` | sim; o banco registra só a tentativa |
  | IA sem configuração | `indisponivel` | não; nada é registrado |
  | Já `sugerida`, `revisao_humana` ou `desatualizada` | o atual | não |
  | O relato mudou enquanto a IA respondia | `indisponivel` | sim; a resposta é descartada e conta só a tentativa |

  Se o banco não conseguir registrar só a tentativa, a resposta continua 200 `indisponivel`, e o erro vai para o log.
- **Telemetria:** uma linha JSON por chamada à IA (`evento: "sugestao_prioridade"`), com número, quantidade de complementos, modelo, status, motivo da recusa, tokens, duração, resultado e `falha` (`temporaria`, `permanente` ou `null`, ORB-102). No lote da fila, também `"origem": "lote_fila"` e o número da `tentativa`. Nunca o texto do relato, das perguntas ou das respostas.
- **Erros:**

  | Status | Código | Quando | Corpo |
  | --- | --- | --- | --- |
  | 401 | `nao_autenticado` | sem `Authorization: Bearer`, com outro esquema ou com `Bearer` vazio | `{"error":"nao_autenticado","mensagem":"Entre na sua conta."}` |
  | 401 | `sessao_invalida` | token inválido ou expirado | `{"error":"sessao_invalida","mensagem":"Sua sessão expirou. Entre de novo."}` |
  | 404 | `nao_encontrada` | número fora do formato, que não existe ou que a pessoa não enxerga (outro condomínio, prestador, conta bloqueada) | `{"error":"nao_encontrada","mensagem":"Ocorrência não encontrada."}` |
  | 405 | `method_not_allowed` | qualquer método que não seja `POST` ou `OPTIONS`. Traz `Allow: POST, OPTIONS` | `{"error":"method_not_allowed"}` |
  | 503 | `falha_consulta` | Supabase fora do ar ou sem resposta, erro do banco, falha ao gravar uma sugestão válida, ou API sem a configuração dele | `{"error":"falha_consulta","mensagem":"Não foi possível carregar agora. Tente de novo.","recuperavel":true}` |

  Esta rota não responde 403: quem não enxerga a ocorrência recebe 404.
- **Testes:** `test/ocorrencias-prioridade.test.mjs` (contrato, com o Supabase e a IA falsos), `test/ocorrencias-prioridade-servico.test.mjs` (regras do serviço), `test/sugestao-prioridade.test.mjs` (prompt, complementos e validação da resposta da IA) e `test/rotas.test.mjs` (401, 405 e CORS). As regras do banco: `supabase/tests/33_sugestao_prioridade.test.sql`.

## PATCH /ocorrencias/{numero}/prioridade

O síndico define, confirma ou altera a prioridade de um relato avulso aberto (`registrada` ou `em_andamento`) com justificativa (ORB-135). A decisão grava um evento `prioridade` em `eventos_ocorrencia` e preserva a sugestão da IA. As regras e a concorrência ficam na função `revisar_prioridade` do banco; a API só valida a entrada e repassa.

- **Autenticação:** Bearer. Sem ele, 401 `nao_autenticado`. Só o síndico autorizado do condomínio com a conta ativa altera.
  - 403 `sem_acesso` para o morador que registrou e enxerga a ocorrência.
  - 404 `nao_encontrada` para número inválido, inexistente, outro condomínio, outro morador, prestador ou conta bloqueada (inclusive síndico bloqueado).
- **Entrada:** `{numero}` no caminho (mesmo formato do [detalhe](#get-ocorrenciasnumero)) e corpo JSON de até 16 KB (16384 bytes), com `Content-Type: application/json`:

  ```json
  {
    "nivel": "alta",
    "justificativa": "Água avançando pelo corredor.",
    "versao": null
  }
  ```

  | Campo | Tipo e limites | Obrigatório |
  | --- | --- | --- |
  | `nivel` | `urgente`, `alta`, `media` ou `baixa` | sim |
  | `justificativa` | texto de 1 a 1000 caracteres após remover os espaços das pontas (um emoji conta 1) | sim |
  | `versao` | inteiro de 1 a 2147483647 (`versao` recebida no detalhe/revisão) ou `null` explícito quando ainda não houve decisão humana | sim: o campo ausente é 400 |

  Campos extras são ignorados; o autor vem sempre do token.
- **Ordem das conferências:** token, tipo e tamanho do corpo, JSON, número, campos (`nivel`, `justificativa` e `versao`, nessa ordem) e, por último, o banco numa chamada só: acesso (`P0002` ou `42501`), validação no banco (`22023`), trava `FOR UPDATE`, status aberto e fora de incidente (`55000`), reenvio idêntico, versão atual (`23505`), mesmo nível já manual e gravação do evento.
- **Sucesso:** 200

  ```json
  {
    "numero": "AC-0042",
    "alterado": true,
    "prioridade": {
      "sugestao": { "estado": "sugerida", "nivel": "media", "nome": "Média", "motivo": "Vazamento no ralo." },
      "vigente": { "nivel": "alta", "nome": "Alta" },
      "origem": "sindico",
      "decisao": {
        "nivel": "alta",
        "nome": "Alta",
        "justificativa": "Água avançando pelo corredor.",
        "autor": { "usuario_id": "00000000-0000-0000-0000-0000000000a2", "nome_completo": "Sérgio Síndico Vista" },
        "criado_em": "2026-12-10T10:00:00.123+00:00"
      },
      "versao": 47
    },
    "historico": [
      { "tipo": "registro", "autor": { "usuario_id": "00000000-0000-0000-0000-0000000000a1", "nome_completo": "Marina Moradora Vista" }, "criado_em": "2026-12-05T00:55:40.349123+00:00" },
      {
        "tipo": "prioridade",
        "prioridade_anterior": { "nivel": "media", "nome": "Média" },
        "prioridade_nova": { "nivel": "alta", "nome": "Alta" },
        "justificativa": "Água avançando pelo corredor.",
        "autor": { "usuario_id": "00000000-0000-0000-0000-0000000000a2", "nome_completo": "Sérgio Síndico Vista" },
        "criado_em": "2026-12-10T10:00:00.123+00:00"
      }
    ]
  }
  ```

  - Confirmar o nível sugerido pela IA grava a decisão manual e o evento no histórico com `alterado: true` (mesmo com `prioridade_anterior` e `prioridade_nova` iguais).
  - Salvar o mesmo nível já decidido pelo síndico (com a `versao` vigente) responde 200 com `alterado: false`, preservando a decisão, a justificativa e o histórico originais.
  - Repetir o mesmo envio (mesmo autor, nível, justificativa e `versao` imediatamente anterior ao último evento) responde 200 com `alterado: false` sem duplicar o evento.
- **Conflitos:**
  - **409 `{"error":"prioridade_alterada"}`** (`23505`): a `versao` informada não é mais a vigente (outra aba ou outro síndico salvou antes). O front refaz o `GET /ocorrencias/{numero}`.
  - **409 `{"error":"prioridade_nao_revisavel"}`** (`55000`): a ocorrência foi resolvida ou agrupada em um incidente.
- **Erros:**

  | Status | Código | Quando | Corpo |
  | --- | --- | --- | --- |
  | 401 | `nao_autenticado` | sem `Authorization: Bearer`, com outro esquema ou com `Bearer` vazio | `{"error":"nao_autenticado","mensagem":"Entre na sua conta."}` |
  | 401 | `sessao_invalida` | token inválido ou expirado | `{"error":"sessao_invalida","mensagem":"Sua sessão expirou. Entre de novo."}` |
  | 415 | `tipo_nao_suportado` | sem `Content-Type: application/json` | `{"error":"tipo_nao_suportado","mensagem":"Envie os dados em JSON."}` |
  | 413 | `corpo_grande_demais` | corpo acima de 16 KB | `{"error":"corpo_grande_demais"}` |
  | 400 | `json_invalido` | corpo que não é JSON, ou vazio | `{"error":"json_invalido","mensagem":"O corpo do pedido não é um JSON válido."}` |
  | 400 | `dados_invalidos` | `nivel` fora dos quatro níveis | `campos.nivel`: "Escolha uma prioridade válida." |
  | 400 | `dados_invalidos` | `justificativa` ausente, vazia ou só espaços | `campos.justificativa`: "Informe a justificativa." |
  | 400 | `dados_invalidos` | `justificativa` com mais de 1000 caracteres | `campos.justificativa`: "Use no máximo 1000 caracteres." |
  | 400 | `dados_invalidos` | `versao` ausente ou diferente de `null` e inteiro `1..2147483647` | `campos.versao`: "Informe a versão atual da prioridade, ou null se ainda não houve decisão." |
  | 403 | `sem_acesso` | morador autor que enxerga a ocorrência | `{"error":"sem_acesso","mensagem":"Sua conta não tem acesso a este condomínio."}` |
  | 404 | `nao_encontrada` | número fora do formato, inexistente, outro condomínio, prestador ou conta bloqueada | `{"error":"nao_encontrada","mensagem":"Ocorrência não encontrada."}` |
  | 405 | `method_not_allowed` | método diferente de `PATCH` e `OPTIONS`. Traz `Allow: PATCH, OPTIONS` | `{"error":"method_not_allowed"}` |
  | 409 | `prioridade_alterada` | `versao` diferente da vigente (`23505`) | `{"error":"prioridade_alterada"}` |
  | 409 | `prioridade_nao_revisavel` | ocorrência resolvida ou em incidente (`55000`) | `{"error":"prioridade_nao_revisavel"}` |
  | 503 | `falha_gravacao` | Supabase fora do ar, erro desconhecido do banco ou retorno vazio | `{"error":"falha_gravacao","mensagem":"Não foi possível salvar agora. Tente de novo.","recuperavel":true}` |

  Do erro do banco ao HTTP: `P0002` -> 404 `nao_encontrada`; `42501` -> 403 `sem_acesso`; `23505` -> 409 `prioridade_alterada`; `55000` -> 409 `prioridade_nao_revisavel`; `22023` -> 400 `dados_invalidos`; outro -> 503 `falha_gravacao`.
- **Banco e testes:** `supabase/tests/54_revisao_prioridade.test.sql` (regras do banco), `docs/evidencias/2026-12-10-orb-135-corrida-revisao-prioridade.txt` (corrida em duas sessões), `test/ocorrencias-revisao-prioridade.test.mjs` (contrato), `test/ocorrencias-revisao-prioridade-servico.test.mjs` (serviço) e `test/rotas.test.mjs` (401, 405 e CORS).

## POST /ocorrencias/sugestao-perguntas

Avalia local e descrição informados no formulário **antes** da gravação (`POST /ocorrencias`) e devolve até 2 perguntas curtas opcionais sobre fatos faltantes (ORB-83). Operação síncrona e stateless: não grava nada no banco.

- **Autenticação:** Bearer. Sem ele, 401 `nao_autenticado`. Somente `morador` e `sindico` com conta ativa; `prestador` e conta bloqueada (`banned_until` no futuro) recebem 403 `sem_acesso` sem chamar a IA.
- **Entrada:** corpo JSON de até 16 KB (16384 bytes), com `Content-Type: application/json` (aceita `; charset=utf-8`):

  | Campo | Tipo e limites | Obrigatório |
  | --- | --- | --- |
  | `condominio_id` | número inteiro maior que zero (não aceita texto) | sim |
  | `local` | texto de 1 a 120 caracteres, sem contar os espaços das pontas | sim |
  | `descricao` | texto de 1 a 2000 caracteres, sem contar os espaços das pontas | sim |

  Campos a mais são ignorados. Corpo `null` ou lista conta como os três campos ausentes.
- **Ordem das conferências:** token, tipo e tamanho do corpo, JSON, campos (`condominio_id`, `local` e `descricao`, nessa ordem), vínculo e papel no banco e, só então, a IA. Com pedido inválido ou sem acesso, a IA não é chamada.
- **Sucesso:** 200, sempre com `{ "status": ..., "perguntas": [...] }`.

  ```json
  {
    "status": "com_perguntas",
    "perguntas": [
      "A água continua correndo agora?"
    ]
  }
  ```

  | Situação | `status` | `perguntas` |
  | --- | --- | --- |
  | Faltam fatos relevantes no relato | `com_perguntas` | 1 ou 2 perguntas curtas de até 160 caracteres cada (se a IA devolver mais de 2 válidas, o servidor descarta vazias/inválidas/compostas com mais de um `?`/duplicadas e trunca para as 2 primeiras válidas) |
  | O relato já tem informação suficiente | `sem_perguntas` | `[]` |
  | IA sem configuração, timeout (`5000 ms`), erro HTTP/rede ou resposta inválida | `indisponivel` | `[]` |

  - **A IA nunca devolve erro para quem chama** nem bloqueia o envio da ocorrência.
  - **Privacidade:** apenas `local` e `descricao` (delimitados por `<<<` e `>>>`, com neutralização de delimitadores) vão para a IA. Nunca vão token, `condominio_id`, nome ou dados de outro condomínio.
  - **Gravação e idempotência (`POST /ocorrencias`):** como esta rota não grava nada no banco, uma resposta atrasada da IA nunca sobrescreve um relato já enviado. No envio final (`POST /ocorrencias`), a `descricao` original é preservada intacta (até 2000 caracteres) e as respostas confirmadas seguem no campo opcional `complementos` (`[{ "pergunta": "...", "resposta": "..." }]`, até 2 pares), gravadas à parte em `complementos_ocorrencia` e protegidas contra duplicação ou sobrescrita no reenvio idempotente (`id_solicitacao`).

- **Erros:**

  | Status | Código | Quando | Corpo |
  | --- | --- | --- | --- |
  | 401 | `nao_autenticado` | sem `Authorization: Bearer`, com outro esquema ou com `Bearer` vazio | `{"error":"nao_autenticado","mensagem":"Entre na sua conta."}` |
  | 401 | `sessao_invalida` | token inválido ou expirado | `{"error":"sessao_invalida","mensagem":"Sua sessão expirou. Entre de novo."}` |
  | 415 | `tipo_nao_suportado` | `Content-Type` que não é JSON, ou ausente | `{"error":"tipo_nao_suportado","mensagem":"Envie os dados em JSON."}` |
  | 413 | `corpo_grande_demais` | corpo acima de 16 KB | `{"error":"corpo_grande_demais"}` |
  | 400 | `json_invalido` | corpo que não é JSON, ou vazio | `{"error":"json_invalido","mensagem":"O corpo do pedido não é um JSON válido."}` |
  | 400 | `dados_invalidos` | algum campo fora das regras acima. Todos os campos errados vêm juntos, na ordem da tabela de entrada | `{"error":"dados_invalidos","campos":{ … }}` |
  | 403 | `sem_acesso` | sem vínculo com o condomínio, condomínio inexistente, papel `prestador` ou conta bloqueada | `{"error":"sem_acesso","mensagem":"Sua conta não tem acesso a este condomínio."}` |
  | 405 | `method_not_allowed` | método diferente de `POST` e `OPTIONS`. Traz `Allow: POST, OPTIONS` | `{"error":"method_not_allowed"}` |
  | 503 | `falha_consulta` | Supabase fora do ar ou sem resposta, erro do banco ao conferir vínculo, ou API sem a configuração dele | `{"error":"falha_consulta","mensagem":"Não foi possível carregar agora. Tente de novo.","recuperavel":true}` |

  Mensagens de `campos`:

  | Campo | Mensagem |
  | --- | --- |
  | `condominio_id` | `Informe o condomínio.` |
  | `local` | `Informe o local do problema.` (vazio ou só espaços); `Use no máximo 120 caracteres.` |
  | `descricao` | `Descreva o problema.` (vazia ou só espaços); `Use no máximo 2000 caracteres.` |

- **Testes:** `test/ocorrencias-perguntas.test.mjs` (contrato, com Supabase e IA falsos), `test/ocorrencias-perguntas-servico.test.mjs` (regras do serviço), `test/sugestao-perguntas.test.mjs` (prompt, schema e validação da resposta da IA), `test/integracao-ia.test.mjs` (chamada ao provedor), `test/rotas.test.mjs` (401, 405 e CORS) e roteiro ponta a ponta com IA real em `api/teste-perguntas.mjs`.

## POST /demo/ia (ORB-155)

Demonstração pública sem login, sem cookies e sem acesso ao Supabase. Apenas a origem do site.
JSON com id UUID em minúsculas, etapa (perguntas ou triagem), local (1–120),
descricao (1–2000) e, na triagem, até dois complementos com pergunta (1–160) e resposta (1–500).
Accept-Language seleciona inglês ou português. Não enviar dados reais.

200 devolve perguntas (lista, até duas) ou categoria {categoria, motivo, ok} e prioridade
{prioridade, motivo, ok}. Preserva os códigos de revisão humana. Erros 400 (entrada),
403 (origem ou credenciais), 409 (repetição), 413/415 (corpo), 429 (cota) e 503 (indisponível).
A cota global da demo é de 60 chamadas por dia em America/Sao_Paulo e 12 por janela de 60 segundos.
Uma pergunta ao provedor custa uma vaga e a triagem custa duas. Até 256 tokens de saída por chamada.
Os limites contam tentativas, inclusive falhas, sem repetição automática. Não são um teto em dólares.
A API autenticada não usa esta cota. O SQLite no volume da demo armazena apenas hash do UUID,
dia, instante e custo em vagas. Desligar removendo ACIONA_DEMO_DB e recriando a API.
