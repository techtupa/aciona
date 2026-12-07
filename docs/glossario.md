# Glossário

Um nome só para cada coisa. Use o nome da primeira coluna em texto, em card e em código novo. A última coluna lista os nomes mais antigos que ainda aparecem no projeto.

| Nome | O que é | No código e no banco | Também aparece como |
| --- | --- | --- | --- |
| ocorrência | O registro de um problema num condomínio | tabela `ocorrencias`, rota `/ocorrencias`, telas `NovaOcorrencia` e `FilaOcorrencias` | "chamado", em comentários do banco e da API |
| relato | O que a pessoa escreve ao registrar: o local e a descrição | colunas `local` (até 120 caracteres) e `descricao` (até 2000, limite da API) | "relato" no lugar de "ocorrência", em comentários do banco |
| condomínio | O prédio atendido pelo Aciona | tabela `condominios`, `condominio_id`, `nome` e `sigla` | |
| vínculo | A ligação de uma pessoa com um condomínio, com um papel. É dele que vem todo o acesso | tabela `vinculos` (`usuario_id`, `condominio_id`, `papel`) | |
| papel | O que a pessoa é num condomínio: morador ou síndico. O síndico vê a fila inteira; o morador, só o que registrou | `vinculos.papel`, com os valores `morador` e `sindico`; `papel` na resposta da API | |
| categoria | O tipo do problema, numa lista fixa (Elétrica e iluminação, Gás, Outros...) | tabela `categorias` (`slug`, `nome`, `ordem`, `area_id`); `ocorrencias.categoria` guarda a categoria final, nula até alguém decidir | "tópico", na mensagem `Tópico inválido.` da API e em comentários do banco |
| área de atendimento | O grupo de categorias do catálogo. Cada categoria pertence a uma única área | tabela `areas_atendimento` (`slug`, `nome`, `ativo`), rota `/areas` | |
| número | O código da ocorrência que a pessoa vê, como `AC-0001` | `numero`; o `id` interno não aparece para a pessoa | "número do chamado" |
| id_solicitacao | O identificador de um envio do formulário, criado pelo front. O mesmo envio repetido devolve o mesmo número | `id_solicitacao` (UUID, único) e `ja_existia` na resposta | |
| fila | A lista de ocorrências de um condomínio, das mais recentes para as mais antigas | view `fila_ocorrencias`, `GET /ocorrencias`, tela `FilaOcorrencias` | |
| status | A etapa da ocorrência | `ocorrencias.status`: `registrada`, `em_andamento` ou `resolvida` | |
| origem | De onde veio a ocorrência | `ocorrencias.origem`: `formulario`, `whatsapp`, `portaria` ou `app`. A API grava sempre `formulario` | |
| classificação | O estado da categoria da ocorrência. `a_classificar` (ainda sem categoria) é diferente da categoria `outros` | `ocorrencias.classificacao`: `a_classificar`, `sugerida`, `confirmada` ou `corrigida`; o objeto `classificacao` (`estado`, `sugestao` e `categoria`) nas respostas da API | |
| sugestão | A categoria proposta pela IA, com o motivo | `sugestao_categoria`, `sugestao_motivo` e a função `registrar_sugestao_categoria`; rota `POST /ocorrencias/{numero}/sugestao-categoria` | |
| tentativa | Uma chamada à IA para sugerir a categoria, registrada mesmo quando não saiu sugestão. Com a IA desligada, não há tentativa | `sugestao_tentativas` | |
| decisão do síndico | Confirmar (o mesmo slug da sugestão) ou corrigir (outro slug) a categoria | a função `classificar_ocorrencia`; rota `PATCH /ocorrencias/{numero}/categoria` | |
| responsável da área | Quem o síndico configurou para atender uma área num condomínio, um por área. É só configuração: não encaminha nem muda nenhuma ocorrência | tabela `designacoes_responsavel`; `GET /condominios/{id}/responsaveis`, `PUT` e `DELETE /condominios/{id}/areas/{area_id}/responsavel` | "responsável", nas respostas dessas rotas |
| responsável da ocorrência | Quem responde por uma ocorrência: a pessoa do último encaminhamento. Só o síndico vê | `eventos_ocorrencia.responsavel_id`; `responsavel` na fila e em `GET /ocorrencias/{numero}/encaminhamento` | |
| encaminhamento | O síndico assumir uma ocorrência ou delegá-la a uma pessoa elegível, o que a põe `em_andamento`. Fica no histórico, com autor e data, e não se desfaz | eventos do tipo `encaminhamento` em `eventos_ocorrencia`; função `encaminhar_ocorrencia`; `PUT /ocorrencias/{numero}/encaminhamento`, com `acao` `assumir` ou `delegar` | |
| sugestão de responsável | A indicação de quem poderia atender uma ocorrência, antes de o síndico encaminhar. Não é o responsável da ocorrência. Ainda não existe no código (ORB-20) | | |
| resumo | Os primeiros 120 caracteres da descrição, na fila | `resumo`, na view `fila_ocorrencias` | |
| token | O token da sessão do Supabase Auth, que a API repassa ao banco | cabeçalho `Authorization: Bearer`, função `lerToken` | |
| seed | Os dados fictícios do banco local | `supabase/seed.sql` | |
| revisão | O SHA do commit em execução | `revision` em `GET /health`, variável `ACIONA_REVISION` | |
