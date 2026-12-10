# 0001. Acesso ao banco

Registra como o acesso aos dados funciona. O ORB-60 acrescentou a regra da conta bloqueada (item 7) e a função de leitura do item 5.

## Contexto

O morador só vê os relatos dele, e o síndico vê a fila do condomínio dele. Uma chave que ignora a RLS (`service_role`) transformaria qualquer falha da API em vazamento entre condomínios. Por isso a API não decide o acesso: o banco decide.

## Decisão

1. **A API fala com o banco como a própria pessoa.** Cada pedido ao Supabase leva a chave publicável e o token da pessoa (`api/src/supabase.mjs:12-15`). A configuração só tem a chave publicável (`api/src/config.mjs:5-9`), e os testes conferem os dois cabeçalhos (`api/test/apoio/conferir.mjs:24-31`). A `service_role` nunca entra na API (`api/AGENTS.md:27`, `supabase/README.md:88`).
2. **Toda tabela tem RLS ligada**, com regra por vínculo: `condominios`, `categorias` e `ocorrencias` (`20261117181321_ligar_rls.sql:4-6`), `vinculos` (`20261118022024_vinculos_e_acesso.sql:15`) e `areas_atendimento` (`20261124162740_catalogo_areas_atendimento.sql:15`).
3. **Escrita liberada por coluna, não por tabela.** Em `ocorrencias`, o `INSERT` passa por `REVOKE` e depois `GRANT` só das colunas permitidas (`vinculos_e_acesso.sql:61-62`; `sugestao_categoria.sql:84-85`), e não há `UPDATE` direto: o `status` só muda por função (ORB-116, `20261207061215_encaminhamento_de_ocorrencias.sql`). O catálogo é só de leitura: `REVOKE ALL` e `GRANT SELECT` (`catalogo_areas_atendimento.sql:18-19`). As views usam `security_invoker = true` (`registro_e_fila.sql:47`; `sugestao_categoria.sql:145`).
4. **Quem executa cada função.** `REVOKE EXECUTE` de `PUBLIC` e `anon`, e `GRANT` só para `authenticated` (`vinculos_e_acesso.sql:82-83`; `sugestao_categoria.sql:296-299`). Função auxiliar não é chamada de fora: `EXECUTE` revogado de todos (`sugestao_categoria.sql:300-301`). **Exceção: auxiliar `SECURITY INVOKER` chamada por uma função também `SECURITY INVOKER`**, que executa com o papel de quem chama e por isso precisa do `EXECUTE`: elas ficam com `GRANT EXECUTE` para `authenticated` e leem pela RLS de quem chama, sem mostrar nada que a RLS não mostre. O precedente é `base_do_relato` (ORB-95, `20261205175518_sugestao_prioridade.sql:163-164`). No ORB-91, `sindico_ativo_do_condominio`, `relatos_agrupados` e `base_da_sugestao`, porque `sugestoes_pendentes` é `SECURITY INVOKER` (`20261208211420_agrupamento_de_relatos.sql`).
5. **Uma função `SECURITY DEFINER` só é aceita quando:**
   - grava uma coluna que a RLS e os `GRANT`s não liberam para ninguém (`sugestao_categoria.sql:167-168`), ou lê dados de outras pessoas que a RLS não libera para ninguém (`pessoas_elegiveis`, ORB-60: perfis, vínculos e áreas dos outros; `encaminhamento_da_ocorrencia`, ORB-116: o histórico e o nome de outras pessoas; `registro_da_ocorrencia`, ORB-120: o nome de quem registrou; `historico_da_ocorrencia`, ORB-133: o histórico e o nome de outras pessoas; `incidentes_ativos`, ORB-91: o nome de quem confirmou; `andamento_das_ocorrencias`, ORB-144: eventos de encaminhamento e conclusão em `eventos_ocorrencia` para o autor do relato, sem autor nem responsável), ou grava o que nenhum `GRANT` libera e precisa valer para quem a RLS não deixa ver a linha (`concluir_ocorrencia`, ORB-133: o responsável prestador conclui sem enxergar a ocorrência; `registrar_sugestao_agrupamento`, `confirmar_sugestao_agrupamento` e `rejeitar_sugestao_agrupamento`, ORB-91: as tabelas do agrupamento não têm escrita direta);
   - confere por dentro quem chama: `auth.uid()` e a tabela `vinculos`, no condomínio da ocorrência (`registrar_sugestao_categoria`: `:210`, `:221-224`; `classificar_ocorrencia`: `:263`, `:272-275`);
   - chama `public.conta_ativa()` depois de conferir o vínculo: **toda função `SECURITY DEFINER` que dá acesso a dados faz isso** (item 7);
   - usa `SET search_path = ''` e nomes qualificados (`:207`, `:260`), para nenhum objeto criado por outra pessoa entrar no lugar dos nossos;
   - tem teste pgTAP de quem pode e de quem não pode (`supabase/tests/12_sugestao_categoria.test.sql`, `13_decisao_sindico.test.sql`, `14_classificacao_bloqueios.test.sql`, `15_reserva_sugestoes.test.sql`, `24_pessoas_elegiveis.test.sql`, `37_encaminhar_ocorrencia.test.sql`, `38_responsavel_da_ocorrencia.test.sql`, `41_registro_da_ocorrencia.test.sql`, `43_concluir_ocorrencia.test.sql`, `44_historico_da_ocorrencia.test.sql`, `47_registrar_sugestao_agrupamento.test.sql` a `50_leituras_agrupamento.test.sql`, `53_andamento_das_ocorrencias.test.sql`).

   As funções de gravação (`registrar_sugestao_categoria`, `classificar_ocorrencia`) também travam a linha com `FOR UPDATE` (`:215`, `:266`) e recusam com `P0002`, `42501` ou `23503`. `registrar_sugestao_prioridade` (ORB-95) também trava a linha com `FOR UPDATE` e recusa com `P0002`, `42501` ou `22023`. `definir_responsavel` e `desassociar_responsavel` (ORB-57) travam a designação aberta com `FOR UPDATE` e recusam com `P0002`, `42501` ou `23505`; `definir_responsavel` recusa também com `22023` (pessoa não elegível) e `23514` (área inativa). `encaminhar_ocorrencia` (ORB-116) trava a ocorrência com `FOR UPDATE` e recusa com `P0002`, `42501`, `22023` ou `23505`. `concluir_ocorrencia` (ORB-133) trava a ocorrência com `FOR UPDATE` e recusa com `P0002`, `42501`, `22023` ou `23505`; o `42501` fica só para quem enxerga a ocorrência pela RLS (item 7). `confirmar_sugestao_agrupamento` e `rejeitar_sugestao_agrupamento` (ORB-91) travam a sugestão e depois os relatos, em ordem de id, com `FOR UPDATE`, e recusam com `42501`, `22023`, `P0002` ou `23505`; `registrar_sugestao_agrupamento` trava as sugestões pendentes que o grupo toca e depois os relatos, na mesma ordem, confere de novo e recusa com `42501`, `22023` ou `23505`. `reservar_sugestoes_pendentes` (ORB-98), `pessoas_elegiveis` (ORB-60) e `listar_responsaveis` (ORB-57) recusam com `42501`.
6. **A regra de acesso se testa no banco**, em pgTAP, um arquivo `.test.sql` por assunto (`supabase/README.md:9`).
7. **Conta bloqueada** (ORB-60). Bloquear é preencher `auth.users.banned_until`: o login e a renovação da sessão são recusados, mas o token já emitido continua valendo no PostgREST até expirar. Por isso o banco confere por conta própria. `public.conta_ativa()` (`SECURITY DEFINER`, `STABLE`, `search_path` vazio, só `authenticated`) diz se `banned_until` é nulo ou já passou, e uma política `RESTRICTIVE` em `vinculos` (`20261202170500_conta_ativa.sql`) esconde os vínculos de quem está bloqueado; as políticas que consultam `vinculos` herdam o bloqueio. A função `SECURITY DEFINER` não herda, então **toda função `SECURITY DEFINER` que dá acesso a dados chama `public.conta_ativa()` depois de conferir o vínculo**, com o mesmo `42501` da recusa de vínculo. Hoje são `registrar_sugestao_categoria`, `classificar_ocorrencia`, `reservar_sugestoes_pendentes`, `pessoas_elegiveis`, `definir_responsavel`, `desassociar_responsavel`, `listar_responsaveis`, `registrar_sugestao_prioridade`, `encaminhar_ocorrencia`, `encaminhamento_da_ocorrencia`, `registro_da_ocorrencia`, `historico_da_ocorrencia`, `concluir_ocorrencia`, `registrar_sugestao_agrupamento`, `confirmar_sugestao_agrupamento`, `rejeitar_sugestao_agrupamento`, `incidentes_ativos` (as quatro do ORB-91 pela `sindico_ativo_do_condominio`, que confere o vínculo de síndico e a `conta_ativa()`) e `andamento_das_ocorrencias`. Função nova do tipo sem essa chamada não passa na revisão.

   **Exceção: `concluir_ocorrencia` (ORB-133) recusa a conta bloqueada com `P0002`, não com `42501`.** Quem pode concluir inclui o responsável prestador, que não enxerga a ocorrência pela RLS. Por isso a função responde `42501` só a quem a enxerga (quem a registrou, com vínculo de morador ou síndico e a conta ativa) e `P0002` a todos os outros, como a RLS faria: um `42501` para a conta bloqueada, ou para o responsável sem vínculo, contaria que o número existe.

   **Função de leitura que complementa uma consulta já autorizada** confere o mesmo, o vínculo e `public.conta_ativa()`, mas, para quem não passa, **não devolve linha em vez de recusar com `42501`**: o erro derrubaria a consulta inteira, inclusive o que a pessoa pode ver. Quem lê recebe o campo nulo. Hoje são `encaminhamento_da_ocorrencia`, que a `fila_ocorrencias` chama linha a linha (ORB-116, [decisão 0004](0004-encaminhamento-da-ocorrencia.md)), `registro_da_ocorrencia`, que o detalhe da ocorrência chama depois de conferir o síndico (ORB-120), `historico_da_ocorrencia`, que o detalhe e `concluir_ocorrencia` chamam (ORB-133; ela reaproveita a conferência de `registro_da_ocorrencia`), e `andamento_das_ocorrencias`, que a lista e o detalhe do morador chamam (ORB-144).

## Consequências

- Uma falha de autorização na API não vira vazamento, porque a RLS continua valendo.
- A chave publicável é pública. Quem tem um token pode chamar uma função direto pelo Supabase, sem passar pela API. Por isso cada função se protege sozinha, e o que sobra está descrito como risco aceito em `supabase/README.md:79-93`.
- Trocar esse modelo (papel próprio no Postgres, driver do Postgres na API) pede acordo do time, porque traz dependência nova (`supabase/README.md:89-93`).
- `registrar_ocorrencia` é `SECURITY INVOKER`: a RLS vale e ela não é exceção a esta decisão.
- A regra do `search_path` vazio vale para `SECURITY DEFINER`. As funções comuns mais antigas (`formatar_numero`, `marcar_atualizado_em`, `impedir_area_inativa`, `registrar_ocorrencia`) não a usam.

## Origem

- ORB-25, banco inicial e RLS ligada (PR #6).
- ORB-18, vínculos e regras de acesso por condomínio (PR #8; ajustes no PR #22).
- ORB-26, gravação pela sessão da pessoa (PR #7; ajustes no PR #22).
- ORB-27, consultas com acesso por vínculo (PR #10).
- ORB-55, catálogo de áreas (PRs #15 e #26).
- ORB-87, primeiras funções `SECURITY DEFINER` (PR #29).
- ORB-73, regra escrita em `api/AGENTS.md` (PR #33).
- ORB-98, `reservar_sugestoes_pendentes` (PR #40).
- ORB-60, perfis, conta bloqueada, papel prestador e `pessoas_elegiveis`.
- ORB-116, encaminhamento da ocorrência e fim do `UPDATE` direto do `status`.
- ORB-102, `reservar_sugestoes_pendentes` devolvendo tarefas e as funções de gravação da categoria e da prioridade com a falha, todas recriadas com a `conta_ativa()`.
- ORB-120, quem registrou a ocorrência (`registro_da_ocorrencia`).
- ORB-133, a conclusão e o histórico (`concluir_ocorrencia` e `historico_da_ocorrencia`).
- ORB-91, o agrupamento de relatos (`registrar_sugestao_agrupamento`, `confirmar_sugestao_agrupamento`, `rejeitar_sugestao_agrupamento` e `incidentes_ativos`).
- ORB-144, o andamento e a conclusão para o morador que registrou (`andamento_das_ocorrencias`).
