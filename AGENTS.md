# Aciona: regras comuns para as IAs

Vale para qualquer ferramenta de IA que trabalhe neste repositório. O detalhe de cada pasta está no `AGENTS.md` dela.

Aciona é uma plataforma de triagem e encaminhamento de ocorrências condominiais.

## Onde está cada parte

- `api/`: a API, em Node.js 24 e sem dependências. Regras em [api/AGENTS.md](api/AGENTS.md); contrato de cada rota em [api/CONTRATOS.md](api/CONTRATOS.md).
- `web/`: o front, em React e Vite. Regras em [web/AGENTS.md](web/AGENTS.md).
- `supabase/`: o banco (migrações, RLS, testes pgTAP e seed). Regras em [supabase/AGENTS.md](supabase/AGENTS.md).
- `ia/`: a comparação de modelos da sugestão de categoria. A sugestão em si fica na API (`api/src/ocorrencias/sugestao-categoria.mjs`).
- `docs/`: decisões em [docs/decisoes/](docs/decisoes/), glossário e guias do time, e os resultados e as evidências da IA do produto em `docs/ia/` (`resultados/` e `evidencias/`).
- `docs/evidencias/`: evidências de verificações do time, fora da IA do produto (uma por card, em texto com data).

## Princípios

- **TDD:** o teste vem antes do código ([testes](api/AGENTS.md#testes)).
- **SOLID:** cada camada tem uma função, e o serviço recebe o repositório em vez de importá-lo ([camadas](api/AGENTS.md#camadas)).
- **KISS:** sem dependência nova na API, só o que vem com o Node.js 24 ([limites](api/AGENTS.md#limites)).
- **DRY:** o roteador cuida de CORS, 404, 405 e 500, e o handler não os repete ([rota nova](api/AGENTS.md#rota-nova)).

## Em qualquer mudança

- O número do card (`ORB-nn`) vai no nome da branch e no commit.
- Faça só o que o card pede. Sem código morto e sem TODO.
- Segredos só em `.env`, que não entra no repositório. O modelo fica no `.env.example`, sem valor secreto.
- Sem `service_role`: quem decide o acesso é a RLS, com o token da própria pessoa ([decisão 0001](docs/decisoes/0001-acesso-ao-banco.md)).
- O contrato de uma rota muda no mesmo PR que muda a rota ([api/CONTRATOS.md](api/CONTRATOS.md)).
