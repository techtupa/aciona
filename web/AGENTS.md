# Front do Aciona: regras para mudanças

Valem para qualquer alteração em `web/`. Como rodar e a organização do código estão no [README da raiz](../README.md).

## Dados

- Toda chamada à API passa por `src/services/api.js` (`chamarApi`). Páginas e componentes não usam `fetch`.
- O cliente do Supabase (`src/lib/supabase.js`) é só para login e sessão. Os dados vêm sempre da API ([contratos](../api/CONTRATOS.md)).

## Organização

- Componentes em `src/components`, um por arquivo, com o `.css` ao lado quando tem estilo. Os tokens ficam em `src/styles/variables.css`.
- Páginas em `src/pages`. As rotas ficam no `App.jsx`, e a tela de quem está logado vai dentro de `RotaProtegida`.

## Ambiente

- As variáveis `VITE_*` ficam só no `.env.local`. Entrou variável nova, atualize o `.env.example`.

## Antes do PR

- `npm run lint` e `npm run build`, sem erro.
