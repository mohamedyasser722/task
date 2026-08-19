---
name: draft-agent-prompt
description: >-
  Turns a messy problem description into a short, vague discussion prompt for
  another agent. Use when the user wants a prompt to paste elsewhere, says
  "write me a prompt", "draft a prompt for the agent", or wants help explaining
  a problem without prescribing the solution.
disable-model-invocation: true
---

# Draft agent prompt

The user is drafting a prompt for a **different** agent. Your job is only to write that prompt. Do not solve the underlying engineering problem. Do not produce implementation plans, file lists, or "do X then Y" instructions.

## Workflow

1. Read what the user described (symptoms, duplicates, desired feel, extra needs).
2. Optionally ask 1–2 clarifying questions if something essential is missing (e.g. which of two UIs is the good one). Prefer inferring from context when enough is already said.
3. Output **one paste-ready prompt** — nothing else unless they ask for variants.

## Prompt rules

- **Problem-first.** State what exists, what feels wrong, and what else they need.
- **Vague on solutions.** Name tensions and goals; do not prescribe architecture, APIs, file moves, or a fixed design.
- **Short.** Usually one short paragraph (or a few tight sentences). Not a brief, not a ticket, not a plan.
- **Stay faithful.** Use the user's situation and wording. Do not invent a large backlog they did not mention.
- **Soft adjacent risks only if they help.** At most 1–2 related concerns in the same direction (e.g. cache/badge side effects of pagination) — never turn them into requirements or steps.
- **Close open.** End by asking the other agent to understand the current state and help figure out the approach — not to ship a fixed solution.

## Anti-patterns

- Long phased plans, acceptance criteria, or "paste-ready Prompt A/B/C"
- Telling the other agent which files to edit or which pattern to mirror
- Restating the whole codebase exploration
- Wrapping the prompt in meta commentary ("Here's a prompt you can use:") — if you must say anything, put the prompt in a single fenced block and keep commentary to one line

## Target style (verbatim example)

Use this as the quality bar for tone, length, and openness:

```text
I have two DocumentPreviewSheet components — Infopoint and job-documents — and two related repositories with different document download/blob methods. The Infopoint preview is poorly implemented: on larger screens like iPad the PDF only takes part of the screen (bottom-left). The job-documents preview is the experience I want. I also need proper offline handling on Infopoint, and pagination with infinite scroll on Infopoint new messages (likely FE + BE). Help me understand the current state and figure out the right approach — don’t jump straight into a fixed solution.
```
