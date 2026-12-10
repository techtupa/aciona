# Front do Aciona: regras para mudanças

Valem para qualquer alteração em `web/`. Como rodar e a organização do código estão no [README da raiz](../README.md).

## Dados

- Toda chamada à API passa por `src/services/api.js` (`chamarApi`). Páginas e componentes não usam `fetch`.
- O cliente do Supabase (`src/lib/supabase.js`) é só para login e sessão. Os dados vêm sempre da API ([contratos](../api/CONTRATOS.md)).

## Organização

- Componentes em `src/components`, um por arquivo, com o `.css` ao lado quando tem estilo. Os tokens ficam em `src/styles/variables.css`.
- Tela nova ou mudança visual segue o [DESIGN.md](DESIGN.md): prints das telas, tokens, componentes e textos.
- Páginas em `src/pages`. As rotas ficam no `App.jsx`, e a tela de quem está logado vai dentro de `RotaProtegida`.
- Responsáveis (`src/responsaveis/`), registro de ocorrência (`src/ocorrencias/`), revisão de prioridade (`src/prioridade/`), login (`src/login/`), encaminhamento (`src/encaminhamento/`) e leitura com nova tentativa (`src/leitura/`): a regra fica em módulos puros, sem React, e as páginas e os componentes só mostram o que eles calculam. Os testes ficam em `test/`, são escritos antes do código e rodam com o `node --test`. As outras telas ainda não seguem esse formato.

## Ambiente

- Variáveis `VITE_*` num arquivo `.env` da pasta `web/`, que o git ignora, seguindo o `.env.example`; variável nova entra também no `.env.example`.
- Toda variável `VITE_*` vai para o navegador: só valor público, como a chave publicável do Supabase. Segredo (chave de IA, `service_role`) nunca entra no front.
- O `.htaccess` fica em `public/` e entra no build. O `versao.json` não existe no repositório: a publicação o gera (`{"sha"}`). O front sai da `stage` por FTPS para a hospedagem, sem branch de implantação, em duas aprovações (prévia e envio), e a hospedagem só é escrita por `ops/publicar-front` ([como publicar](../api/README.md#publicar-pela-stage)).

## Antes do PR

- `npm test`, `npm run lint` e `npm run build`, sem erro. O CI do PR (`verify-web`) roda os mesmos comandos no Node do `web/.nvmrc`; o resultado aparece no PR, e o revisor confere nele.
