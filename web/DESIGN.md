# Design do front do Aciona

Regras para quem implementa telas em `web/`, pessoa ou IA. Complementa o [AGENTS.md](AGENTS.md). Quando os prints e este arquivo mudarem, os dois são atualizados no mesmo PR.

## Onde ver as telas

- **Os prints ficam no repositório**, e o [catálogo](../docs/design/telas.md) liga cada card às telas, aos protótipos do Figma e ao card no Linear. Não é preciso acesso ao Figma para implementar.
- **Vigentes** em [docs/design/mobile/](../docs/design/mobile/) e [docs/design/desktop/](../docs/design/desktop/). **Acervo** das rodadas anteriores em [docs/design/historico/](../docs/design/historico/), só para consulta.
- **O aceite do card no Linear define o recorte.** Se um print e o card discordarem, vale o card.
- **A referência é o mobile.** Os prints desktop mostram como a mesma tela usa a largura extra (veja [Desktop](#desktop)).
- Quando o desktop e o mobile divergem, segue o mobile. Exemplo: o status `em_andamento` aparece como **Em atendimento**.

## Como usar um print

- Abra o print da tela do card e trate-o como o alvo visual. Com uma IA, passe o caminho do PNG para ela ler a imagem.
- Monte o layout com flex ou grid, com os componentes de `src/components` e os tokens de `src/styles/variables.css`. Não meça pixel a pixel: use a tabela de tokens abaixo.
- Copie os textos do print exatamente, inclusive a pontuação. Os dados (nomes, números, datas) são fictícios e vêm da API.
- Se o print e este arquivo discordarem, avise o time no card antes de escolher.

## Tokens

As cores dos prints já existem como variáveis. Os valores ficam em [src/styles/variables.css](src/styles/variables.css). Não escreva cor em hexadecimal num `.css` de componente: use a variável. Se precisar de um valor novo, crie a variável primeiro.

| Nos prints | Variável |
| --- | --- |
| `#152B2B` texto principal, títulos | `--color-text-primary` |
| `#4B625F` texto de apoio, local, data, aba inativa | `--color-text-secondary` |
| `#07575A` marca, botão principal, link, pergunta, aba ativa | `--color-primary` |
| verde-claro do selo de papel (ex.: "Síndico") | `--color-primary-light` |
| fundo verde da tela | `--color-canvas` |
| branco do cabeçalho, dos cards e da barra de abas | `--color-background` |
| linhas e bordas de card | `--color-border` |
| `#A52F36` erro (título do aviso e borda do campo) | `--color-error` |
| fundo rosado do aviso de erro | `--color-error-background` |
| `#1D4ED8` selo "Registrada" | `--color-status-registered` e `-background` |

- Fonte: Inter, já carregada no `index.css` (400, 500, 600 e 700).
- Cantos: card com `--radius-lg`, botão e campo com `--radius-sm`, selo com `999px`.
- Espaços: use as variáveis `--spacing-*`. Nos prints, a margem lateral da tela no mobile é 20 px, e o espaço interno do card é 16 px.

## Tipografia (no mobile)

| Papel | Tamanho e peso |
| --- | --- |
| Título da tela (`h1`) | 26 a 28px, 700 |
| Título de card (`h2`) | 17 a 19px, 700 |
| Corpo, relato, valor de campo | 14 a 15px, 400 |
| Rótulo de campo | 13px, 700 |
| Data, local, legenda | 12 a 13px, 400, `--color-text-secondary` |
| Texto de selo | 11,5 a 12px, 700 |
| Texto de botão | 14 a 15px, 700 nos prints (o `Button` usa 600; veja [Prints × código hoje](#prints--código-hoje)) |

## Estrutura das telas

Nos prints, toda tela logada segue esta ordem (o que o código já faz diferente está em [Prints × código hoje](#prints--código-hoje)):

1. **Cabeçalho branco** com a borda de baixo em `--color-border`: a marca (`Brand`) à esquerda e o selo do papel (Morador, Síndico ou Prestador) à direita.
2. **Contexto**: o link "Voltar para a fila", quando houver, e o nome do condomínio ativo.
3. **Título da tela** (`h1`) e uma linha de apoio.
4. **Conteúdo em cards brancos** sobre o fundo `--color-canvas`, um assunto por card (ex.: "Relato original", "Informações complementares").
5. **Barra de abas embaixo, só para o síndico, no mobile** (ainda não existe; veja [Componentes](#componentes)): Ocorrências, Pendências e Responsáveis. A aba ativa fica em `--color-primary`, em 700 e com um traço em cima. As outras ficam em `--color-text-secondary`.

### Desktop

A mesma estrutura, com estas diferenças (veja os prints desktop no [catálogo](../docs/design/telas.md)):

- O cabeçalho traz o seletor de condomínio ao lado da marca, e o selo do papel e o "Sair" à direita.
- O conteúdo fica centralizado, com largura máxima de 1080 px e margem lateral de 100 px na tela de 1280 px.
- Os cards podem ficar em duas colunas iguais. Exemplo: dados da ocorrência à esquerda e histórico à direita.
- Os botões têm largura própria (cerca de 240 px), em vez de ocupar o card inteiro.
- A barra de abas de baixo é só do mobile.

Botões de ação ocupam a largura do card no mobile. A ação principal usa `Button` `primary`; a ação alternativa (Cancelar, Voltar) usa `secondary`. O `Button` já ocupa 100% da largura; para a largura própria do desktop, limite a largura no elemento que envolve o botão.

### Prints × código hoje

As telas que já existem não seguem os prints em tudo. **Não ajuste uma tela existente para ficar igual ao print sem um card que peça.** Tela nova segue os prints; mudança numa tela existente segue o padrão que ela já tem.

| Ponto | Nos prints | No código hoje |
| --- | --- | --- |
| Cabeçalho | Borda embaixo; selo do papel à direita | Sem borda; papel em texto simples e o botão "Sair" (`PageHeader`) |
| Marca | Texto em `--color-text-primary` | Texto em `--color-primary` (`PageHeader.css`) |
| Fundo da tela | `--color-canvas` | `--color-canvas` no registro e nos responsáveis; `--color-primary-light` na fila |
| Largura do conteúdo | Até 1080 px no desktop | 1080 px na fila a partir de 1024 px (ORB-94); 960 px nos responsáveis, 560 px no registro, 420 px no login |
| Margem lateral | 20 px no mobile | 24 px na fila e nos responsáveis e 16 px no registro; cai para 12 a 16 px nas telas estreitas |
| Uso de tokens | Tudo por variável | O `Login.css` ainda tem medidas soltas em px (ex.: `padding: 48px 32px`) |
| Quebras de layout | Uma tela mobile e uma desktop | `max-width` em 480, 600, 680 e 760 px, conforme a tela; a fila vira tabela a partir de 1024 px (`useTelaLarga`, ORB-94) |
| Número na fila | `--color-primary`, 700 | 12 px, 600, `--color-text-secondary` (`OccurrenceItem`) |
| Texto do botão | 700 | 600 (`Button`) |
| Data | "Hoje, 18:42" | `dd/mm/aaaa` na fila e "Hoje, hh:mm" no detalhe (ORB-121), as duas no horário de Brasília |
| Fila no desktop | Tabela: Ocorrência, Prioridade, Protocolo, Data, Status e "›" | Igual (ORB-94 e ORB-136), com o nome das colunas em texto discreto e a categoria compacta ("Revisar categoria") abaixo do título |

## Componentes

Reaproveite o que existe antes de criar. Componente novo vai em `src/components`, um por arquivo, com o `.css` ao lado.

| Nos prints | Use |
| --- | --- |
| Marca "Aciona" com o ícone | `Brand` |
| Cabeçalho com papel e Sair | `PageHeader` |
| Botão principal ou alternativo | `Button` (`variant="primary"` ou `"secondary"`) |
| Campo com rótulo | `Input`, `Textarea` |
| Selo de status | `StatusBadge` (`registered`, `progress`, `resolved`) |
| Aviso de erro ou de sucesso no topo do card | `FeedbackMessage` |
| Carregando de um bloco (tela, lista ou card) | `Carregando`. Dentro de botão ou de seletor, só o texto "Carregando…" |
| Item da fila | `OccurrenceItem` |
| Sugestão de agrupamento e incidente na fila | `Agrupamento` (com `SugestaoAgrupamento` e `Incidente`) |
| Perguntas opcionais do relato | `PerguntasComplementares` |
| Escolha de condomínio | `CondominiumSelector`, `CondominiumCard` |
| Responsáveis | `ResponsavelForm`, `ResponsaveisLista` |
| Conclusão, solução e histórico no detalhe | `Conclusao`, `Solucao` (dentro do `Encaminhamento`) |
| Barra de abas do síndico | ainda não existe |
| Selo de papel no cabeçalho | ainda não existe; hoje o `PageHeader` mostra o papel em texto simples |

A barra de abas e o selo de papel aparecem nos prints, mas **só entram com card próprio**. Um card que usa uma tela com esses elementos (ex.: ORB-110, ORB-112) implementa só o conteúdo da tela e mantém o cabeçalho e a navegação de hoje.

## Janela (dialog)

Use `<dialog>` para uma edição curta que pede confirmação sem sair do detalhe. Abra com `showModal()`: o fundo fica inerte e o foco entra na janela. Esc e Cancelar fecham e devolvem o foco ao acionador. Durante a gravação não feche nem envie de novo. Depois de salvar, leve o foco ao título do card atualizado. No desktop, alinhe os botões à direita: Cancelar secundário, seguido da ação principal; no celular, empilhe os botões.

## Textos e estados

Os nomes vêm do [glossário](../docs/glossario.md). O texto da tela é este:

| Dado | Texto na tela |
| --- | --- |
| `status` `registrada` | Registrada |
| `status` `em_andamento` | Em atendimento |
| `status` `resolvida` | Resolvida |
| `classificacao` `sugerida` | Categoria sugerida pela IA |
| `classificacao` `a_classificar` | A classificar |
| `classificacao` `confirmada` | Categoria confirmada |
| `classificacao` `corrigida` | Categoria corrigida pelo síndico |
| classificação sem dados | Classificação indisponível |
| prioridade: mesmo nível já definido pelo síndico, outra justificativa (card) | A prioridade continua {nível}. A justificativa anterior foi mantida. |
| prioridade: outra aba mudou o nível e o detalhe foi relido (janela) | A prioridade mudou em outra aba. Confira a prioridade atual antes de salvar de novo. |
| prioridade: relato concluído ou agrupado durante a edição (card) | Este relato não pode mais ter a prioridade revisada. |
| prioridade: falha ao salvar ou ao reler o nível alterado em outra aba (janela) | Não foi possível salvar a prioridade. Tente novamente. |
| prioridade: revisão salva ou reenvio idêntico (card) | Prioridade salva. |
| número da ocorrência | `AC-0000` |
| data | `dd/mm/aaaa`, com `Intl.DateTimeFormat('pt-BR')`; no detalhe, "Hoje, hh:mm", "Ontem, hh:mm" ou `dd/mm/aaaa, hh:mm`, no horário de Brasília (`src/ocorrencias/data.js`) |

Os textos acima são os do código hoje (`OccurrenceItem` e, no formato da data do detalhe, `src/ocorrencias/data.js`). Os prints mostram outros formatos de data ("Hoje, 18:42"), e nenhum print do repositório mostra a classificação. Mudança nesses textos só entra com card que peça.

Toda tela com dados cobre estes estados, como nos prints:

- **Carregando**, sem pular o layout.
- **Vazio**, com uma frase do que vai aparecer ali (ex.: "Nenhuma ocorrência").
- **Erro**, com um título curto, uma frase que diz que o que a pessoa escreveu foi preservado e o botão "Tentar novamente".
- **Sem acesso**, igual ao de "não encontrado" (ORB-112).

Na interface, o que a IA produz aparece marcado como vindo dela: "Categoria sugerida pela IA" ou "Perguntas sugeridas por IA". A IA não decide sozinha; o síndico confirma.

O quadro "Contas de demonstração" do login existe por decisão do ORB-67 e continua até o PO decidir o contrário. Os prints do ORB-111 mostram só os estados do aviso e não removem o quadro.

## Acessibilidade

- Contraste: use as cores dos tokens, que já foram escolhidas para isso. Não clareie texto.
- Foco visível com `--color-focus`, como em `Button`.
- Área de toque de 44px ou mais (`Button` já tem `min-height: 44px`).
- A jornada fila → detalhe → fila funciona por teclado.
- Mensagem de erro com `role="alert"`.

## Antes do PR

- Compare a tela em 390px de largura com o print do card, e depois numa largura de desktop.
- Nenhuma cor ou tamanho solto: tudo sai de `variables.css`.
- Os textos seguem a tabela acima.
- `npm test`, `npm run lint` e `npm run build` sem erro.
