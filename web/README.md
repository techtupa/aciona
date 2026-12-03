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

`npm test` roda os testes do script de publicação (`ops/publicar-front`). As conferências que não precisam de servidor rodam sempre. O espelhamento por FTPS roda contra um servidor FTPS descartável, num contêiner com certificado autoassinado, e precisa do `lftp` e do Docker com a imagem que o teste indica (`docker pull ...`). Sem eles, essa parte é pulada e o aviso diz o que falta. Precisa também do Node.js 24 e do `git`.

## Publicação

O front não é publicado à mão. Ele sai pela `stage`, junto com a API: o merge de um PR da `develop` para a `stage` dispara a publicação. O GitHub gera o build do commit na prévia (que mostra o que será enviado e apagado, sem enviar nem apagar nada) e, depois da segunda aprovação do ambiente `aciona-front`, envia o mesmo build por FTPS para a pasta do site na Hostinger. O envio espelha o build (apaga o que não está nele). O `.htaccess` fica em `public/` e entra no build, e a publicação gera o `versao.json` com o SHA no ar. O rastro de cada publicação é o histórico de deployments do ambiente. O passo a passo, a configuração do administrador, o rollback e a emergência estão em [Publicar pela stage](../api/README.md#publicar-pela-stage).
