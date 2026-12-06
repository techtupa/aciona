# React + Vite

This template provides a minimal setup to get React working in Vite with HMR and some ESLint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the ESLint configuration

If you are developing a production application, we recommend using TypeScript with type-aware lint rules enabled. Check out the [TS template](https://github.com/vitejs/vite/tree/main/packages/create-vite/template-react-ts) for information on how to integrate TypeScript and [`typescript-eslint`](https://typescript-eslint.io) in your project.

## Design

Tela nova ou mudança visual segue o [DESIGN.md](DESIGN.md). Os prints das telas e o catálogo por card estão em [docs/design/](../docs/design/telas.md).

## Testes

`npm test` roda os testes com o `node --test`, sem dependência nova:

- **Tela de responsáveis (ORB-58):** a lógica fica em módulos puros de `src/responsaveis/` e o cliente em `src/services/api.js`. Os testes (`test/*-responsaveis.test.mjs` e `test/elegiveis.test.mjs`) usam um `fetch` falso e não precisam de servidor. A renderização (JSX e CSS) não tem teste automatizado: é conferida por `npm run lint`, `npm run build` e no navegador ([evidência](../docs/evidencias/2026-12-03-orb-58-conferencia-no-navegador.txt)).
- **Publicação (`ops/publicar-front`):** as conferências que não precisam de servidor rodam sempre. O espelhamento por FTPS roda contra um servidor FTPS descartável, num contêiner com certificado autoassinado, e precisa do `lftp` e do Docker com a imagem que o teste indica (`docker pull ...`). Sem eles, essa parte é pulada e o aviso diz o que falta. Precisa também do Node.js 24 e do `git`.

## Testes no CI

O workflow `verify-web` (`.github/workflows/verify-web.yml`) roda em todo PR para a `develop` que altere `web/**` ou o próprio workflow: `npm ci`, `npm run lint`, `npm test` e `npm run build`, os mesmos comandos de "Antes do PR". O Node vem do `web/.nvmrc`, o mesmo arquivo que o `publicar-stage.yml` usa; para trocar a versão, troque só o `web/.nvmrc`.

- O CI testa a junção do PR com a `develop`. O resultado vale para a `develop` do momento do último push. Se a `develop` andar, atualize a branch para o CI rodar de novo.
- Não usa segredo nem as variáveis do ambiente `aciona-front`: o build sai sem as `VITE_*`. Quem confere que a publicação tem as variáveis é o job da `stage`.
- O espelhamento por FTPS (`ops/publicar-front`) é pulado no CI, porque o runner não tem o `lftp` nem a imagem do servidor FTPS; as conferências que não precisam de servidor rodam. O resumo do job mostra quantos testes passaram e quantos foram pulados.
- Por enquanto o check só informa: ele não bloqueia o merge. Torná-lo obrigatório muda a proteção da `develop` e é decisão do time com a revisora.

## Responsáveis do condomínio (ORB-58)

O síndico configura quem atende cada área no condomínio ativo. A tela é `/responsaveis?condominio=ID`, com o botão "Responsáveis" na fila e o "Voltar à fila" de volta. É só configuração: a sugestão de responsável no encaminhamento é do ORB-20 (decisão em [0003](../docs/decisoes/0003-responsavel-por-area.md)).

**Integração.** Usa as rotas do [contrato](../api/CONTRATOS.md): `GET /condominios/{id}/responsaveis`, `GET /condominios/{id}/pessoas-elegiveis` (todas as páginas, `por_pagina=100`) e `PUT` e `DELETE /condominios/{id}/areas/{area}/responsavel`. Quem autoriza é o backend; o front só mostra o que ele devolve.

**Código.** `pages/Responsaveis.jsx` faz as chamadas e monta a tela, com `key` pelo condomínio como a fila. As regras estão em `src/responsaveis/`: `elegiveis.js` (filtro por área e busca de todas as páginas), `estado.js` (o reducer e o que a tela mostra), `resultado.js` (resposta da API em ação) e `textos.js` (todos os textos).

**Estados e textos.**

| Estado | O que aparece |
| --- | --- |
| Carregando | "Carregando…" |
| Falha de consulta | "Não foi possível carregar os responsáveis. Tente de novo.", com o botão "Tentar de novo" |
| Área sem responsável | "Nenhum responsável configurado" |
| Condomínio sem pessoa elegível | "Nenhuma pessoa elegível neste condomínio." (seleção e salvar desabilitados) |
| Área sem pessoa elegível, e o condomínio tem outras | "Nenhuma pessoa elegível para esta área." (seleção e salvar desabilitados) |
| Pessoa escolhida | "Telefone de contato não informado." (o contrato não traz telefone) |
| Salvando | "Salvando…", com os controles desabilitados; um segundo envio é ignorado |
| Sucesso | "Responsável salvo." e "Associação removida.", só depois da confirmação da API |
| Falha ao salvar | "Não foi possível salvar. Sua seleção foi mantida. Tente novamente." |
| 409 `responsavel_alterado` | "O responsável desta área foi alterado por outra pessoa. A lista foi atualizada; confira antes de salvar." A tela lê a lista de novo e não deixa salvar até ela chegar |
| Responsável sem nome | "Responsável sem nome cadastrado", nunca e-mail nem id |
| Troca de condomínio | recomeça do zero; a resposta pendente do condomínio anterior é descartada |

**Decisões.**

- **Filtro por área.** A tela oferece só quem tem a área escolhida (regra do ORB-57; o `PUT` recusa os demais). O protótipo oferecia todos os elegíveis do condomínio para qualquer área.
- **Só o nome.** O contrato não traz função profissional, e o papel de acesso (`sindico`, `morador`, `prestador`) não aparece no lugar dela.
- **Textos que o protótipo não trazia** (o 409, "Responsável sem nome cadastrado", a falha de consulta e "Nenhuma pessoa elegível para esta área.") foram combinados com o PO.

**Limites do protótipo.** O protótipo do card usa dados fictícios e não se conecta à API: não comprova teste da aplicação. A tela "Encaminhar ocorrência" dele é do ORB-20 e não foi feita aqui. O que foi conferido na tela real está na [evidência](../docs/evidencias/2026-12-03-orb-58-conferencia-no-navegador.txt).

## Publicação

O front não é publicado à mão. Ele sai pela `stage`, junto com a API: o merge de um PR da `develop` para a `stage` dispara a publicação. O GitHub gera o build do commit na prévia (que mostra o que será enviado e apagado, sem enviar nem apagar nada) e, depois da segunda aprovação do ambiente `aciona-front`, envia o mesmo build por FTPS para a pasta do site na Hostinger. O envio espelha o build (apaga o que não está nele). O `.htaccess` fica em `public/` e entra no build, e a publicação gera o `versao.json` com o SHA no ar. O rastro de cada publicação é o histórico de deployments do ambiente. O passo a passo, a configuração do administrador, o rollback e a emergência estão em [Publicar pela stage](../api/README.md#publicar-pela-stage).
