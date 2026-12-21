[← Aciona case study](README.md)

# How I defined a useful first response

**Hugo Moraes Neto · Product Manager**

My working hypothesis was that a building manager could decide what to do sooner if the report, clarifications and previous decisions stayed together. The resident needed a way to see what happened next without starting another conversation.

This brief reconstructs my product requirements in English. The linked records are the team’s original work in Portuguese. The pilot design below is a proposal.

## Where I drew the line for the MVP

| Product question | Decision and trade-off |
| --- | --- |
| Should we start with a messaging bot? | Start with a form, reference number and building queue. A form adds a step for residents used to chat, but lets us test whether managers receive enough context to act. |
| Should the resident answer every follow-up? | Make the questions optional. Accept some incomplete reports to avoid losing the report altogether. Keep the draft if submission fails. |
| Should a suggestion change the queue? | Use a valid suggestion until the manager decides. Show the reason so the manager can challenge it. If a missing fact could change urgency, flag the case for review. |
| How will residents know the work is done? | Keep the same reference number through assignment and resolution. Let the resident look up the outcome. This also gives us a way to check whether the handoff worked. |

[Single-submit design](../docs/design/mobile/ORB-123-perguntas-e-envio-unico.png) · [Resident status and resolution tests](../docs/evidencias/2026-12-10-orb-146-consulta-morador-local.txt)

## Two stories I wrote for the team

### A manager can correct a category (ORB-86)

*As a building manager, I want to see why a category was suggested so I can confirm it or choose a better one.*

- When a resident describes an overflowing garage drain and water running toward parked cars, suggest plumbing and explain the match.
- When a resident reports only a water stain on the ceiling, allow the report to remain unclassified. “Other” is a category. “Unclassified” means a decision is still pending.
- If the AI service is unavailable, issue the reference number and keep the report in the queue. A late suggestion must never overwrite a manual choice.

**What the team observed.** In the [classification walkthrough](../docs/ia/evidencias/2026-12-03-orb-89-tela.md), the shorter drain report sometimes stayed unclassified. The longer version received the expected suggestion. The team also recorded a successful submission with AI disabled.

**Measurement implication.** A manual classification can appear as a correction even when there was no suggestion. I would count an override only when the manager changed an actual suggestion. Otherwise the metric would penalize the model for leaving a decision open.

### A manager can change priority as facts emerge (ORB-15)

*As a building manager, I want to revise priority when new information arrives so the queue reflects what needs attention now.*

| Given | Expected behavior |
| --- | --- |
| The front desk reports that water is spreading | Let the manager change Medium to High with a reason. Show the current decision after refresh and retain the original suggestion. |
| The manager agrees with the suggested level | Record the confirmation as a human decision. Repeating the same save must leave a single decision in the history. |
| Another tab saved a newer priority first | Show the updated priority and preserve the unsaved explanation. Give the manager a chance to reconsider before saving. |
| A manager from another building tries to change the report | Reject the change. Access depends on the manager’s relationship to that building. |

[Team verification of priority review](../docs/evidencias/2026-12-11-orb-137-revisao-prioridade-local.txt)

## How I would evaluate the AI

The [third evaluation](../docs/ia/resultados/2026-12-07-prioridade-orb14-3.md) matched 15 of 15 expected urgent outcomes and 13 of 21 expected low-priority outcomes. These are repeated runs on a small [fictional test set](../docs/ia/casos-prioridade.json). The team revised the test set between rounds, so I would avoid treating the change in overall scores as a controlled improvement.

For the next evaluation, I would freeze the examples and expected outcomes, then test pairs that differ by one fact. For example, I would compare two elevator outages where the only difference is whether a second elevator serves the affected resident’s floor. I would review missed urgent cases separately from unnecessary escalations. Each failure calls for a different product decision.

## How I would decide whether to continue a pilot

Start with one consenting building and agree on the observation period, comparable issues and review criteria before collecting data. Match reports by category, urgency and staffing hours across the current process and Aciona. Track how many residents start a report and how many finish it. Keep the sample size and unresolved cases visible.

| Question | Measure | Decision it informs |
| --- | --- | --- |
| Can managers act sooner? | Median time from submission to the first human decision to take ownership or assign work. Report the share still waiting separately. | If the delay is after triage, investigate staffing and handoffs before adding more AI. |
| Do residents have to repeat themselves? | Share of submitted reports requiring extra contact for missing information before that decision. | If this stays high, review which details are missing and revise the optional questions. |
| Do residents get an answer? | Share of resolved reports with a solution visible to the reporting resident under the original reference number. | Fix gaps in the return path before expanding intake. |
| Would the building keep using it? | Compare the buyer’s willingness to pay with observed support, infrastructure and AI costs. | Revisit scope or pricing if the service cannot cover its operating costs. |

I would pause expansion if urgent reports were missed or one building could access another’s reports. Faster decisions would only justify expanding if residents could still submit issues easily and see the outcome.
