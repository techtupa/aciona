# 0001. Acesso ao banco

Registra como o acesso aos dados já funciona. Não cria regra nova.

## Contexto

O morador só vê os relatos dele, e o síndico vê a fila do condomínio dele. Uma chave que ignora a RLS (`service_role`) transformaria qualquer falha da API em vazamento entre condomínios. Por isso a API não decide o acesso: o banco decide.

## Decisão

1. **A API fala com o banco como a própria pessoa.** Cada pedido ao Supabase leva a chave publicável e o token da pessoa (`api/src/supabase.mjs:12-15`). A configuração só tem a chave publicável (`api/src/config.mjs:5-9`), e os testes conferem os dois cabeçalhos (`api/test/apoio/conferir.mjs:24-31`). A `service_role` nunca entra na API (`api/AGENTS.md:27`, `supabase/README.md:88`).
2. **Toda tabela tem RLS ligada**, com regra por vínculo: `condominios`, `categorias` e `ocorrencias` (`20261117181321_ligar_rls.sql:4-6`), `vinculos` (`20261118022024_vinculos_e_acesso.sql:15`) e `areas_atendimento` (`20261124162740_catalogo_areas_atendimento.sql:15`).
3. **Escrita liberada por coluna, não por tabela.** Em `ocorrencias`, `INSERT` e `UPDATE` passam por `REVOKE` e depois `GRANT` só das colunas permitidas (`vinculos_e_acesso.sql:61-79`; `sugestao_categoria.sql:84-85`). O catálogo é só de leitura: `REVOKE ALL` e `GRANT SELECT` (`catalogo_areas_atendimento.sql:18-19`). As views usam `security_invoker = true` (`registro_e_fila.sql:47`; `sugestao_categoria.sql:145`).
4. **Quem executa cada função.** `REVOKE EXECUTE` de `PUBLIC` e `anon`, e `GRANT` só para `authenticated` (`vinculos_e_acesso.sql:82-83`; `sugestao_categoria.sql:296-299`). Função auxiliar não é chamada de fora: `EXECUTE` revogado de todos (`sugestao_categoria.sql:300-301`).
5. **Uma função `SECURITY DEFINER` só é aceita quando:**
   - grava uma coluna que a RLS e os `GRANT`s não liberam para ninguém (`sugestao_categoria.sql:167-168`);
   - confere por dentro quem chama: `auth.uid()` e a tabela `vinculos`, no condomínio da ocorrência (`registrar_sugestao_categoria`: `:210`, `:221-224`; `classificar_ocorrencia`: `:263`, `:272-275`);
   - usa `SET search_path = ''` e nomes qualificados (`:207`, `:260`), para nenhum objeto criado por outra pessoa entrar no lugar dos nossos;
   - trava a linha com `FOR UPDATE` antes de decidir (`:215`, `:266`);
   - recusa com código de erro que a API traduz: `P0002` (não encontrada), `42501` (sem acesso), `23503` (categoria fora do catálogo);
   - tem teste pgTAP de quem pode e de quem não pode (`supabase/tests/12_sugestao_categoria.test.sql`, `13_decisao_sindico.test.sql`, `14_classificacao_bloqueios.test.sql`).
6. **A regra de acesso se testa no banco**, em pgTAP, um arquivo `.test.sql` por assunto (`supabase/README.md:9`).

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
