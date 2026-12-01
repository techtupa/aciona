# Contratos da API

O contrato muda no mesmo PR que muda a rota; rota nova chega com a sua seção, escrita por quem faz o card.

O contrato de cada rota que está na `develop`: `GET /health`, `POST /ocorrencias`, `GET /ocorrencias`, `GET /meus-condominios` e `GET /areas`. Foi conferido contra o código de `api/src/` e os testes de `api/test/`. Em cada seção, "Testes" diz qual arquivo confere o contrato.

## Comum a todas as rotas

- **Resposta:** sempre JSON em UTF-8, com `Cache-Control: no-store`. O formato dos erros está na [decisão 0002](../docs/decisoes/0002-formato-de-erro.md).
- **Autenticação** (todas, menos `/health`): `Authorization: Bearer <access_token>`, com o token da sessão do Supabase Auth. O esquema é `Bearer`, com `B` maiúsculo. A API consulta o banco com esse token e a RLS decide ([decisão 0001](../docs/decisoes/0001-acesso-ao-banco.md)). Token inválido ou expirado responde 401 `sessao_invalida`.
- **CORS:** a API devolve `Access-Control-Allow-Origin` e `Vary: Origin` só quando o `Origin` do pedido é igual a `ALLOWED_ORIGIN` (padrão `http://localhost:5173`). O pré-voo (`OPTIONS`) responde 204, sem corpo, com `Access-Control-Allow-Methods` (os métodos da rota e `OPTIONS`), `Access-Control-Allow-Headers: Authorization, Content-Type` e `Access-Control-Max-Age: 600`.
- **Paginação** (`GET /ocorrencias` e `GET /meus-condominios`):

  | Parâmetro | Valor | Padrão |
  | --- | --- | --- |
  | `pagina` | inteiro de 1 a 999999 | 1 |
  | `por_pagina` | inteiro de 1 a 100 | 20 |

  Valor fora disso responde 400 `dados_invalidos`, com `campos.pagina` ("Use um número inteiro a partir de 1.") e/ou `campos.por_pagina` ("Use um número de 1 a 100."). O `total` vem do banco e é `null` quando ele não informa. Uma página além da última devolve a lista vazia com o `total`.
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

  Os textos são gravados sem os espaços das pontas. Campos a mais são ignorados, e a origem da ocorrência é sempre `formulario`. Se `categoria` vier preenchida, o banco confere se ela existe no catálogo (`GET /areas`); hoje o valor não é gravado, porque a ocorrência nasce sem categoria, a classificar ([README do banco](../supabase/README.md#classificação-das-ocorrências-orb-87)).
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
  | 400 | `dados_invalidos` | o banco não encontrou o condomínio | `{"error":"dados_invalidos","campos":{"condominio_id":"Condomínio não encontrado."}}` |
  | 400 | `dados_invalidos` | o banco recusou o texto de `local` ou `descricao` | `{"error":"dados_invalidos","mensagem":"Confira o local e a descrição."}` |
  | 403 | `sem_acesso` | a conta não tem vínculo com o condomínio, ou o `id_solicitacao` já foi usado em outro condomínio | `{"error":"sem_acesso","mensagem":"Sua conta não tem acesso a este condomínio."}` |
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

  Corpo `null` ou lista conta como corpo sem campos: devolve os erros de `condominio_id`, `local`, `descricao` e `id_solicitacao`.
- **Testes:** `test/ocorrencias-gravacao.test.mjs` (contrato), `test/ocorrencias-servico.test.mjs` (regras de cada campo e tradução dos erros do banco), `test/supabase-indisponivel.test.mjs` (503). O reenvio no banco: `supabase/tests/10_ocorrencias_reenvio_condominio.test.sql`.

## GET /ocorrencias

A fila de um condomínio, das mais recentes para as mais antigas. O síndico recebe a fila inteira; o morador, só as ocorrências que ele registrou (a regra é da RLS).

- **Autenticação:** Bearer. Sem ele, 401 `nao_autenticado`.
- **Entrada** (parâmetros da URL):

  | Parâmetro | Tipo e limites | Obrigatório |
  | --- | --- | --- |
  | `condominio_id` | inteiro de 1 a 999999999, sem zero à esquerda | sim |
  | `pagina`, `por_pagina` | ver "Paginação" | não |

- **Ordem das conferências:** token, `condominio_id`, paginação e, por último, o banco. Com `condominio_id` inválido, só ele aparece em `campos`.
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
        "criado_em": "2026-11-20T12:00:00Z"
      }
    ]
  }
  ```

  - `papel`: `sindico` ou `morador`, o da pessoa nesse condomínio.
  - `categoria`: nome da categoria já decidida, ou `null` enquanto ninguém decidiu.
  - `resumo`: os primeiros 120 caracteres da descrição.
  - `status`: `registrada`, `em_andamento` ou `resolvida`.
  - `origem`: `formulario`, `whatsapp`, `portaria` ou `app`.
  - `criado_em`: data e hora no formato do banco.
- **Erros:**

  | Status | Código | Quando | Corpo |
  | --- | --- | --- | --- |
  | 401 | `nao_autenticado` | sem `Authorization: Bearer`, com outro esquema ou com `Bearer` vazio | `{"error":"nao_autenticado","mensagem":"Entre na sua conta."}` |
  | 401 | `sessao_invalida` | token inválido ou expirado | `{"error":"sessao_invalida","mensagem":"Sua sessão expirou. Entre de novo."}` |
  | 400 | `dados_invalidos` | `condominio_id` ausente ou fora do formato | `{"error":"dados_invalidos","campos":{"condominio_id":"Informe o condomínio."}}` |
  | 400 | `dados_invalidos` | `pagina` ou `por_pagina` fora do formato | `{"error":"dados_invalidos","campos":{"pagina":"Use um número inteiro a partir de 1."}}` (e/ou `por_pagina`: "Use um número de 1 a 100.") |
  | 403 | `sem_acesso` | a conta não tem vínculo com o condomínio | `{"error":"sem_acesso","mensagem":"Sua conta não tem acesso a este condomínio."}` |
  | 405 | `method_not_allowed` | `PUT`, `PATCH`, `DELETE` ou `HEAD`. Traz `Allow: GET, POST, OPTIONS` | `{"error":"method_not_allowed"}` |
  | 503 | `falha_consulta` | Supabase fora do ar ou sem resposta, erro do banco, ou API sem a configuração dele | `{"error":"falha_consulta","mensagem":"Não foi possível carregar agora. Tente de novo.","recuperavel":true}` |

- **Testes:** `test/ocorrencias-consulta.test.mjs` (contrato) e `test/ocorrencias-servico.test.mjs` (`validarCondominio` e a regra do vínculo).

## GET /meus-condominios

Os condomínios da pessoa logada e o papel dela em cada um. O front usa para preencher o `condominio_id` do formulário e o seletor da fila.

- **Autenticação:** Bearer. Sem ele, 401 `nao_autenticado`.
- **Entrada:** `pagina` e `por_pagina` (ver "Paginação"), opcionais.
- **Sucesso:** 200

  ```json
  {
    "pagina": 1,
    "por_pagina": 20,
    "total": 3,
    "condominios": [
      { "id": 1, "nome": "Vista", "sigla": "VIS", "papel": "morador" },
      { "id": 2, "nome": "Aurora", "sigla": "AUR", "papel": "sindico" }
    ]
  }
  ```

  A lista vem em ordem de `id` do condomínio. O `total` conta os vínculos da pessoa: um vínculo cujo condomínio ela não enxerga fica fora de `condominios`, mas entra na contagem (no exemplo, 3 vínculos e 2 condomínios). `papel`: `sindico` ou `morador`.
- **Erros:**

  | Status | Código | Quando | Corpo |
  | --- | --- | --- | --- |
  | 401 | `nao_autenticado` | sem `Authorization: Bearer`, com outro esquema ou com `Bearer` vazio | `{"error":"nao_autenticado","mensagem":"Entre na sua conta."}` |
  | 401 | `sessao_invalida` | token inválido ou expirado | `{"error":"sessao_invalida","mensagem":"Sua sessão expirou. Entre de novo."}` |
  | 400 | `dados_invalidos` | `pagina` ou `por_pagina` fora do formato | `{"error":"dados_invalidos","campos":{"pagina":"Use um número inteiro a partir de 1."}}` (e/ou `por_pagina`: "Use um número de 1 a 100.") |
  | 405 | `method_not_allowed` | `POST`, `PUT`, `DELETE` ou `HEAD`. Traz `Allow: GET, OPTIONS` | `{"error":"method_not_allowed"}` |
  | 503 | `falha_consulta` | Supabase fora do ar ou sem resposta, erro do banco, ou API sem a configuração dele | `{"error":"falha_consulta","mensagem":"Não foi possível carregar agora. Tente de novo.","recuperavel":true}` |

- **Testes:** `test/condominios.test.mjs` (contrato) e `test/condominios-servico.test.mjs` (montagem da lista).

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
