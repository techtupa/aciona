# Telas do Aciona · acervo de 05/12/2026

Prints do Figma **Aciona · Fluxo do MVP**, exportados em 05/12/2026, com dados fictícios. As regras de design estão no [web/DESIGN.md no GitHub](https://github.com/techtupa/aciona/blob/e9299172e00c70eee0f47195ef1dd4da55fd8de7/web/DESIGN.md).

- [Mobile](#mobile), em `mobile/`, com 390 px de largura. É a referência principal.
- [Desktop](#desktop), em `desktop/`, com 1280 px de largura. Mostra como a mesma tela usa mais espaço.

**Consulte o [catálogo de 07/12](../../telas.md) para as referências vigentes.** Esta página preserva a exportação anterior.

## Cards com protótipo novo

Estes cards mudaram depois do export ou não estão nos prints. Use os prints e os links do Figma do próprio card.

| Card | O que mudou |
| --- | --- |
| [ORB-20](https://linear.app/hugo-moraes-neto/issue/ORB-20) · Assumir ou delegar | O detalhe junta relato, categoria e Próxima ação (Delegar ou Assumir). **Agendar fica fora do escopo**: os prints de Agendar daqui não valem para este card. Os prints do ORB-42 (mobile) e do ORB-20 (desktop) abaixo são da versão anterior. |
| [ORB-110](https://linear.app/hugo-moraes-neto/issue/ORB-110) · Detalhe do síndico | O card tem o detalhe desktop com complementos. |
| [ORB-14](https://linear.app/hugo-moraes-neto/issue/ORB-14) · Prioridade sugerida | Telas novas, mobile e desktop. |
| [ORB-90](https://linear.app/hugo-moraes-neto/issue/ORB-90) · Agrupar em incidente | Telas novas, mobile e desktop. |
| [ORB-123](https://linear.app/hugo-moraes-neto/issue/ORB-123) · Envio com um botão | Depois das perguntas, um único botão, **Enviar ocorrência**. Os prints 01 e 05 do ORB-113 ainda mostram duas ações. |

Nos protótipos do ORB-20 e do ORB-14, o AC-0102 aparece como "Em andamento". Use **Em atendimento**, como diz o ORB-20 e como o código mostra para `em_andamento`.

# Mobile

## Referência principal

Cards atuais. Na dúvida, estas telas valem sobre as outras.

### ORB-110 · Detalhe da ocorrência para o síndico

| Tela | O que mostra |
| --- | --- |
| [01 Fila compacta](mobile/ORB-110-01-fila-compacta.png) | Fila em cards com número, status, título, local e hora. Barra de abas embaixo. |
| [02 Detalhe com complementos](mobile/ORB-110-02-detalhe-com-complementos.png) | "Voltar para a fila", relato original e "Informações complementares" (perguntas da IA e respostas do morador). |
| [03 Detalhe sem complementos](mobile/ORB-110-03-detalhe-sem-complementos.png) | Só o relato original, sem a seção de complementos. |
| [04 Alternativa com card expandido](mobile/ORB-110-04-alternativa-card-expandido.png) | Opção estudada: o detalhe abre dentro da própria fila. |

### ORB-111 · Estados do login

| Tela | O que mostra |
| --- | --- |
| [Estados do login](mobile/ORB-111-estados-do-login.png) | Cinco estados lado a lado: prestador já vinculado, conta bloqueada, acesso indisponível, e-mail ou senha incorretos e falha temporária. |

### ORB-112 · Links para condomínio sem acesso

| Tela | O que mostra |
| --- | --- |
| [01 Fila: link sem acesso](mobile/ORB-112-01-fila-link-sem-acesso.png) | "Condomínio indisponível", com o botão para ir ao condomínio da pessoa. |
| [02 Fila do Aurora](mobile/ORB-112-02-fila-aurora.png) | Destino depois do botão. |
| [03 Formulário: link sem acesso](mobile/ORB-112-03-formulario-link-sem-acesso.png) | Mesmo aviso no registro de ocorrência. |
| [04 Formulário do Aurora](mobile/ORB-112-04-formulario-aurora.png) | Destino depois do botão. |
| [05 Responsáveis: link sem acesso](mobile/ORB-112-05-responsaveis-link-sem-acesso.png) | Aviso com "Escolher condomínio", para quem tem mais de um. |
| [06 Escolher condomínio](mobile/ORB-112-06-escolher-condominio.png) | Lista dos condomínios da pessoa (Aurora e Ipê). |
| [07 Responsáveis do Aurora](mobile/ORB-112-07-responsaveis-aurora.png) | Consulta da configuração atual. |
| [08 Responsáveis do Ipê](mobile/ORB-112-08-responsaveis-ipe.png) | Consulta da configuração atual. |

### ORB-113 · Foco no formulário com perguntas

| Tela | O que mostra |
| --- | --- |
| [01 Relato com perguntas](mobile/ORB-113-01-relato-com-perguntas.png) | Formulário preenchido, antes das perguntas. |
| [02 Foco nas perguntas](mobile/ORB-113-02-foco-nas-perguntas.png) | "Perguntas complementares" com foco no título, respostas opcionais, "Enviar ocorrência" e "Enviar como está". |
| [03 Foco na confirmação](mobile/ORB-113-03-foco-na-confirmacao.png) | Ocorrência registrada com o número (AC-0017). |
| [04 Relato completo, envio direto](mobile/ORB-113-04-relato-completo-envio-direto.png) | Relato que já basta: vai direto, sem perguntas. |
| [05 Falha com relato preservado](mobile/ORB-113-05-falha-com-relato-preservado.png) | Erro no envio, com o relato mantido e "Tentar novamente". |

Depois de "Tentar novamente", quando a API devolve o protocolo, o foco vai para a confirmação (tela 03). Os botões de envio seguem o [ORB-123](https://linear.app/hugo-moraes-neto/issue/ORB-123): um único "Enviar ocorrência".

## Consulta

Os cards mobile ORB-37 a ORB-44 foram cancelados no Linear. As telas servem de referência visual para o mesmo assunto, mas não são escopo de card.

| Assunto | Telas |
| --- | --- |
| Login (ORB-38) | [Login](mobile/ORB-38-login.png) |
| Registro do morador (ORB-39) | [Vazio](mobile/ORB-39-registrar-ocorrencia.png), [preenchido](mobile/ORB-39-registrar-ocorrencia-preenchida.png), [registrada](mobile/ORB-39-ocorrencia-registrada.png) |
| Fila do síndico (ORB-40) | [Fila](mobile/ORB-40-fila-do-sindico.png), [trocar condomínio](mobile/ORB-40-trocar-condominio.png), [fila vazia](mobile/ORB-40-fila-vazia-aurora.png), [fila após a resolução](mobile/ORB-40-fila-apos-resolucao.png) |
| Responsáveis (ORB-41 e ORB-58) | [Configurar](mobile/ORB-41-responsaveis-do-condominio.png), [salvo](mobile/ORB-41-responsavel-salvo.png), [perfil sem telefone](mobile/ORB-58-perfil-sem-telefone.png), [Marina salva](mobile/ORB-58-marina-salva.png), [seletor de responsáveis](mobile/ORB-58-seletor-de-responsaveis.png) |
| Encaminhar (ORB-42 e ORB-58). Versão anterior: vale o [ORB-20](https://linear.app/hugo-moraes-neto/issue/ORB-20) | [Delegar](mobile/ORB-42-delegar-ocorrencia.png), [agendar](mobile/ORB-42-agendar-ocorrencia.png), [assumir](mobile/ORB-42-assumir-ocorrencia.png), [encaminhamento salvo](mobile/ORB-42-encaminhamento-salvo.png), [agendado](mobile/ORB-42-atendimento-agendado.png), [você assumiu](mobile/ORB-42-voce-assumiu.png), [sugestão de Marina](mobile/ORB-58-sugestao-de-marina.png), [Marina encaminhada](mobile/ORB-58-marina-encaminhada.png) |
| Concluir (ORB-43) | [Concluir](mobile/ORB-43-concluir-ocorrencia.png), [preenchida](mobile/ORB-43-concluir-preenchida.png), [solução e histórico](mobile/ORB-43-solucao-e-historico.png), [pelo síndico](mobile/ORB-43-conclusao-pelo-sindico.png), [pelo síndico, preenchida](mobile/ORB-43-conclusao-pelo-sindico-preenchida.png), [histórico pelo síndico](mobile/ORB-43-historico-pelo-sindico.png) |
| Pendências e andamento (ORB-44) | [Pendências](mobile/ORB-44-pendencias-por-condominio.png), [nada pendente](mobile/ORB-44-nenhuma-pendencia-no-vista.png), [pendências após a resolução](mobile/ORB-44-pendencias-apos-resolucao.png), [morador: recém-registrada](mobile/ORB-44-relato-recem-registrado.png), [morador: resolvida](mobile/ORB-44-andamento-do-morador.png) |
| Roteiro do time (ORB-45) | [Roteiro da Órbita](mobile/ORB-45-roteiro-da-orbita.png). Guia de teste, não é tela do produto. |

# Desktop

Telas da primeira versão, anteriores ao mobile. Servem para ver o layout em tela larga: seletor de condomínio no cabeçalho, conteúdo em até duas colunas de cards e largura máxima de 1080 px. Quando o texto ou o status divergir do mobile, vale o mobile (ex.: a fila desktop ainda mostra "Em andamento").

| Assunto | Telas |
| --- | --- |
| Login (ORB-18) | [Login](desktop/ORB-18-login.png), [morador selecionado](desktop/ORB-18-login-morador-selecionado.png), [síndico selecionado](desktop/ORB-18-login-sindico-selecionado.png) |
| Registro do morador (ORB-11) | [Registrar](desktop/ORB-11-registrar-ocorrencia.png), [exemplo preenchido](desktop/ORB-11-exemplo-preenchido.png), [registro confirmado](desktop/ORB-11-registro-confirmado.png) |
| Fila do síndico (ORB-17) | [Fila do Vista](desktop/ORB-17-fila-do-vista.png), [fila do Aurora, vazia](desktop/ORB-17-fila-do-aurora.png), [seletor aberto no Vista](desktop/ORB-17-seletor-aberto-vista.png), [seletor aberto no Aurora](desktop/ORB-17-seletor-aberto-aurora.png), [detalhes de AC-0104](desktop/ORB-17-detalhes-ac-0104.png) |
| Responsáveis (ORB-19 e ORB-58) | [Responsáveis do Vista](desktop/ORB-19-responsaveis-do-vista.png), [configuração salva](desktop/ORB-19-configuracao-salva.png), [perfil sem telefone](desktop/ORB-58-perfil-sem-telefone.png), [Marina salva](desktop/ORB-58-marina-salva.png), [seletor de responsáveis](desktop/ORB-58-seletor-de-responsaveis.png) |
| Encaminhar (ORB-20 e ORB-58). Versão anterior: vale o [ORB-20](https://linear.app/hugo-moraes-neto/issue/ORB-20) | [Delegar](desktop/ORB-20-delegar-ocorrencia.png), [agendar](desktop/ORB-20-agendar-atendimento.png), [assumir](desktop/ORB-20-assumir-ocorrencia.png), [encaminhamento salvo](desktop/ORB-20-encaminhamento-salvo.png), [agendamento salvo](desktop/ORB-20-agendamento-salvo.png), [assumida pelo síndico](desktop/ORB-20-assumida-pelo-sindico.png), [sugestão de Marina](desktop/ORB-58-sugestao-de-marina.png), [Marina encaminhada](desktop/ORB-58-marina-encaminhada.png) |
| Concluir (ORB-21) | [Registrar a solução](desktop/ORB-21-registrar-a-solucao.png), [solução preenchida](desktop/ORB-21-solucao-preenchida.png), [resolvida e histórico](desktop/ORB-21-resolvida-e-historico.png) |
| Pendências e andamento (ORB-22) | [Pendências por condomínio](desktop/ORB-22-pendencias-por-condominio.png), [sem pendências no Vista](desktop/ORB-22-sem-pendencias-no-vista.png), [andamento para o morador](desktop/ORB-22-andamento-para-o-morador.png) |
| Roteiro do time (ORB-23) | [Roteiro de validação](desktop/ORB-23-roteiro-de-validacao.png). Guia de teste, não é tela do produto. |

