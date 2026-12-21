# Aciona | Who decides how urgent a repair is?

**Hugo Moraes Neto · Product Manager** | Team Órbita · Orion Bootcamp · Brazil

A resident reports water on a garage ramp. The AI suggests **Medium**. Then the front desk calls. Water is spreading into the hallway. How does the building manager move the report up the queue without losing the original assessment?

That question shaped the priority review flow I specified for Aciona, a product for reporting and managing maintenance issues in condominium buildings. My role was exclusively product management. I defined user stories, prioritization rules and acceptance criteria. Team Órbita built the software and ran the technical tests.

## From a suggestion to a decision

| 1 · Read the suggestion | 2 · Record the new fact |
| --- | --- |
| <img src="../docs/design/mobile/ORB-15-02-prioridade-no-detalhe.png" width="245" alt="The original report, follow-up answers and the AI's Medium suggestion for report AC-0017."> | <img src="../docs/design/mobile/ORB-15-03-revisar-prioridade.png" width="245" alt="The manager selects High and records that water is spreading into the hallway."> |

The manager selects **High** and explains why. The queue uses the new priority. The [decision history](../docs/design/mobile/ORB-15-04-historico-media-alta.png) keeps both assessments so the next person on duty can see what changed.

*Team design screens in Portuguese, using fictional data. The team also [tested the review flow locally](../docs/evidencias/2026-12-11-orb-137-revisao-prioridade-local.txt) with simulated suggestions.*

## What I prioritized

**Start with a traceable report.** We started with a location, a description and a queue for the right building. That gave us a complete handoff to test. A WhatsApp intake channel and a building rules chatbot could wait.

**Make follow-up questions optional.** A resident may know where water is pooling and have no idea where it comes from. I specified a single submit action that works with unanswered questions. If classification fails, the report stays available for manual review.

**Let the manager act on better information.** I defined when a suggestion could influence queue order, when to ask for human review and what should happen if a later AI result disagreed with a manager’s decision. The manager’s decision stands.

## Why I would keep human review

In the team’s [third priority evaluation](../docs/ia/resultados/2026-12-07-prioridade-orb14-3.md), the model matched the expected outcome on **77 of 87 runs** across 29 fictional scenarios, each repeated three times.

One pair of cases stood out. A report of a burned-out bulb should have been **Low**. A report that the hallway was left completely dark should have been **Medium**. The model returned **Medium** on all six runs. It missed the distinction between routine maintenance and loss of use.

**My next step would be a one-building pilot.** I would compare time to the first management decision and the need for clarification against the existing process. Field impact and willingness to pay remain open questions.

[Read my acceptance criteria and pilot plan](product-brief.md) · [Explore the team’s project](../README.md)
