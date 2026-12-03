# React + Vite

This template provides a minimal setup to get React working in Vite with HMR and some ESLint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the ESLint configuration

If you are developing a production application, we recommend using TypeScript with type-aware lint rules enabled. Check out the [TS template](https://github.com/vitejs/vite/tree/main/packages/create-vite/template-react-ts) for information on how to integrate TypeScript and [`typescript-eslint`](https://typescript-eslint.io) in your project.

## Testes

`npm test` roda os testes do script de publicação (`ops/publicar-front`) contra um repositório Git local, sem rede. Precisa do Node.js 24 e do `git`.

## Publicação

O front não é publicado à mão. Ele sai pela release, junto com a API: o GitHub gera o build do commit da release e grava na branch `deploy/aciona`, depois da aprovação do ambiente `aciona-front`. O `.htaccess` fica em `public/` e entra no build, e a release gera o `versao.json` com o SHA no ar. O passo a passo, a configuração do administrador e como reverter estão em [Publicar uma release](../api/README.md#publicar-uma-release).
