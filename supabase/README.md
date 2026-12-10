# Banco de dados (Supabase)

Esta pasta guarda tudo o que define o banco do Aciona: o esquema, as regras de acesso, os dados fixos e os testes. O Supabase local sobe a partir daqui.

## O que tem aqui

- `migrations/`: o esquema do banco, em SQL. Rodam em ordem pelo nome do arquivo. Nunca edite uma migração que já está na `develop`: crie uma nova com `npx supabase migration new <nome>`.
- `seed.sql`: dados fictícios só para o banco local (condomínios, ocorrências e contas de teste). Nunca vai para produção.
- `tests/`: testes de banco em pgTAP, um arquivo `.test.sql` por assunto.
- `config.toml`: configuração do Supabase local.

## Como rodar

Precisa do Docker rodando e do Node.js (para o npx). Na raiz do projeto:

```sh
npx supabase start       # sobe o banco local
npx supabase status      # mostra os endereços e as chaves do banco local
npx supabase db reset    # apaga tudo do banco local (inclusive o que foi gravado à mão) e reaplica migrações e seed
npx supabase test db     # roda os testes de supabase/tests/
```

## Testes no CI (ORB-78)

O workflow [`verify-db.yml`](../.github/workflows/verify-db.yml) ("Validar banco") roda os testes pgTAP de `tests/` em todo PR para a `develop` que mexe em `supabase/**` ou no próprio workflow. PR que não mexe nesses caminhos não dispara o check.

O workflow também roda quando o `publicar-stage.yml` muda e falha se a CLI dele for diferente da do CI.

- **Onde roda:** num banco descartável do runner (`supabase db start` e depois `supabase test db`), que aplica as migrações e o seed num banco limpo. Sem segredo, sem `environment` e sem acesso ao Supabase hospedado.
- **O que a guarda confere:** `Files=` do relatório igual ao número de arquivos de `tests/*.test.sql` (um arquivo ignorado não passa em silêncio) e `Result: PASS`. O resumo da execução mostra a versão da CLI, quantas migrações foram aplicadas no banco limpo, os arquivos, os testes e o resultado.
- **Só informa:** o check mostra o resultado no PR, mas não é obrigatório. Torná-lo obrigatório é decisão do PO e da administração do repositório (e, com o filtro de caminhos, PRs fora de `supabase/**` ficariam sem o check).

### Por que a CLI do CI é a 2.122.0

É a CLI que aplica as migrações em produção, no job `api` de [`publicar-stage.yml`](../.github/workflows/publicar-stage.yml): o CI testa as migrações com a CLI que vai aplicá-las. O time usa a 3.4.0 no dia a dia. Cada versão traz as próprias imagens (medido no ORB-78: Postgres 17.11.0.006 na 2.122.0 e 17.12.0.002 na 3.4.0), então passar numa não prova a outra. Se a CLI do deploy mudar de versão, o `SUPABASE_CLI_VERSION` do `verify-db.yml` muda junto; o passo "Conferir a CLI com a do deploy" falha se isso não for feito.

### Rodar o mesmo comando localmente

Com a CLI do CI:

```sh
npx --yes supabase@2.122.0 db start   # banco descartável, com migrações e seed
npx --yes supabase@2.122.0 test db    # os mesmos testes do CI
npx --yes supabase@2.122.0 stop       # encerra o banco
```

Esses comandos usam o `project_id` e as portas do `config.toml`, os mesmos do seu Supabase local. Para reproduzir o CI sem mexer no seu banco, copie `config.toml`, `migrations/`, `tests/` e `seed.sql` para uma pasta fora do repositório, troque o `project_id` e as portas e passe `--workdir <pasta>` nos três comandos.

Com a CLI do time, no Supabase local de sempre: `npx --yes supabase@3.4.0 test db` (veja "Como rodar").

A preparação do Supabase local no CI pode ser reaproveitada pelo ORB-80 (teste ponta a ponta); nada do ORB-80 foi feito aqui.

## Catálogo de áreas de atendimento (ORB-55)

Definido em `migrations/20261124162740_catalogo_areas_atendimento.sql`. A consulta pela API é o `GET /areas`, descrito no [README da API](../api/README.md#consulta-de-áreas-orb-55).

### Decisões de modelagem

- **Catálogo global.** A tabela `areas_atendimento` não tem condomínio: não há personalização por condomínio.
- **Uma área, várias categorias (1:N).** Cada categoria aponta para uma área em `categorias.area_id`, que é `NOT NULL`. Não há tabela associativa.
- **Identificadores.** O `slug` é único e o banco confere o formato (letras minúsculas sem acento e números, separados por hífen). O `nome` também é único e não pode ser vazio nem ter só espaços.
- **Datas.** As colunas são `criado_em` e `atualizado_em` (o card cita `created_at` e `updated_at`), para seguir o padrão em português do banco e usar o trigger `marcar_atualizado_em`, que já existia.
- **Inativar em vez de excluir.** Para tirar uma área de uso, mude `ativo` para `false`: as categorias continuam ligadas a ela. O banco recusa apagar área com categoria (`ON DELETE RESTRICT`); área sem categoria ainda pode ser apagada. Um trigger impede que área inativa receba categoria, seja nova ou vinda de outra área. Reativada, ela volta a aceitar.
- **Acesso.** Em `areas_atendimento`, quem está logado (`authenticated`) lê pela RLS, e a escrita é revogada de `anon` e `authenticated`; `anon` também não lê. Em `categorias`, a RLS não tem política de escrita, então quem está logado não troca a área de uma categoria. A manutenção é feita por migração ou pelo acesso administrativo ao banco.
- **Dados fixos.** As 11 áreas e o vínculo das 13 categorias ficam na migração, e não no seed, porque o sistema precisa deles em qualquer ambiente.

### O que os testes cobrem

| Arquivo em `tests/` | Cobertura |
| --- | --- |
| `01_areas_tabela` | Estrutura e RLS ligada; criação (área nova começa ativa); edição (`atualizado_em`); duplicidade de slug e de nome; dado inválido (nome nulo, vazio ou só com espaços, slug fora do formato) |
| `02_areas_acesso` | Bloqueio de escrita: `anon` não lê nem insere; logado lê, mas não insere, atualiza nem apaga |
| `03_areas_catalogo` | Catálogo com exatamente as 11 áreas, todas ativas |
| `04_categorias_area` | Integridade: chave estrangeira, as 13 categorias nas áreas aprovadas e só "Resíduos e saneamento" sem categoria |
| `05_categorias_area_obrigatoria` | Integridade e dado inválido: categoria sem área é recusada |
| `06_areas_bloqueios` | Integridade e edição: exclusão, inativação, reativação e ligação de categoria a área inativa |
| `07_consulta_categoria_area` | Consulta: logado lê as 13 categorias com a área de cada uma |
| `08_categorias_area_acesso` | Bloqueio de escrita: logado não troca a área de uma categoria |

## Classificação das ocorrências (ORB-87)

Definida em `migrations/20261201012026_sugestao_categoria.sql`. O contrato das rotas (`POST /ocorrencias/{numero}/sugestao-categoria` e `PATCH /ocorrencias/{numero}/categoria`) está no comentário "Contrato — sugestão de categoria" do ORB-87, no Linear. As rotas entram na etapa 2, depois do ORB-73.

| `classificacao` | Significado |
| --- | --- |
| `a_classificar` | Sem sugestão válida: a IA ainda não rodou, falhou, ficou em dúvida ou respondeu fora do catálogo |
| `sugerida` | A IA sugeriu e aguarda o síndico |
| `confirmada` | O síndico aceitou a sugestão |
| `corrigida` | O síndico escolheu outra categoria, ou classificou à mão uma ocorrência sem sugestão |

`a_classificar` é diferente da categoria `outros`: "Outros" é uma categoria válida do catálogo.

### Decisões de modelagem

- **Colunas em `ocorrencias`, não uma tabela à parte.** Estado, sugestão (`sugestao_categoria`, `sugestao_motivo`, `sugestao_modelo`, `sugerida_em`), decisão (`categoria`, `classificada_por`, `classificada_em`) e tentativas (`sugestao_tentativas`, `sugestao_tentada_em`) ficam na mesma linha. Assim um único lock protege a decisão contra a sugestão, e a fila não ganha join. Fica guardada só a última sugestão; o histórico de chamadas da IA vai para a telemetria em log.
- **`categoria` é a categoria final.** Fica nula até o síndico decidir e perdeu o padrão `'outros'`. Toda ocorrência nova nasce em `a_classificar`.
- **Estado coerente garantido por `CHECK`.** `a_classificar` não tem sugestão nem categoria; `sugerida` tem sugestão e não tem categoria; `confirmada` tem categoria igual à sugestão; `corrigida` tem categoria diferente da sugestão (ou nenhuma sugestão). Sugestão sempre vem com motivo e data; decisão sempre vem com data.
- **Dados existentes.** A migração passou todas as ocorrências para `a_classificar`, com `categoria` nula: o `'outros'` gravado até aqui era o valor padrão, não a decisão de alguém. O `atualizado_em` não muda: o trigger dele fica desligado só nesse `UPDATE`, que é ajuste de esquema e não edição de alguém. O `seed.sql` monta a própria mistura dos quatro estados para a demo.
- **`registrar_ocorrencia` com a mesma assinatura.** A API ainda envia `p_categoria`. O valor não é mais gravado, mas um slug fora do catálogo continua recusado com o mesmo erro de antes (`23503`), que a API traduz para 400. O morador também perdeu o `GRANT INSERT` em `categoria`.
- **Fila sem perder linhas.** `fila_ocorrencias` usa `LEFT JOIN` nas categorias. As colunas antigas ficam na mesma ordem; `categoria` passa a ser o nome da categoria final (ou nulo), e entram `classificacao`, `categoria_slug`, `sugestao_slug`, `sugestao_nome` e `sugestao_motivo`.
- **Primeiras funções `SECURITY DEFINER` do repositório.** As colunas da classificação não têm `GRANT` para ninguém, então a gravação passa por duas funções que rodam com o dono da tabela e conferem, por dentro, o vínculo de quem chama. As duas usam `SET search_path = ''` e nomes qualificados, para nenhum objeto criado por outra pessoa entrar no lugar dos nossos. Só `authenticated` executa; `anon` e `PUBLIC` não.
  - `registrar_sugestao_categoria(numero, slug, motivo, modelo)`: quem registrou a ocorrência (com vínculo ativo) ou o síndico do condomínio. O síndico entra para a futura rede de segurança na abertura da fila. `slug` nulo = a IA não sugeriu: só registra a tentativa. Só grava se a ocorrência ainda estiver em `a_classificar`; senão não mexe em nada e devolve o estado atual (idempotente). Motivo acima de 300 caracteres é cortado.
  - `classificar_ocorrencia(numero, slug)`: só o síndico do condomínio. O mesmo slug da sugestão confirma; outro slug, ou nenhuma sugestão, corrige. O síndico pode rever a própria decisão; a sugestão original não muda.
  - Erros: `P0002` = número não encontrado (404), `42501` = sem acesso (403), `23503` = categoria fora do catálogo (400), `22023` = sugestão sem motivo (400).
- **Sugestão nunca sobrescreve a decisão humana**, em três camadas: (1) a função trava a linha (`FOR UPDATE`) e só grava com `classificacao = 'a_classificar'`, de modo que uma decisão chegando ao mesmo tempo faz a sugestão esperar e depois desistir; (2) o trigger `proteger_classificacao` recusa, em qualquer `UPDATE`, trocar uma sugestão já gravada ou voltar uma decisão para `a_classificar`/`sugerida`; (3) o `CHECK` de coerência. O pgTAP roda numa transação só e não simula duas sessões; a concorrência real foi conferida à mão com duas sessões `psql` (a sugestão esperou a decisão e devolveu `corrigida` sem gravar nada).
- **Rede de segurança na abertura da fila.** Implementada no ORB-98 (seção abaixo). `sugestao_tentada_em` nulo marca as pendentes que nunca foram tentadas, e o índice parcial `idx_ocorrencias_a_classificar` acelera essa busca.
- **Configuração de categorias por condomínio.** Ainda não existe. Quando existir, a validação do slug nas duas funções é o lugar de aplicá-la.

### Risco aceito: sugestão gravada sem passar pela IA

A chave publishable é pública, então o morador consegue chamar `/rest/v1/rpc/registrar_sugestao_categoria` direto, com o próprio token, e gravar uma "sugestão" escrita por ele. O alcance é pequeno: só no relato dele, só enquanto estiver em `a_classificar`, só com slug do catálogo, e o síndico continua decidindo. Dois efeitos da chamada direta, para levar em conta na avaliação e na rede de segurança futura:

- **Quem chama escolhe o `modelo`.** Uma sugestão inventada pode se passar pela da IA na comparação dos modelos. A avaliação deve cruzar com a telemetria da API (que registra cada chamada real à IA), e não confiar só em `sugestao_modelo`.
- **Uma chamada com `slug` nulo marca a ocorrência como já tentada.** A rede de segurança, se filtrar só por `sugestao_tentada_em IS NULL`, vai pular essa ocorrência. Ela continua em `a_classificar` e o síndico classifica à mão, que é o caminho aceito no contrato.

Fechar esse caminho exigiria que só a API pudesse gravar a sugestão, e as opções para isso custam mais do que o risco:

- **`service_role` na API: proibida no projeto.** Ela ignora a RLS por completo: qualquer falha de autorização na API vira vazamento entre condomínios, uma chave vazada abre o banco inteiro sem expirar, e os testes de acesso deste README deixam de valer para o caminho real.
- **Papel próprio no Postgres**, só com `EXECUTE` nesta função, com a API conectando direto no banco: exige um driver do Postgres, que é dependência nova na API (precisa de acordo do time).
- **JWT assinado pela API com um papel próprio:** exige o JWT secret do projeto, tão sensível quanto a `service_role`.

Se o time decidir fechar esse caminho, o papel próprio no Postgres é a opção mais segura.

### O que os testes cobrem

| Arquivo em `tests/` | Cobertura |
| --- | --- |
| `11_classificacao_estrutura` | Ocorrência nova nasce em `a_classificar` mesmo com categoria no pedido; categoria inválida no registro (400); morador não grava `categoria` direto; fila com todas as ocorrências (geral e do síndico); morador vê na fila só os próprios relatos, com as colunas antigas; fila continua `security_invoker`; estados incoerentes recusados pelo `CHECK` |
| `12_sugestao_categoria` | Categoria válida (estado, nome e motivo) e inválida; sugestão sem motivo; ausência de sugestão (tentativas registradas); repetição não sobrescreve; número inexistente ou malformado; outro morador do Vista, síndico e morador do Aurora e `anon` bloqueados; síndico do condomínio pode sugerir; fila mostra a sugestão; nenhuma ocorrência duplicada |
| `13_decisao_sindico` | Morador tentando confirmar; síndico do Aurora no Vista; confirmar (mesmo slug) e corrigir (outro slug) guardando a sugestão; classificação à mão sem sugestão; slug inválido ou vazio; sugestão atrasada depois da decisão (com e sem slug) não muda nada; síndico revê a decisão; fila mostra a decisão; quem decidiu e quando |
| `14_classificacao_bloqueios` | Bloqueio de escrita direta (morador e síndico) no estado, na categoria e na sugestão; o síndico também não muda o `status` direto (ORB-116); função auxiliar não executável; trigger protege a decisão e a sugestão mesmo num `UPDATE` do dono da tabela |

## Recuperação das sugestões pendentes ao abrir a fila (ORB-98)

Definida em `migrations/20261202135455_reserva_sugestoes_pendentes.sql`. Recupera a primeira sugestão das ocorrências que nunca tiveram tentativa, quando o morador saiu da página antes de o front pedir a sugestão. É o primeiro processamento em segundo plano do Aciona e não usa fila de trabalho, worker nem cron: quando um síndico abre a primeira página da fila, a API reserva aqui um lote pequeno e chama a IA depois de responder. A parte da API está no [README da API](../api/README.md#recuperação-das-sugestões-pendentes-orb-98).

### Decisões de modelagem

- **`reservar_sugestoes_pendentes(condominio_id, limite = 5)`**, `SECURITY DEFINER` com `SET search_path = ''`, como as do ORB-87. Só o síndico do condomínio executa (conferido por dentro; `42501` para os outros). `anon` e `PUBLIC` não executam. Devolve os números reservados, das mais antigas para as mais novas.
- **Elegível:** do condomínio pedido, em `a_classificar`, com `sugestao_tentada_em` nulo e criada há mais de 2 minutos. A janela evita a corrida com a chamada que o front faz logo depois do registro, porque a rota do ORB-87 só registra a tentativa depois da resposta da IA. A rota do ORB-87 não mudou.
- **Reserva antes de chamar a IA, numa operação só.** A função escolhe as linhas com `FOR UPDATE SKIP LOCKED` e preenche `sugestao_tentada_em` no mesmo comando. Duas abas, ou duas aberturas, não pegam a mesma ocorrência: uma reserva ao mesmo tempo pula as linhas que a outra está reservando, e a seguinte já as encontra com data.
- **A reserva marca a data, não soma tentativa.** O contador `sugestao_tentativas` continua sendo somado só pela `registrar_sugestao_categoria`, depois da resposta da IA, e fica em 1. A função do ORB-87 não mudou.

  | Situação | `sugestao_tentativas` | `sugestao_tentada_em` |
  | --- | --- | --- |
  | Nunca tentada (elegível) | 0 | nulo |
  | Reservada, e a IA respondeu ou falhou | 1 | hora da gravação |
  | Reservada, mas a API caiu no meio | 0 | hora da reserva |
  | Reservada, e o síndico decidiu antes da gravação | 0 | hora da reserva; a decisão fica (a função do ORB-87 só grava em `a_classificar`) |

  Data preenchida com contador 0 quer dizer "reservada, mas sem gravação". No ORB-98, essa ocorrência não voltava ao lote; desde o ORB-102, ela volta depois de 30 minutos, sem contar como tentativa ([seção abaixo](#nova-tentativa-e-prioridade-no-lote-orb-102)).
- **Limite de 1 a 5, conferido também no banco** (`22023` fora disso). Sem o teto, um síndico chamando a função direto poderia marcar todas as pendentes de uma vez, e elas perderiam a sugestão.

### Fica de fora

- **Nova tentativa** para ocorrências que já tiveram tentativa, por exemplo quando a IA falhou na chamada do morador. Feita no ORB-102 ([seção abaixo](#nova-tentativa-e-prioridade-no-lote-orb-102)), que também mudou o retorno da reserva para tarefas.
- **Configuração de IA por condomínio (ORB-63):** vale a global. Com a IA desligada, a API não reserva nada.
- **Risco aceito:** o síndico pode chamar a função direto, com a chave publishable, sem a API chamar a IA depois. Cada chamada marca até 5 tarefas do próprio condomínio como reservadas, e elas só voltam ao lote 30 minutos depois (ORB-102). Não afeta outro condomínio nem a decisão humana.

### O que os testes cobrem

| Arquivo em `tests/` | Cobertura |
| --- | --- |
| `15_reserva_sugestoes` | `anon`, morador e síndico de outro condomínio não reservam; limite 0 e 6 recusados; o lote traz até 5 elegíveis, das mais antigas; a segunda reserva não repete nenhuma; criada há menos de 2 minutos, já tentada, sugerida e decidida ficam fora; cada condomínio reserva só as próprias; a reserva marca a data sem somar tentativa; depois da gravação a contagem é 1, com ou sem sugestão; decisão do síndico entre a reserva e a gravação é preservada |

O pgTAP roda numa sessão só. A concorrência real foi conferida à mão com duas sessões `psql` ao mesmo tempo: a primeira reservou 2 e esperou 3 s antes do `COMMIT`; a segunda não esperou e reservou outras 2, sem repetir nenhuma.

## Perfis, contas bloqueadas, áreas do vínculo e papel prestador (ORB-60)

Migrações `20261202164935_criar_perfis.sql`, `20261202170500_conta_ativa.sql`, `20261202180000_classificacao_exige_conta_ativa.sql`, `20261202190000_papel_prestador.sql`, `20261202200000_sugestao_recusa_prestador.sql`, `20261202210000_reserva_exige_conta_ativa.sql`, `20261202220000_vinculos_areas.sql` e `20261202230000_pessoas_elegiveis.sql`. A decisão sobre as funções que dão acesso a dados está na [decisão 0001](../docs/decisoes/0001-acesso-ao-banco.md). A rota que lê as pessoas elegíveis está em [CONTRATOS.md](../api/CONTRATOS.md#get-condominioscondominio_idpessoas-elegiveis).

### Decisões de modelagem

- **Perfil (`perfis`)**: uma linha por conta do Supabase Auth (`id` é a chave de `auth.users`, apagada junto com ela), com `nome_completo` e `telefone` opcional. Cada pessoa lê só o próprio perfil; ninguém grava pela API (a equipe grava por SQL). Não há `atualizado_em`, de propósito. O nome de outra pessoa chega ao síndico só por função (`pessoas_elegiveis`, `listar_responsaveis`, `encaminhamento_da_ocorrencia`, `registro_da_ocorrencia`, `historico_da_ocorrencia` e `incidentes_ativos`). A conclusão devolve o nome de quem concluiu também ao responsável que concluiu (`concluir_ocorrencia`), porque é o próprio nome dele. O telefone sai só em `pessoas_elegiveis` (ORB-65), e o e-mail não sai em nenhuma.
- **Um papel de acesso por pessoa em cada condomínio**: `morador`, `sindico` ou `prestador` (`vinculos.papel`). Quem mora e presta serviço no mesmo condomínio fica como `morador`; a habilidade de prestar serviço é a área (abaixo), não o papel.
- **Papel `prestador`**: não lê nem registra ocorrências, no banco (as políticas de `ocorrencias` aceitam só `morador` e `sindico`, e `registrar_sugestao_categoria` recusa o prestador) e na API (`GET /ocorrencias` responde 403 `sem_acesso`). As políticas do síndico não mudaram. O prestador continua lendo o próprio vínculo e o próprio condomínio, porque a API precisa do papel; o front ainda não trata esse papel (a jornada é do ORB-99).
- **Áreas do vínculo (`vinculos_areas`)**: associam áreas do catálogo (ORB-55) ao vínculo, pela chave `(usuario_id, condominio_id, area_id)`. Chave composta para `vinculos` com `ON DELETE CASCADE` (apagar o vínculo apaga as áreas) e para `areas_atendimento` com `RESTRICT` (área em uso não se apaga). Uma pessoa pode ter várias áreas num vínculo e áreas diferentes em condomínios diferentes. A associação vale para qualquer papel e não muda o papel de acesso. RLS ligada e sem nenhum acesso direto para `authenticated`: a leitura é pela função `pessoas_elegiveis`, e a escrita é da equipe, por SQL.
- **Só áreas ativas contam.** Uma área inativa não recebe associação nova (gatilho `impedir_area_inativa_no_vinculo`), não aparece na lista de áreas de ninguém e, se for a única da pessoa, tira a pessoa da lista de elegíveis. As associações que já existiam ficam gravadas, e a área reativada volta. A regra vem do ORB-54 (área inativa sai de uso). O gatilho é separado do `impedir_area_inativa` do ORB-55 só porque a mensagem é outra: reaproveitá-lo exigiria trocar uma função já publicada.
- **Elegível** é quem tem pelo menos uma área ativa no vínculo daquele condomínio e tem perfil, em qualquer papel e mesmo com a conta bloqueada (a elegibilidade não depende do login).
- **`pessoas_elegiveis(condominio_id, busca = NULL, area_id = NULL, area_primeiro = NULL)`**: `SECURITY DEFINER` com `SET search_path = ''`, `STABLE`, só `authenticated` executa. Confere por dentro que quem chama é síndico daquele condomínio e que a conta está ativa; `42501` para os outros, inclusive para condomínio que não existe. Devolve `usuario_id`, `nome_completo`, `papel`, `areas` (id e nome), `telefone` e `atende_area`, em ordem de nome, com a busca por parte do nome. `area_id` traz só quem atende a área; `area_primeiro` traz todos, com quem a atende na frente (ORB-116). `atende_area` serve à ordem. A paginação e o total vêm do PostgREST (`limit`, `offset`, `Content-Range`).

### Conta bloqueada

- **Login**: bloquear uma conta é preencher `auth.users.banned_until`. O Supabase recusa o login (`user_banned`) e a renovação da sessão.
- **Dados**: o `banned_until` não derruba o token que já foi emitido, que continua valendo no PostgREST até expirar. Por isso o banco confere por conta própria: `conta_ativa()` (`SECURITY DEFINER`, `STABLE`, `search_path` vazio, só `authenticated`) diz se `banned_until` é nulo ou já passou, e uma política `RESTRICTIVE` em `vinculos` (`"vinculos: conta ativa"`) esconde os vínculos de quem está bloqueado. As políticas que consultam `vinculos` herdam o bloqueio. As funções `SECURITY DEFINER` não herdam, então cada uma chama `public.conta_ativa()` depois de conferir o vínculo (`registrar_sugestao_categoria`, `classificar_ocorrencia`, `reservar_sugestoes_pendentes`, `pessoas_elegiveis`, `definir_responsavel`, `desassociar_responsavel`, `listar_responsaveis`, `registrar_sugestao_prioridade`, `encaminhar_ocorrencia`, `encaminhamento_da_ocorrencia`, `registro_da_ocorrencia`, `historico_da_ocorrencia`, `concluir_ocorrencia`, `andamento_das_ocorrencias`, `minhas_ocorrencias`, `prioridade_vigente_da_ocorrencia` e `revisar_prioridade`; `encaminhamento_da_ocorrencia`, `registro_da_ocorrencia`, `historico_da_ocorrencia`, `andamento_das_ocorrencias`, `minhas_ocorrencias` e `prioridade_vigente_da_ocorrencia`, que complementam uma consulta já autorizada, não devolvem linha em vez de recusar, e `concluir_ocorrencia` e `revisar_prioridade` recusam a conta bloqueada com `P0002`, como um número que não existe; e, do agrupamento, `registrar_sugestao_agrupamento`, `confirmar_sugestao_agrupamento`, `rejeitar_sugestao_agrupamento` e `incidentes_ativos`, que recusam com `42501`). A regra está na decisão 0001.
- **Cadastro público desligado** (`enable_signup = false` em `config.toml`): só a equipe cria contas. Isso vale para o banco local; na nuvem o ajuste é do painel (Authentication, Sign In / Providers), e o teste de acesso se repete depois de publicar.

### Procedimento da equipe

1. **Criar a conta**: no painel do Supabase, Authentication, Users, Add user, com e-mail e senha e a opção de confirmação automática (Auto Confirm User) marcada. Não há cadastro pela API.
2. **Criar o perfil**: `INSERT INTO perfis (id, nome_completo, telefone)`, com o `id` da conta criada. Sem perfil a pessoa não aparece como elegível.
3. **Criar o vínculo**: `INSERT INTO vinculos (usuario_id, condominio_id, papel)` com `morador`, `sindico` ou `prestador`.
4. **Associar as áreas** (se a pessoa pode ser responsável): `INSERT INTO vinculos_areas (usuario_id, condominio_id, area_id)`, só com áreas ativas.
5. **Bloquear**: no painel, na conta, Ban user. Os dados dela somem para a API (vínculos e funções) e o login é recusado. A pessoa continua elegível.
6. **Liberar**: Unban user, que zera `banned_until`.

### O que os testes cobrem

| Arquivo em `tests/` | Cobertura |
| --- | --- |
| `16_perfis` | Estrutura e restrições do perfil (nome obrigatório, telefone opcional, sem e-mail nem nascimento); RLS ligada; cada pessoa lê só o próprio; sem criar, mudar nem apagar pela API; `anon` não lê; apagar a conta apaga o perfil |
| `17_conta_ativa` | `conta_ativa()` só para `authenticated`; conta bloqueada com token válido não lê vínculo, condomínio nem fila e não registra; o `status` não muda por `UPDATE` direto, com a conta bloqueada ou não; bloqueio vencido vale como ativo; desbloqueada volta ao normal; conta que não existe no Auth não é ativa |
| `18_classificacao_conta_ativa` | `registrar_sugestao_categoria` e `classificar_ocorrencia` recusam conta bloqueada |
| `19_seed_perfis` | O seed traz perfil de cada conta (10), a conta provisionada bloqueada e sem vínculo, o prestador bloqueado do Vista com Elétrica e Hidráulica, a moradora com uma área, o prestador ativo só no Vista e a Ana (prestadora no Vista, moradora no Aurora), os dois sem área; o João, prestador ativo só no Vista, com Elétrica; o síndico vê as três pessoas elegíveis |
| `20_papel_prestador` | O prestador não lê nem registra ocorrências, mesmo com conta ativa; morador e síndico seguem iguais |
| `21_sugestao_recusa_prestador` | A sugestão de categoria recusa o prestador, inclusive no caminho de quem registrou o relato |
| `22_reserva_conta_ativa` | `reservar_sugestoes_pendentes` recusa conta bloqueada; o prestador não a alcança |
| `23_vinculos_areas` | Várias áreas por vínculo e áreas diferentes por condomínio; qualquer papel; cascata ao apagar o vínculo; área repetida, inexistente ou sem vínculo recusadas; área inativa não recebe associação nova; sem acesso direto |
| `24_pessoas_elegiveis` | O síndico vê só o próprio condomínio; morador, prestador, conta bloqueada, outro condomínio, condomínio inexistente e nulo, e `anon` são recusados; pessoa bloqueada aparece e quem não tem área não; busca e ordem; só áreas ativas contam; a moradora com área aparece e mantém o acesso de morador |

## Responsáveis por área e condomínio (ORB-57)

Migrações `20261203020705_designacoes_responsavel.sql`, `20261203021615_definir_e_desassociar_responsavel.sql`, `20261203022120_fechar_designacao_e_listar_responsaveis.sql` e `20261203022511_listagem_mostra_a_designacao_aberta.sql`. As rotas que usam estas funções estão em [CONTRATOS.md](../api/CONTRATOS.md); as decisões deste card, na [decisão 0003](../docs/decisoes/0003-responsavel-por-area.md).

`vinculos_areas` (ORB-60) diz quem **pode** atender uma área num condomínio. `designacoes_responsavel` diz quem **é** o responsável: um por área e condomínio, com histórico.

### Decisões de modelagem

- **Uma linha por período.** `designacoes_responsavel` guarda condomínio, área, pessoa, `inicio_em`, `designado_por` e, quando termina, `fim_em`, `fim_motivo` (`substituida`, `desassociada` ou `perdeu_area`) e `encerrado_por`. Trocar o responsável fecha a linha e abre outra no mesmo instante; desassociar só fecha. Nada se apaga: um gatilho barra o `DELETE` e qualquer `UPDATE` que não seja fechar uma linha aberta, para qualquer papel do banco. A única exceção é o `SET NULL` de `designado_por` e `encerrado_por` quando o Auth apaga a conta de quem agiu.
- **Sem duplicidade.** Um índice único parcial (`condominio_id`, `area_id` onde `fim_em` é nulo) permite um responsável aberto por condomínio e área. A mesma pessoa pode responder por várias áreas e por áreas de condomínios diferentes.
- **Sem chave para `vinculos` nem `vinculos_areas`.** Com `CASCADE`, apagar o vínculo levaria o histórico junto. A elegibilidade é conferida ao gravar (`pessoa_elegivel_na_area`) e, ao perder a área, a designação é fechada (abaixo). `usuario_id` aponta para o Auth com `RESTRICT`: quem já foi designado não se apaga do Auth sem decisão da equipe sobre o histórico.
- **Elegível para aquela área**, não só "no condomínio": a pessoa precisa ter a área ativa no vínculo daquele condomínio e ter perfil, em qualquer papel e mesmo com a conta bloqueada (a designação não concede acesso). É a mesma regra de `pessoas_elegiveis`, escrita uma vez em `pessoa_elegivel_na_area`, função interna que ninguém de fora executa. Pessoa de outro condomínio, sem perfil ou que não existe recebe o mesmo `22023`, para ninguém descobrir quem existe em outro condomínio.
- **Perdeu a área, deixa de ser responsável.** Um gatilho em `vinculos_areas` fecha a designação aberta com `perdeu_area` quando a área é apagada (inclusive pelo `CASCADE` de quem apaga o vínculo) ou quando a pessoa, o condomínio ou a área da linha muda. **Recuperar a área não traz a designação de volta**: voltar sozinha seria uma designação sem autor, e o ORB-19 exige autor e data em cada mudança. O síndico designa de novo, se quiser. `encerrado_por` leva `auth.uid()` quando há sessão e fica nulo quando a equipe mexe direto no banco.
- **Área inativa.** O ORB-54 só impede associações novas e preserva o histórico: `definir_responsavel` recusa a área inativa (`23514`), a designação aberta não se fecha nem se apaga, `desassociar_responsavel` continua possível, e `listar_responsaveis` omite a área (como o `GET /areas`). Reativada a área, a designação volta à listagem como estava.
- **A listagem mostra a designação aberta como está no banco.** Esconder quem ficou sem perfil deixaria a tela com "sem responsável" e travaria a troca em `23505` (a versão nula não é a aberta). Sem perfil, o responsável vem com `nome_completo` nulo; o front decide como mostrá-lo (ORB-58).
- **Nada de telefone nem e-mail** nas respostas. O histórico fica só no banco, sem rota: o ORB-58 não pede tela de histórico.
- **Ocorrências não mudam.** Nenhuma função toca em `ocorrencias`, então alterar a configuração nunca reatribui uma ocorrência já encaminhada. A sugestão de responsável por ocorrência é do ORB-20.
- **Acesso.** RLS ligada e `REVOKE ALL` para `anon` e `authenticated`: ninguém lê nem grava a tabela direto. As funções `SECURITY DEFINER` (`definir_responsavel`, `desassociar_responsavel`, `listar_responsaveis`) usam `search_path` vazio, conferem que quem chama é síndico daquele condomínio, depois chamam `public.conta_ativa()` (decisão 0001), e só `authenticated` executa.

### Concorrência e repetição

- O pedido de `definir_responsavel` traz `p_designacao_atual_id`: a designação que o cliente viu, ou nulo se a área estava sem responsável. A linha aberta é travada com `FOR UPDATE` e conferida com ele; se mudou, a função recusa com `23505`. O índice único parcial recusa com o mesmo `23505` quando duas sessões abrem a área ao mesmo tempo.
- Pedir o que já é verdade não muda nada (`alterado = false`): a mesma pessoa que já é a responsável, ou desassociar uma designação que já foi desassociada.
- Dentro do pgTAP, que roda numa sessão só, isso é provado pelos conflitos de versão antiga. A corrida entre duas sessões está em `docs/evidencias/2026-12-02-orb-57-corrida-de-duas-sessoes.txt`.

### Erros das funções

| Código | Quando |
| --- | --- |
| `42501` | não é síndico do condomínio (inclusive condomínio que não existe) ou a conta não está ativa |
| `P0002` | a área não existe, ou a designação não é daquela área e daquele condomínio |
| `23514` | a área está inativa e não aceita responsável |
| `22023` | a pessoa não é elegível para a área neste condomínio |
| `23505` | o responsável da área mudou desde o que o cliente viu |

### Dados de demonstração (seed)

No Vista, a Elétrica é do prestador (conta bloqueada, que pode ser responsável) e a Jardinagem da moradora, designadas pelo síndico do Vista; a Hidráulica fica sem responsável. O Aurora não tem nenhum, para mostrar o estado vazio e o isolamento. Os testes que controlam as próprias designações desligam o gatilho do histórico só dentro da transação para limpar o que o seed trouxe.

### O que os testes cobrem

| Arquivo em `tests/` | Cobertura |
| --- | --- |
| `25_designacoes_responsavel` | Estrutura, RLS e sem acesso direto; um aberto por condomínio e área; coerência do fim; histórico imutável (`DELETE` e `UPDATE` barrados, só se fecha); contas apagadas e `RESTRICT` |
| `26_pessoa_elegivel_na_area` | Elegibilidade: área no vínculo, outro condomínio, sem perfil, conta bloqueada, qualquer papel, área inativa |
| `27_definir_responsavel` | Associar, repetir, substituir, conflito de versão, várias áreas, não elegíveis, conta bloqueada, área inexistente e inativa, 6 recusas de acesso, isolamento Vista × Aurora e ocorrências intactas |
| `28_desassociar_responsavel` | Desassociar, repetir, conflito, designação de outra área ou condomínio, área inativa, recusas de acesso e isolamento |
| `29_responsavel_perde_a_area` | Fechamento por `perdeu_area` (apagar, trocar a chave, `CASCADE` do vínculo), a designação que não volta, o autor do fechamento e a área inativa que não fecha nada |
| `30_listar_responsaveis` | Uma linha por área ativa, ordem, histórico fora, conta bloqueada, isolamento, área inativa omitida e de volta, perda da área, responsável sem perfil que ainda pode ser trocado e recusas de acesso |
| `31_seed_designacoes` | Os responsáveis de demonstração do seed e o que cada síndico vê |

## Complementos da ocorrência (ORB-83)

Definido em `migrations/20261204024345_complementos_ocorrencia.sql`. O contrato de envio está em [CONTRATOS.md](../api/CONTRATOS.md#post-ocorrencias).

### Decisões de modelagem

- **Tabela própria em vez de concatenar em `ocorrencias.descricao`.** `complementos_ocorrencia` guarda até 2 pares por ocorrência (`ordem` 1 e 2, com `UNIQUE (ocorrencia_id, ordem)`), `pergunta` (até 160 caracteres) e `resposta` (até 500 caracteres), ambos não vazios após `btrim`. A descrição original do morador fica intacta em `ocorrencias.descricao` (até 2000 caracteres), sem estourar o limite nem misturar pergunta gerada pela IA com o texto original.
- **`ON DELETE CASCADE` em `ocorrencia_id`.** Se uma ocorrência for apagada no banco, os complementos vinculados seguem junto.
- **Imutabilidade e RLS (`SECURITY INVOKER`).** `RLS` ligada, sem acesso para `anon`, sem `UPDATE` nem `DELETE` para `authenticated`, e `INSERT` liberado por coluna (`ocorrencia_id`, `ordem`, `pergunta`, `resposta`). A política de `SELECT` herda as políticas de `ocorrencias` (morador vê só os próprios relatos, síndico vê os do condomínio, `prestador` e conta bloqueada não veem nada). A política de `INSERT` exige ocorrência criada pelo próprio usuário (`criado_por = auth.uid()`), em status `'registrada'` e na mesma transação (`criado_em = now()`), bloqueando inserções diretas posteriores pela API REST do Supabase.
- **`registrar_ocorrencia` atualizada sem sobrecarga ambígua.** A migração remove a assinatura antiga de 6 argumentos antes de criar a de 7 parâmetros com `p_complementos JSONB DEFAULT NULL` (`REVOKE` de `PUBLIC` e `anon`, `GRANT` só para `authenticated`). A função valida formato, quantidade (0–2) e comprimentos com `23514` antes de gravar, corta espaços e quebras de linha das pontas (`btrim(..., E' \t\n\r\f\v')`) e só grava os complementos na criação da ocorrência (`ja_existia = false`): no reenvio idempotente com o mesmo `id_solicitacao`, não duplica nem sobrescreve os complementos existentes.

### Fica de fora

- **Exibição dos complementos para o síndico** (`GET /ocorrencias` e `fila_ocorrencias`), aguardando definição de apresentação com o time.
- **Uso dos complementos na sugestão de categoria (`ORB-87`)**, que hoje continua lendo apenas `local` e `descricao`.

### O que os testes cobrem

| Arquivo em `tests/` | Cobertura |
| --- | --- |
| `32_complementos_ocorrencia` | Estrutura, RLS e privilégios por coluna; assinatura única de `registrar_ocorrencia`; retrocompatibilidade sem complementos ou com lista vazia; gravação de 1 e 2 pares preservando `descricao` intacta; reenvio idempotente sem duplicar nem sobrescrever; recusas `23514`/`22001` e `23505` (função e tabela); isolamento entre moradores e condomínios (Vista × Aurora), bloqueio de `prestador`, conta banida, `INSERT` direto posterior e `UPDATE`/`DELETE`; cascata ao apagar ocorrência |

## Prioridade sugerida (ORB-95)

Definida em `migrations/20261205175518_sugestao_prioridade.sql`. O contrato está em [CONTRATOS.md](../api/CONTRATOS.md#prioridade-sugerida-orb-95).

| `sugestao_prioridade` | Significado |
| --- | --- |
| nulo | Sem sugestão: não tentada, IA desligada, ou a IA falhou, demorou ou respondeu fora da escala |
| `urgente`, `alta`, `media`, `baixa` | O nível sugerido pela IA. `urgente` é só um rótulo: não reordena a fila nem avisa ninguém (escalar é o ORB-16) |
| `revisao_humana` | O relato não permite saber qual é o problema, ou falta um fato que pode levar a `alta` ou `urgente` (critérios do ORB-14). Fica no lugar do nível |

### Decisões de modelagem

- **Colunas em `ocorrencias`**, como a classificação do ORB-87: `sugestao_prioridade`, `prioridade_motivo`, `prioridade_modelo`, `prioridade_sugerida_em`, `prioridade_tentativas`, `prioridade_tentada_em` e `prioridade_base`. Nenhuma tem `GRANT` de `INSERT` ou `UPDATE`: só a função abaixo grava. Por isso não há gatilho de proteção como o `proteger_classificacao`.
- **Sugestão completa garantida por `CHECK`.** Com nível, sempre há motivo, data e base; sem nível, nenhum dos três. O nível fica na lista fechada da escala.
- **Tentativa separada da revisão humana.** Tentada sem sugestão (`prioridade_tentativas > 0`, `sugestao_prioridade` nulo) é falha temporária; `revisao_humana` é uma resposta da IA. A nova tentativa e o limite compartilhado de chamadas são do ORB-102.
- **Base do que foi analisado, em vez de `atualizado_em`.** O `atualizado_em` muda quando a categoria é classificada; a base não. `base_do_relato(id)` é o md5 de local, descrição e complementos (pergunta e resposta, em ordem). A função de gravação guarda a base que a API leu; a fila compara com a base atual e marca `prioridade_desatualizada`. Hoje ninguém edita o relato pela API (`ocorrencias` não tem `GRANT UPDATE`, e os complementos também não): a regra protege a edição que vier depois.
- **`relato_para_prioridade(id)`**, com o acesso de quem chama: local, descrição, complementos (`jsonb`, em ordem) e a base, numa leitura só. A RLS de `complementos_ocorrencia` já deixa o síndico do condomínio e o autor lerem; o prestador, a conta bloqueada e outro condomínio não recebem linha.
- **`registrar_sugestao_prioridade(numero, nivel, motivo, modelo, base)`**, `SECURITY DEFINER` com `SET search_path = ''`, com as regras de acesso da sugestão de categoria (`20261202200000_sugestao_recusa_prestador.sql`): síndico do condomínio, ou o autor com vínculo de morador ou síndico, e conta ativa. Trava a linha (`FOR UPDATE`) e:
  - não sobrescreve uma sugestão já gravada (devolve o estado atual, inclusive desatualizada);
  - com `nivel` nulo, registra só a tentativa;
  - com `base` diferente da atual (o relato mudou enquanto a IA respondia), descarta a resposta e registra só a tentativa.
  - Erros: `P0002` = número não encontrado (404), `42501` = sem acesso, `22023` = nível fora da escala, sem motivo ou sem base.
- **Fila.** `fila_ocorrencias` parte da versão do ORB-87; as colunas antigas ficam na mesma ordem e entram, no fim, `sugestao_prioridade`, `prioridade_motivo` e `prioridade_desatualizada`. A ordem da fila não muda. `base_do_relato` é executável por quem está logado porque a fila (`security_invoker`) a chama com o acesso de quem consulta.
- **Risco aceito**, o mesmo da categoria: com a chave publishable, o síndico ou o autor pode chamar `registrar_sugestao_prioridade` direto e gravar um nível escrito por ele, com a base atual. O alcance é o relato que ele já enxerga, e a sugestão continua sendo só um rótulo.

### Fica de fora

- Nova tentativa após falha e o limite de 5 chamadas compartilhado com a categoria: feitos no ORB-102 ([seção abaixo](#nova-tentativa-e-prioridade-no-lote-orb-102)).
- Nova análise de uma sugestão desatualizada.
- Decisão do síndico sobre a prioridade (ORB-15) e incidentes com vários relatos (ORB-90).

### O que os testes cobrem

| Arquivo em `tests/` | Cobertura |
| --- | --- |
| `33_sugestao_prioridade` | Colunas da fila e de `ocorrencias` (as antigas na mesma ordem); sem gravação direta; `anon` sem `EXECUTE`; auxiliar não executável; leitura do relato com complementos e base (md5); os quatro níveis e a revisão humana; repetição não sobrescreve; nível fora da escala, sem motivo e sem base; tentativa sem nível; número inexistente; outro morador, síndico do Aurora, prestador, conta bloqueada e `anon` não gravam nem leem; síndico do condomínio grava; a classificação de categoria não muda; descrição ou resposta complementar alterada marca desatualizada; resposta com base antiga descartada e contada como tentativa |

## Entrada do prestador e contas bloqueadas (ORB-111)

Sem migração: o banco já recusava o prestador e a conta bloqueada. O card acrescentou duas contas ao seed e um teste que prova os dois casos na mesma conta. Contas fictícias, senha de teste do seed, ativas e sem área (por isso não mudam as pessoas elegíveis):

| Conta | Perfil | Vínculos |
| --- | --- | --- |
| `prestador.ativo@teste.local` | Pedro Prestador Ativo | prestador no Vista |
| `ana.vista.aurora@teste.local` | Ana Vista Aurora | prestadora no Vista e moradora no Aurora |

Um banco local que já existe recebe as duas contas rodando só esse trecho do `seed.sql` (as inserções têm `ON CONFLICT DO NOTHING`), sem `db reset`.

### O que os testes cobrem

| Arquivo em `tests/` | Cobertura |
| --- | --- |
| `34_mesma_conta_papeis_diferentes` | A mesma conta com dois papéis: prestadora no Vista e moradora no Aurora lê e registra no Aurora e é recusada no Vista (`registrar_ocorrencia`, `ocorrencias` e `fila_ocorrencias`); bloqueada, perde vínculos, condomínios, ocorrências e o registro, com o token antigo; liberada, volta conforme os vínculos e o Vista continua recusado |

## Prestador de Elétrica no seed (ORB-118)

Sem migração. Conta fictícia, com a senha de teste do seed, para a validação do encaminhamento: o síndico delega a uma pessoa que consegue entrar. A Elétrica do Vista continua designada ao prestador bloqueado.

| Conta | Perfil | Vínculos |
| --- | --- | --- |
| `prestador.eletrica@teste.local` | João Lima | prestador no Vista, com Elétrica |

Um banco local que já existe recebe a conta rodando no `seed.sql` o trecho das contas até as áreas do vínculo (as inserções têm `ON CONFLICT DO NOTHING`), sem `db reset`.

## Encaminhamento da ocorrência (ORB-116)

Definido em `migrations/20261207061215_encaminhamento_de_ocorrencias.sql`: o histórico `eventos_ocorrencia`, as funções `encaminhar_ocorrencia` e `encaminhamento_da_ocorrencia`, o `responsavel` na fila e a área em `pessoas_elegiveis`. As regras e o porquê estão na [decisão 0004](../docs/decisoes/0004-encaminhamento-da-ocorrencia.md); o contrato, em [CONTRATOS.md](../api/CONTRATOS.md#encaminhamento-da-ocorrência-orb-116).

### O que os testes cobrem

| Arquivo em `tests/` | Cobertura |
| --- | --- |
| `36_eventos_ocorrencia` | Estrutura, índice, RLS e sem acesso direto; histórico imutável (`DELETE` e `UPDATE` barrados, só o autor pode virar nulo); `RESTRICT` na ocorrência e no responsável |
| `37_encaminhar_ocorrencia` | Assumir (inclusive com o usuário nulo) e delegar; repetição sem segundo evento; outro responsável e resolvida (`23505`); não elegíveis com a mesma recusa; morador, prestador, outro condomínio, conta bloqueada e `anon` recusados |
| `38_responsavel_da_ocorrencia` | O síndico vê o responsável e o autor na fila e na função, com o desempate pela maior `id`; morador, prestador, outro condomínio e conta bloqueada não veem, sem erro; ocorrência sem encaminhamento continua na fila |
| `39_pessoas_elegiveis_area` | `area_id` filtra; `area_primeiro` ordena sem tirar ninguém; sem os dois, a lista de antes; área inativa ou inexistente |

A corrida entre duas sessões está em `docs/evidencias/2026-12-07-orb-116-corrida-encaminhamento.txt`.

## Peso de prioridade por categoria (ORB-119)

Definido em `migrations/20261207204357_peso_prioridade.sql`. Cada categoria do catálogo (ORB-55) ganha um peso de referência para a prioridade sugerida (ORB-95):

| Peso | Sinal | Categorias |
| --- | --- | --- |
| 0 | Neutro | `limpeza`, `barulho`, `lazer`, `jardim`, `outros` |
| 1 | Verificar dano ativo ou interrupção sem alternativa | `hidraulica`, `elevador`, `portaria`, `garagem` |
| 2 | Conferir sinais de risco físico | `eletrica`, `estrutura`, `gas`, `seguranca` |

### Decisões de modelagem

- **Coluna em `categorias`:** `peso_prioridade SMALLINT NOT NULL DEFAULT 0`, de 0 a 2. A migração só acrescenta a coluna e preenche os pesos 1 e 2 pelo `slug`; slugs, nomes, ordem e áreas não mudam. Categoria nova entra com peso 0.
- **Qual categoria vale:** `relato_para_prioridade` devolve também `categoria`, `categoria_nome` e `peso_prioridade`, pela regra `COALESCE(categoria, sugestao_categoria)`: a decidida pelo síndico (confirmada ou corrigida), senão a sugerida pela IA. Sem nenhuma, categoria nula e peso 0.
- **Categoria usada na análise:** `registrar_sugestao_prioridade` ganhou `p_categoria` (opcional) e grava em `ocorrencias.prioridade_categoria` só junto com uma sugestão válida. Na tentativa sem nível, com a base diferente ou com sugestão já gravada, não grava. Categoria fora do catálogo é recusada com `22023`. A função não confere se a categoria ainda é a vigente: guarda o que a análise viu, e gravar uma categoria qualquer pela RPC é o mesmo risco aceito para o nível (ORB-87).
- **A categoria não entra na base** (`base_do_relato`). Se o síndico corrigir a categoria depois da análise, a prioridade não fica desatualizada; a ocorrência guarda em `prioridade_categoria` a categoria que valeu. Recalcular quando a categoria mudar ficou fora do ORB-102.
- **O peso entra no prompt só como dica.** A API manda o nome da categoria e o sinal do peso; o nível continua decidido pelos fatos do relato ([contrato](../api/CONTRATOS.md#prioridade-sugerida-orb-95)). O banco não usa o peso para calcular nada.
- **Assinaturas novas:** as duas funções foram recriadas (`DROP` e `CREATE`), com `EXECUTE` só para `authenticated`. A chamada de 5 argumentos continua valendo, porque `p_categoria` tem padrão nulo.

### O que os testes cobrem

| Arquivo em `tests/` | Cobertura |
| --- | --- |
| `35_peso_prioridade` | Tipo, não nulo, padrão 0 e limites do peso; os 13 pesos por `slug`; as 13 categorias nas mesmas áreas; FK e privilégios de `prioridade_categoria` e a regra de só existir com sugestão; assinatura antiga removida e `EXECUTE` só para `authenticated`; a categoria decidida, a só sugerida e nenhuma (peso 0) na leitura; a categoria gravada com a sugestão, nula sem categoria, sem gravar na tentativa sem nível, com base diferente ou na repetição; categoria fora do catálogo recusada; corrigir a categoria depois não muda a base nem deixa a prioridade desatualizada; síndico do Aurora, prestador, conta bloqueada e `anon` não gravam nem leem |

## Nova tentativa e prioridade no lote (ORB-102)

Definido em `migrations/20261207205940_nova_tentativa_ia.sql`. O lote da fila (ORB-98) passa a reservar tarefas de categoria e de prioridade e a dar uma nova tentativa depois de uma falha temporária. A parte da API está no [README da API](../api/README.md#recuperação-das-sugestões-pendentes-orb-98).

### Decisões de modelagem

- **Motivo da última falha, por tipo:** `sugestao_falha` e `prioridade_falha` (`temporaria` ou `permanente`), sem `GRANT` de escrita. Ficam nulas quando a última tentativa deu certo, inclusive `a_classificar` por falta de informação e `revisao_humana`, e quando nunca houve tentativa. O `CHECK` `ocorrencias_falha_sem_sugestao` impede falha junto com uma sugestão. Quem decide o tipo é a API (temporária: prazo, rede, HTTP 429 ou 5xx; permanente: outro 4xx ou resposta fora do schema).
- **As duas funções de gravação recebem `p_falha`** (opcional, `DROP` e `CREATE`, partindo dos corpos mais recentes): `registrar_sugestao_categoria` de `20261202200000_sugestao_recusa_prestador.sql` e `registrar_sugestao_prioridade` de `20261207204357_peso_prioridade.sql`. Falha fora da lista, ou junto com categoria ou nível, é recusada com `22023`. A resposta descartada porque o relato mudou não é falha: a tentativa conta, sem motivo.
- **`reservar_sugestoes_pendentes(condominio_id, limite = 5)`** passa a devolver `(numero, tipo, tentativa)`, com `DROP` e `CREATE` a partir de `20261202210000_reserva_exige_conta_ativa.sql`: síndico do condomínio, `conta_ativa()` e limite de 1 a 5, como antes. `tipo` é `categoria` ou `prioridade`; `tentativa` é o número da tentativa que a tarefa vai fazer.
- **Quem entra, nesta ordem, e as mais antigas primeiro em cada grupo** (ocorrência `resolvida` nunca entra):

  | Grupo | Tarefa | Condição |
  | --- | --- | --- |
  | 1 | categoria | `a_classificar`, nunca tentada (`sugestao_tentada_em` nulo), criada há mais de 2 minutos; ou reservada e nunca gravada há mais de 30 minutos |
  | 2 | categoria | `a_classificar`, 1 tentativa, falha `temporaria` há 10 minutos ou mais |
  | 3 | prioridade | sem sugestão, nunca tentada (criada há mais de 2 minutos, ou reservada e nunca gravada há mais de 30 minutos), com a categoria já tentada (sugerida, decidida ou falhou) ou reservada nesta mesma chamada |
  | 4 | prioridade | sem sugestão, 1 tentativa, falha `temporaria` há 10 minutos ou mais |

- **Limite de 5 somando os dois tipos, categoria primeiro.** Toda tarefa de prioridade vem depois de todas as de categoria. Assim, a prioridade de um relato do grupo 1 só entra no mesmo lote se a categoria dele coube antes, e usa a categoria recém-sugerida (ou o peso neutro, se ela falhar).
- **Retomada:** o que não coube continua elegível e entra na próxima abertura, das mais antigas para as mais novas. Nada se perde (7 pendentes: 5 na 1ª abertura e 2 na 2ª).
- **A prioridade espera a categoria.** Uma categoria reservada por outra abertura, mas ainda sem gravação, segura a prioridade do relato até a gravação. A espera tem limite: a categoria reservada e nunca gravada volta ao lote depois de 30 minutos.
- **Reserva órfã volta depois de 30 minutos.** Se a reserva marca o `*_tentada_em` e a gravação não acontece (a sessão expirou no meio do lote, a API caiu, uma exceção no loop), o contador continua em 0. Passados 30 minutos, a tarefa volta pelo grupo 1 ou 3, ainda como 1ª tentativa: não conta como tentativa extra. Os 30 minutos dão folga a um lote ainda em andamento. A nova tentativa reservada e não gravada já volta pelo grupo 2 ou 4, porque o contador continua em 1.
- **Uma tentativa extra por tipo.** Com 2 tentativas, a ocorrência sai do lote: a categoria fica `a_classificar` e a prioridade `indisponivel`, para tratamento manual. A falha permanente não volta.
- **Reserva atômica, como no ORB-98:** `FOR UPDATE SKIP LOCKED` nas candidatas e a marca no mesmo comando (`sugestao_tentada_em` ou `prioridade_tentada_em`), com um `UPDATE` só por linha, mesmo quando a ocorrência tem as duas tarefas. A marca é o que faz a nova tentativa esperar outros 10 minutos e o que impede duas abas de pegar a mesma tarefa. O `SKIP LOCKED` trava todas as candidatas do condomínio, não só as 5 escolhidas: uma segunda reserva ao mesmo tempo volta vazia, e o que sobrou entra na abertura seguinte.

### Fica de fora

- Recalcular a prioridade `desatualizada` e recalcular a prioridade quando a categoria muda.
- Intervalo e limite nas rotas de sugestão. A rota de categoria (`POST /ocorrencias/{numero}/sugestao-categoria`) chama a IA de novo sempre que a ocorrência está em `a_classificar`, passando por cima dos 10 minutos e das 2 tentativas; já era assim antes deste card. A rota de prioridade também chama de novo enquanto não há sugestão. Só o lote respeita o intervalo e o limite.

### O que os testes cobrem

| Arquivo em `tests/` | Cobertura |
| --- | --- |
| `40_nova_tentativa_ia` | Colunas, valores aceitos, falha sem sugestão e sem escrita direta; assinaturas novas, antigas removidas e `EXECUTE` só para `authenticated`; morador e síndico do Aurora recusados sem marcar nada; os quatro grupos com o limite de 5 e categoria primeiro; o intervalo de 9 e de 10 minutos nos dois tipos; a prioridade esperando a categoria e entrando depois de uma falha dela; falha permanente, 2 tentativas, falta de informação, revisão humana e resolvida fora; a segunda falha encerrando; a reserva órfã de 31 minutos de volta como 1ª tentativa, sem somar tentativa, e a de 29 minutos fora; 7 pendentes em 5 + 2 no Aurora, sem repetir; gravação e limpeza da falha nas duas funções e as recusas `22023` |

Os testes `15`, `22`, `33` e `35` foram ajustados à assinatura nova e às prioridades pendentes. A corrida entre duas sessões está em `docs/evidencias/2026-12-07-orb-102-corrida-reserva.txt`.

## Quem registrou a ocorrência (ORB-120)

Definido em `migrations/20261208005232_registro_da_ocorrencia.sql`: a função `registro_da_ocorrencia(p_id)`, `SECURITY DEFINER`, só para `authenticated`. Devolve `registrado_por` (`usuario_id` e `nome_completo`, sem telefone) ao síndico do condomínio com a conta ativa; para os outros, nenhuma linha. Sem `criado_por`, vem nulo. O contrato está em [CONTRATOS.md](../api/CONTRATOS.md#get-ocorrenciasnumero).

### O que os testes cobrem

| Arquivo em `tests/` | Cobertura |
| --- | --- |
| `41_registro_da_ocorrencia` | Assinatura, `SECURITY DEFINER`, `STABLE`, `search_path` vazio e `anon` sem execução; o síndico recebe o nome, sem telefone; sem `criado_por` e quem registrou sem perfil; a moradora que registrou, o síndico de outro condomínio, o prestador e o síndico bloqueado não recebem linha, sem erro |

## Conclusão e histórico da ocorrência (ORB-133)

Definido em `migrations/20261208185407_conclusao_da_ocorrencia.sql`:
- **Em `eventos_ocorrencia`:** o tipo `conclusao`, a coluna `nota`, o `responsavel_id` aceitando nulo, o `CHECK` dos campos de cada tipo, o índice único `idx_eventos_ocorrencia_uma_conclusao` e o gatilho `proteger_historico_ocorrencia` protegendo também a `nota`.
- **`concluir_ocorrencia(p_numero, p_nota)`:** `SECURITY DEFINER`, só para `authenticated`. Concluem o síndico do condomínio e o responsável do último encaminhamento com vínculo no condomínio, os dois com a conta ativa. Grava `resolvida` e o evento juntos, com `FOR UPDATE`.
- **`historico_da_ocorrencia(p_id)`:** `SECURITY DEFINER`, `STABLE`, só para `authenticated`. Devolve o histórico e a conclusão ao síndico do condomínio com a conta ativa; para os outros, nenhuma linha. Reaproveita a `registro_da_ocorrencia`.

As regras e o porquê estão na [decisão 0004](../docs/decisoes/0004-encaminhamento-da-ocorrencia.md) (item 11); o contrato, em [CONTRATOS.md](../api/CONTRATOS.md#post-ocorrenciasnumeroconclusao). A corrida entre duas sessões está em `docs/evidencias/2026-12-08-orb-133-corrida-conclusao.txt`.

### O que os testes cobrem

| Arquivo em `tests/` | Cobertura |
| --- | --- |
| `36_eventos_ocorrencia` | Ajustado: a lista de colunas tem a `nota` |
| `42_conclusao_no_historico` | A `nota` e o `responsavel_id` nulo; o índice único só da conclusão; o `CHECK` de cada tipo (encaminhamento sem responsável ou com nota, conclusão sem nota ou com responsável, espaço ou quebra de linha nas pontas, 1001 caracteres); a segunda conclusão recusada pelo banco; encaminhamentos sem limite; a nota imutável, inclusive junto com o autor virando nulo |
| `43_concluir_ocorrencia` | Assinatura, `SECURITY DEFINER`, `search_path` vazio e `anon` sem execução; a responsável prestadora (sem enxergar a ocorrência pela RLS) e a moradora concluem; quem conclui sem perfil recebe o autor com o nome nulo; o síndico conclui uma registrada e a de uma responsável sem vínculo, em seu próprio nome; a repetição sem segundo evento; outra nota, outra pessoa e a resolvida antiga (`23505`); a conclusão não muda o responsável e a concluída não é encaminhada; a nota vazia, só com espaços, nula ou com 1001 caracteres (`22023`) e os 1000 caracteres com espaços nas pontas; quem registrou (`42501`); morador sem atribuição, prestador sem atribuição, responsável de outra ocorrência, responsável sem vínculo, contas bloqueadas, outro condomínio, quem registrou e virou prestador e números inexistentes (`P0002`, sem dizer se o número existe); autor e data do servidor |
| `44_historico_da_ocorrencia` | Assinatura, `SECURITY DEFINER`, `STABLE`, `search_path` vazio e `anon` sem execução; o registro primeiro e os eventos por data e id; autor que saiu do Auth e responsável sem perfil; a conclusão à parte, igual à do histórico; a resolvida antiga só com o registro e sem quem registrou; quem registrou, a prestadora que concluiu, outro condomínio e a síndica bloqueada sem linha e sem erro |

## Agrupamento de relatos (ORB-91)

Definido em `migrations/20261208211420_agrupamento_de_relatos.sql` (PR 1: o banco e as rotas) e `migrations/20261209131034_candidatos_e_grupo_rejeitado_agrupamento.sql` (PR 2: os candidatos da IA e o grupo rejeitado).

### Decisões de modelagem

- **Quatro tabelas, só de leitura para o síndico do condomínio** (RLS, e a política `"vinculos: conta ativa"` esconde quem está bloqueado), sem escrita direta para ninguém: `sugestoes_agrupamento`, `sugestao_agrupamento_ocorrencias`, `incidentes` e `incidente_ocorrencias`.
- **Chaves compostas com `condominio_id`** em todos os vínculos, com `ocorrencias (id, condominio_id)` único: o banco recusa um relato do Aurora numa sugestão ou num incidente do Vista.
- **Um incidente por relato** (`UNIQUE (ocorrencia_id)` em `incidente_ocorrencias`), em vez de uma coluna `ocorrencias.incidente_id`, que o morador leria pelo PostgREST (o mesmo motivo da decisão 0004).
- **Uma sugestão pendente por relato:** índice único parcial `idx_sugestao_agrupamento_uma_pendente`, sobre a coluna `pendente` do vínculo, que as funções mantêm igual ao estado da sugestão.
- **O incidente não tem estado:** desfazer não faz parte desta entrega, então todo incidente é ativo.
- **A base** (`base_da_sugestao`) é calculada na hora: o `md5` do id, do status, do incidente e do `base_do_relato` de cada relato. A sugestão decidida guarda a base usada (`base_decidida`), porque depois de confirmar a base atual muda (o vínculo ao incidente entra nela), e é a base guardada que reconhece a repetição.
- **A fila ganha `incidente_id`** no fim de `fila_ocorrencias`, por `LEFT JOIN`. O filtro dos relatos agrupados fica no `GET /ocorrencias` do síndico, não na view, que o detalhe, a categoria e a prioridade também leem. Para o morador, a coluna vem sempre nula pela RLS.

### Funções

- `registrar_sugestao_agrupamento(condominio_id, numeros, titulo, motivo)`, `SECURITY DEFINER`: pelo menos 2 relatos do condomínio, abertos e fora de incidente (os números repetidos contam uma vez), título de 1 a 80 e motivo de 1 a 500 caracteres, sem os espaços das pontas. Se o grupo não toca nenhuma sugestão pendente, nasce uma; se toca uma, ela cresce (entram os relatos novos, e o título e o motivo mudam; sem relato novo, nada muda); se toca duas ou mais, nada muda. Trava as pendentes tocadas e depois os relatos, em ordem de id, e confere de novo: se algo mudou no meio, `23505` sem gravar. Se o conjunto que ficaria pendente (o grupo, ou a pendente tocada com os relatos novos) é exatamente o de uma sugestão rejeitada do condomínio, também não grava e devolve `(NULL, false)`, como no grupo que toca duas pendentes; com um relato a mais, ou só uma parte do grupo rejeitado, grava. A IA a chama pelo `analisar`.
- `candidatos_agrupamento(condominio_id)` (lê pela RLS do síndico): os relatos do condomínio abertos, das últimas 48 h e fora de incidente, os 10 mais recentes, do mais antigo ao mais novo, com a descrição inteira, a categoria (a decidida, senão a sugerida) e se o relato já está numa sugestão pendente. É o que a API manda para a IA.
- `confirmar_sugestao_agrupamento(condominio_id, sugestao_id, base)` e `rejeitar_sugestao_agrupamento(...)`, `SECURITY DEFINER`: travam a sugestão e depois os relatos, em ordem de id. Base diferente, ou sugestão já decidida de outro jeito, é `23505`; a mesma base numa sugestão já decidida do mesmo jeito devolve `alterado: false`. Confirmar cria o incidente com quem confirmou, tirado do token.
- `sugestoes_pendentes(condominio_id)` (lê pela RLS) e `incidentes_ativos(condominio_id)` (`SECURITY DEFINER`, pelo nome de quem confirmou, sem telefone): no máximo 20, as mais recentes.
- Todas recusam com `42501` quem não é síndico do condomínio com a conta ativa, inclusive condomínio que não existe, e sugestão de outro condomínio é `P0002`. As de apoio (`sindico_ativo_do_condominio`, `relatos_agrupados` e `base_da_sugestao`) não são `SECURITY DEFINER`.

As rotas estão em [CONTRATOS.md](../api/CONTRATOS.md#agrupamento-de-relatos-orb-91). A corrida entre duas sessões está em `docs/evidencias/2026-12-08-orb-91-corrida-agrupamento.txt`.

### Seed

Seis relatos recentes, com deslocamentos fixos a partir de agora (o resto do seed sorteia de 0 a 60 dias, e a janela de comparação é de 48 h): no Vista, 3 de alagamento na garagem, 1 parecido sem relação (vazamento numa pia) e 1 de alagamento já resolvido; no Aurora, 1 de alagamento. E uma sugestão pendente com os 3 de alagamento do Vista. Rodar o seed de novo não duplica nada.

### O que os testes cobrem

| Arquivo em `tests/` | Cobertura |
| --- | --- |
| `33_sugestao_prioridade` | Ajustado: a fila tem o `incidente_id` no fim |
| `45_agrupamento_estrutura` | As 4 tabelas, as chaves compostas, um incidente por relato, uma sugestão pendente por relato, os `CHECK`s de estado, título e motivo; RLS e privilégios (só `SELECT`); o síndico lê só o próprio condomínio, e a moradora, o prestador e a síndica bloqueada não leem nada; o `incidente_id` na fila do síndico e nulo para a moradora |
| `46_base_da_sugestao` | A base igual para os mesmos relatos em qualquer ordem; muda com o status, a edição, o complemento, o relato novo e o incidente; não muda com um relato de fora |
| `47_registrar_sugestao_agrupamento` | Assinatura e `SECURITY DEFINER`; nasce, cresce, não muda sem relato novo e não junta duas pendentes; o mesmo conjunto de uma rejeitada não volta, e os relatos dela entram numa nova; repetidos, um só, resolvido, agrupado, do Aurora, inexistente e fora do formato (`22023`); título e motivo; moradora, prestador, síndica bloqueada, síndica do Aurora e condomínio inexistente (`42501`) |
| `48_confirmar_sugestao_agrupamento` | Base diferente e sem base; o incidente com os relatos no formato do contrato, quem confirmou e a base guardada; repetir (`alterado` false), repetir com outra base e rejeitar depois (`23505`); o relato resolvido na pendente; outro condomínio e inexistente (`P0002`); quem não confirma (`42501`); relato agrupado não volta a ser sugerido |
| `49_rejeitar_sugestao_agrupamento` | Base diferente e vazia; rejeitar, repetir e repetir com outra base; confirmar depois de rejeitar e rejeitar depois de confirmar (`23505`); outro condomínio e inexistente (`P0002`); quem não rejeita (`42501`) |
| `50_leituras_agrupamento` | As 20 pendentes mais recentes com a base atual e os relatos; os incidentes com quem confirmou (sem perfil, sem nome; fora do Auth, nulo) e no máximo 20; moradora, prestador, síndica bloqueada, outro condomínio e condomínio inexistente (`42501`) |
| `51_candidatos_agrupamento` | Assinatura, sem `SECURITY DEFINER`; os 10 mais recentes, abertos, das últimas 48 h (47 h entra, 49 h não) e fora de incidente; a descrição inteira, a categoria decidida ou sugerida e a sugestão pendente; síndica bloqueada, moradora, prestador, síndica do Aurora e condomínio inexistente (`42501`). O grupo rejeitado: o mesmo conjunto, em outra ordem e com repetido, e o de uma rejeitada que tinha crescido não gravam; uma parte e um a mais gravam; a pendente que ficaria igual a uma rejeitada não cresce |

## Revisão de prioridade (ORB-135)

Definida em `migrations/20261210134223_revisao_de_prioridade.sql`. O contrato está em [CONTRATOS.md](../api/CONTRATOS.md#patch-ocorrenciasnumeroprioridade).

### Decisões de modelagem

- **Decisão gravada como evento `prioridade` em `eventos_ocorrencia`:** nenhuma coluna nova em `ocorrencias` (que quem registrou lê pela RLS). `prioridade_anterior` (nula quando estava sem prioridade) e `prioridade_nova` (obrigatória) aceitam só os quatro níveis (`urgente`, `alta`, `media`, `baixa`); a justificativa vai em `nota` (1 a 1000 caracteres, sem espaços nas pontas). O `CHECK` `eventos_ocorrencia_campos_do_tipo` impede campos trocados entre `encaminhamento`, `conclusao` e `prioridade` e permite `prioridade_anterior = prioridade_nova` (para confirmação da sugestão da IA). O trigger `proteger_historico_ocorrencia` protege também as duas colunas novas.
- **Precedência da prioridade vigente:** vale o último evento `prioridade` (`origem = 'sindico'`, mesmo que o relato mude depois ou que a IA sugira depois); sem decisão humana, vale a sugestão da IA se estiver nos quatro níveis e com `prioridade_base = base_do_relato` (`origem = 'ia'`); sem as duas, fica sem prioridade (`NULL`, `peso_vigente = 0`).
- **`prioridade_vigente_da_ocorrencia(p_id)`:** `SECURITY DEFINER`, `STABLE`, `search_path` vazio, só `authenticated`, usando `sindico_ativo_do_condominio`. Devolve `prioridade_vigente`, `prioridade_origem`, `peso_vigente` (`4` urgente, `3` alta, `2` média, `1` baixa, `0` sem prioridade), `decisao` e `versao` (`id` do último evento `prioridade`). Para quem não é síndico ativo, não devolve linha, sem `42501`. A view `fila_ocorrencias` chama essa função uma vez por linha via `LEFT JOIN LATERAL` e expõe `prioridade_vigente`, `prioridade_origem` e `peso_vigente` no fim.
- **`revisar_prioridade(p_numero, p_nivel, p_justificativa, p_versao)`:** `SECURITY DEFINER`, `search_path` vazio, só `authenticated`. Confere acesso (`P0002` para quem não enxerga pela RLS ou está bloqueado; `42501` para o morador autor), valida parâmetros (`22023`), trava a ocorrência com `FOR UPDATE`, confere se o status é aberto (`registrada` ou `em_andamento`) e se está fora de incidente (`55000`), trata reenvio idêntico conferindo também a versão imediatamente anterior (`alterado = false`), conflito de versão (`23505`), mesmo nível já do síndico (`alterado = false`) e, nos demais casos, insere o evento e devolve o estado completo com o histórico atualizado.
- **`historico_da_ocorrencia(p_id)`:** passa a incluir eventos do tipo `prioridade` com `prioridade_anterior` (`{ nivel, nome }` ou `null`), `prioridade_nova` (`{ nivel, nome }`), `justificativa` (`nota`), `autor` e `criado_em`.

A corrida entre duas sessões está em `docs/evidencias/2026-12-10-orb-135-corrida-revisao-prioridade.txt`.

## Andamento e solução para o morador (ORB-144)

Definido em `migrations/20261210024639_andamento_das_ocorrencias.sql`:

- **`eventos_visiveis_ao_morador(p_ocorrencia_id)`:** auxiliar interna (`STABLE`, `search_path` vazio, `EXECUTE` revogado de `PUBLIC`, `anon` e `authenticated`). Calcula a data do último `encaminhamento` ou `conclusao` em `eventos_ocorrencia` e a `conclusao` (`nota` e `criado_em`, sem autor nem responsável, ou nulo), ignorando eventos internos de triagem.
- **`andamento_das_ocorrencias(p_ids)`:** `SECURITY DEFINER`, `STABLE`, `search_path` vazio, só para `authenticated`. Para cada ocorrência da lista que a pessoa registrou (`criado_por = auth.uid()`), com vínculo de `morador` ou `sindico` no condomínio dela e `conta_ativa()`, devolve `id`, `ultima_atualizacao` (último evento visível ou `criado_em`) e `conclusao`. Para as demais, não devolve linha nem erro (decisão 0001). Usada no detalhe (`GET /ocorrencias/{numero}`).
- **`minhas_ocorrencias(p_condominio_id)`:** `SECURITY DEFINER`, `STABLE`, `search_path` vazio, só para `authenticated`. Mesma regra de acesso e mesmo cálculo de `ultima_atualizacao`, devolvendo `id`, `numero`, `local`, `resumo` (até 120 caracteres), `status`, `criado_em` e `ultima_atualizacao` para a lista paginada do morador (`GET /ocorrencias`), ordenada pelo PostgREST (`order=ultima_atualizacao.desc,id.desc`).

O contrato está em [CONTRATOS.md](../api/CONTRATOS.md#get-ocorrencias) e [GET /ocorrencias/{numero}](../api/CONTRATOS.md#get-ocorrenciasnumero).

### O que os testes cobrem

| Arquivo em `tests/` | Cobertura |
| --- | --- |
| `33_sugestao_prioridade` | Ajustado: `fila_ocorrencias` tem `prioridade_vigente`, `prioridade_origem` e `peso_vigente` no fim |
| `36_eventos_ocorrencia` | Ajustado: lista de colunas inclui `prioridade_anterior` e `prioridade_nova` |
| `42_conclusao_no_historico` | Ajustado: lista de colunas inclui `prioridade_anterior` e `prioridade_nova` |
| `53_andamento_das_ocorrencias` | Auxiliar `eventos_visiveis_ao_morador` sem `EXECUTE` para fora; assinatura, `SECURITY DEFINER`, `STABLE`, `search_path` vazio e `anon` sem execução em `andamento_das_ocorrencias` e `minhas_ocorrencias`; sem eventos (`criado_em`, ignorando `atualizado_em`), encaminhada (último encaminhamento), concluída (`nota` e `criado_em`, sem autor), resolvida antiga sem conclusão (`criado_em` e conclusão nula) e síndico que registrou; lista com ids alheios, inexistentes e repetidos; lista nula ou vazia; `minhas_ocorrencias` ordenada por `ultima_atualizacao DESC, id DESC` (concluída recente acima de registrada mais nova e desempate por `id`), `numero` formatado, `resumo` limitado a 120 caracteres e isolamento por condomínio; outro morador, síndico que não registrou, outro condomínio, vínculo removido, autor que virou prestador e conta bloqueada sem linha e sem erro |
| `54_revisao_prioridade` | Assinaturas, privilégios e `search_path`; `CHECK`s e imutabilidade em `eventos_ocorrencia`; precedência de vigente e preservação da decisão humana em análise posterior da IA e após edição do relato; ordenação por `peso_vigente DESC, criado_em DESC, id DESC` com sem prioridade por último; acesso silencioso para morador, prestador, outro condomínio e conta bloqueada; confirmação da sugestão da IA, revisão sem sugestão, troca de decisão, preservação do mesmo nível manual, reenvio idêntico, conflitos `23505`, bloqueios `55000` (resolvida e em incidente), validações `22023`, recusas `42501`/`P0002` e formato de `historico_da_ocorrencia` |

