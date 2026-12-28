# Aciona | AI-assisted maintenance triage

Aciona helps property managers prioritize maintenance requests from residents. AI suggests a category and priority. The manager can revise the priority, explain the decision and keep the original suggestion on record.

A resident reports water on the garage ramp. The AI suggests **Medium**. When the front desk confirms that water is spreading into the hallway, the manager raises the priority to **High**. The next person on duty can see [what changed and why](docs/design/mobile/ORB-15-04-historico-media-alta.png).

[Read the product management case study](product-management/README.md) · [Support Hugo on GitHub Sponsors](https://github.com/sponsors/hugomorasneto?metadata_campaign=aciona_readme_en)

Your support helps me maintain this case study and write practical examples of human review in AI-assisted workflows.

*Product management by Hugo Moraes Neto. Team Órbita built and tested Aciona during Orion Bootcamp using fictional data.*

| AI suggestion · Sugestão da IA | Manager review · Revisão do síndico |
| :---: | :---: |
| <img src="docs/design/mobile/ORB-15-02-prioridade-no-detalhe.png" width="245" alt="AI suggests Medium for water on the garage ramp. A IA sugere prioridade média para a água na rampa da garagem."> | <img src="docs/design/mobile/ORB-15-03-revisar-prioridade.png" width="245" alt="The manager selects High and records the new information. O síndico escolhe prioridade alta e registra a informação da portaria."> |

## Aciona | Triagem de manutenção com IA

O Aciona ajuda o síndico a priorizar as ocorrências relatadas pelos moradores. A IA sugere uma categoria e uma prioridade. O síndico pode rever a prioridade e explicar a decisão sem perder a recomendação original.

Um morador relata água na rampa da garagem. A IA sugere prioridade **média**. Quando a portaria confirma que a água está avançando pelo corredor, o síndico eleva a prioridade para **alta**. O histórico mostra à próxima pessoa de plantão o que mudou e por quê.

[Conheça as decisões de produto em inglês](product-management/README.md) · [Apoie Hugo pelo GitHub Sponsors](https://github.com/sponsors/hugomorasneto?metadata_campaign=aciona_readme_pt)

Seu apoio me ajuda a manter este estudo de caso e a escrever exemplos práticos de revisão humana em fluxos com IA.

*Gestão de produto por Hugo Moraes Neto. A equipe Órbita desenvolveu e testou o Aciona no Orion Bootcamp com dados fictícios.*

## Tecnologias

- **React 19**: biblioteca da interface.
- **Vite 8**: servidor de desenvolvimento e build.
- **React Router 7**: rotas.
- **Supabase** (`@supabase/supabase-js` 2): login e sessão. Os dados vêm da [API](api/README.md).
- **CSS**: estilização, com os tokens em `web/src/styles/variables.css`.
- **Inter** (`@fontsource/inter`): tipografia.
- **Lucide** (`lucide-react`): ícones.
- **ESLint 10**: análise estática.
- **`node --test`**: testes do front, sem biblioteca extra.

## Pré-requisitos

- [Node.js](https://nodejs.org/) 24, a mesma versão do CI. O `npm test` usa um glob que o Node.js 20 não aceita.
- npm, que vem com o Node.js.
- Git, para clonar o repositório.
- Docker, para o Supabase local.

## Como executar localmente

O front precisa da API e do Supabase locais rodando.

### 1. Subir o Supabase e a API

Na raiz do projeto:

```sh
npx supabase start                        # banco local, com as contas fictícias do seed
node --env-file=api/.env api/server.mjs   # API em http://127.0.0.1:3000
```

Antes, crie o `api/.env` a partir do [api/.env.example](api/.env.example), com o endereço e a chave publicável que o `npx supabase status` mostra. Os detalhes estão no [README do banco](supabase/README.md#como-rodar) e no [README da API](api/README.md#como-rodar-e-testar). As sugestões da IA só funcionam com as variáveis `OPENAI_*` preenchidas; sem elas, o resto do fluxo funciona.

### 2. Configurar o front

Em outro terminal:

```sh
cd web
npm ci                    # instala as versões do package-lock.json
cp .env.example .env      # depois, troque a chave pela "Publishable key" do npx supabase status
```

O `web/.env` tem três variáveis, todas públicas: `VITE_API_URL` (a API local), `VITE_SUPABASE_URL` (o Supabase local) e `VITE_SUPABASE_PUBLISHABLE_KEY`. O git ignora esse arquivo.

### 3. Iniciar o front

```sh
npm run dev
```

Abra `http://localhost:5173/` e entre com uma conta do seed: a tela de login mostra as contas de demonstração, e a senha fictícia está no [supabase/seed.sql](supabase/seed.sql). Para encerrar, pressione `Ctrl + C`.

## Rotas disponíveis

As rotas ficam em [web/src/App.jsx](web/src/App.jsx). As marcadas com login usam o `RotaProtegida`: sem sessão, levam para `/login`. O papel não é conferido na rota: a página só mostra o que a API devolve para a conta.

| Rota | Página | Login | Quem usa |
|---|---|---|---|
| `/` e `/login` | Login | não | todos. Depois de entrar, o síndico vai para a fila e o morador, para o registro |
| `/home` | Página inicial provisória | não | ninguém chega por link |
| `/ocorrencias/nova` | Registro de ocorrência | sim | morador e síndico |
| `/ocorrencias/fila` | Fila de ocorrências | sim | síndico. Quem não é síndico de nenhum condomínio volta para o registro |
| `/ocorrencias/:numero` | Detalhe da ocorrência | sim | síndico do condomínio da ocorrência; para os outros, "Ocorrência não encontrada." |
| `/responsaveis?condominio=ID` | Responsáveis do condomínio | sim | síndico. Quem não é síndico de nenhum condomínio volta para o registro |

## Validação do projeto

Na pasta `web/`:

```sh
npm test          # testes com o node --test, sem servidor
npm run lint      # ESLint
npm run build     # versão de produção, na pasta dist/
npm run preview   # serve o build localmente
```

O que os testes cobrem está no [README do front](web/README.md#testes).

## Estrutura do projeto

```text
aciona/
├── AGENTS.md       regras comuns para as IAs que trabalham no repositório
├── api/            a API, em Node.js 24 e sem dependências (README e AGENTS.md próprios)
├── web/            o front, em React e Vite
├── supabase/       o banco: migrações, RLS, testes pgTAP e seed (README e AGENTS.md próprios)
├── docs/           decisões, glossário, guias do time, design e evidências
└── ia/             a comparação de modelos da sugestão de categoria
```

Dentro de `web/`:

```text
web/
├── AGENTS.md       regras para mudanças no front
├── DESIGN.md       guia de design: tokens, componentes e textos
├── README.md       testes, responsáveis e publicação
├── public/         arquivos copiados para o build, como o .htaccess
├── src/
│   ├── assets/        imagens
│   ├── components/    componentes reutilizáveis, com o .css ao lado
│   ├── lib/           cliente do Supabase, só para login e sessão
│   ├── ocorrencias/   regras do registro de ocorrência e das perguntas complementares
│   ├── pages/         uma página por rota
│   ├── responsaveis/  regras da tela de responsáveis, em módulos puros
│   ├── services/      cliente da API (api.js): toda chamada passa por ele
│   ├── styles/        tokens e estilos globais
│   ├── App.jsx        rotas
│   └── main.jsx       ponto de entrada
├── test/           testes do node --test
├── ops/            script de publicação (publicar-front.mjs)
├── .env.example    modelo do .env
└── package.json
```

Os `AGENTS.md` ([raiz](AGENTS.md), [api](api/AGENTS.md), [web](web/AGENTS.md) e [supabase](supabase/AGENTS.md)) são as regras para as IAs que trabalham no repositório.

## Desenvolvimento

Contribuições seguem o fluxo de branches e pull requests do time: a branch sai da `develop`, com o número do card (`ORB-nn`) no nome e nos commits.

Tela nova ou mudança visual segue o [guia de design](web/DESIGN.md), com os prints das telas em [docs/design/](docs/design/telas.md).

Antes de abrir um pull request, na pasta `web/`:

```sh
npm test
npm run lint
npm run build
```

---

**Time Órbita — Orion Bootcamp**