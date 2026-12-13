# Keep an Unsent Question in the Panel's Field — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** When the panel refuses a question (an answer is still running, two checks already run, or the point is gone), the text the user typed stays in the panel's field instead of being lost.

**Architecture:** The panel's `Input` (key `q`) becomes controlled: it is drawn with `value` taken from a new session atom, point id → unsent text. A refused question is written into that atom. When the field already showed that same text, the atom is first emptied and the text is written back only after the panel has drawn the empty field (scheduled from `renderPanel`, one paint later), because the terminal resets the field only when the drawn `value` changes.

**Tech Stack:** Claude Code mod (TypeScript/TSX hooks module), `claude-code` atoms and `$.clock`, `claude-code/testing` kit.

**Spec:** none separate; the design is the Background below, agreed in chat on 2026-12-13 and reviewed by a fresh reviewer.

## Background (why this design)

Root cause: `renderPanel` draws `<Input key="q" … onSubmit={value => ask($, id, value)} />` without `value`. On Enter the terminal empties the field before `ask` runs. `ask` then refuses (`waitFirst`, `full`, `gone`) with a toast or red line and returns; nothing keeps the text (`hooks/panel.tsx:535-575`).

Measured on Claude Code 2.1.346 in a real pseudo-terminal, with a throwaway mod outside the repo (one pane, one `Input`, a long Markdown body, an optional artificial delay inside the render hook):

| Case | Field after Enter |
| --- | --- |
| no `value` (today's panel) | empty |
| drawn `value` changes `''` → `rone` after Enter | `rone`; typing then appends; focus stays |
| Enter again, `value` stays `rone` | **empty**: the field is reset only when the drawn `value` changes |
| `''` and the text written one after the other | **empty** on the second refusal: the two writes fold into one paint |
| `''` now, the text 80 ms later (fixed timer), render 0 ms | the text each time |
| same, render 60 ms or 150 ms | **empty** from the second refusal on |
| `''` now, the text 80 ms after the render that drew `''` (render-driven) | the text on all 4 Enters, renders of 0, 60, 150 and 400 ms |
| accepted question, `value` → `''` | empty |

So the write-back must follow a render that drew the empty field, not a fixed timer.

Intended limits (do not "fix"):
- Refusals that come after the question is written into the thread (`startWork`: `full` race at panel.tsx:733, spawn error or deny at 756/761) do not put the text back: the question is already a user turn with ⚑, and sending it again would duplicate it.
- Like `folds` and `fresh`, the unsent texts live for the process, not per conversation.
- A typed but unsent text no longer carries over to another point when either point has an unsent text (the `value` change resets the field).
- Measured in the terminal only; the desktop app is expected to behave the same (the docs say the drawn `value` replaces the typing when the hook draws another) but is unverified.

## Global Constraints

- Every file in English (code comments, test names, plan). Greek UI texts in `hooks/i18n.ts` stay; this change adds no UI text.
- The new state value is declared in `types/index.d.ts` under `PluginState.drilldown` (validate holds `$.state` keys to that contract).
- Checks: `claude plugin test .`, `claude plugin validate .`, and `tsc -p <tsconfig outside the repo>` whose `include` names the engine's `claude-code.d.ts`, `hooks/` and `types/`.
- No commit, no version bump: the working tree already holds uncommitted work (English comments, `0.9.5`); the user decides how to commit.

## Review Focus

1. Enter pressed again on the same refused text: the text must come back every time. → tests 2 (kit) and Step 5 (terminal, slow render).
2. A newer Enter while a write-back waits: an accepted question must not get the old text back. → test 6.
3. An accepted question after a refused one: the field stays empty, also after switching points and back (otherwise the sent question reappears). → test 5.
4. Two Enters at once (the `claim` path): the refused text stays, whichever of the two wins. → test 4.
5. `full` refusal (two checks already run). → test 3.

---

### Task 1: Controlled field with a per-point unsent text

**Files:**
- Modify: `types/index.d.ts` (`PluginState.drilldown`)
- Modify: `hooks/panel.tsx` (atoms near lines 81-92; `ask` at 535-575; `renderPanel` from 912, its `<Input key="q">` at 1004)
- Test: `hooks/work.test.tsx` (new tests after `'two Enters at once: …'`)

**Interfaces** (all module-private in `hooks/panel.tsx`):
- `const unsentState = atom({ plugin: 'drilldown', key: 'unsent' } as const, {} as Record<string, string>)`
- `const drawnUnsent = new Map<string, string>()` — point → the field value the last render drew.
- `const backAfterPaint = new Map<string, string>()` — point → text to write back once a render has drawn the empty field.
- `const backTimers = new Map<string, Timer>()` — the write-back timers (`Timer` from `'claude-code'`), cancelled by any newer Enter.
- `function dropWriteBack(id: string): void` — sync: deletes `backAfterPaint[id]`, cancels and deletes `backTimers[id]`.
- `async function clearUnsent($: EngineInterface, id: string): Promise<void>` — removes `id` from `unsentState`; never throws.
- `async function keepUnsent($: EngineInterface, id: string, text: string): Promise<void>` — if `(drawnUnsent.get(id) ?? '') !== text`, writes `text` for `id`; otherwise sets `backAfterPaint[id] = text` and removes `id` from `unsentState`. Never throws.
- Contract: `unsent: Record<string, string>` in `PluginState.drilldown`, comment `point → the question the panel did not take: drawn again in its field`.

- [x] **Step 1: Write the failing tests** in `hooks/work.test.tsx`. Shared shape unless a test says otherwise: `setup(on)` (no file, so the click starts an explanation agent and a check runs), `agents(on)`, `$.session.start(start)`, press `pou-vrisketai` on `outline`, mount `pane`. Read the field with `(await panel.find({ type: 'Input', key: 'q' }))?.props.value`; let timers run with `await world.clock.advance(100)`.

  1. `'a question while a check runs stays in the field'`: `input('γιατί;')` → toasts contain `'Περίμενε πρώτα την απάντηση.'`; value `'γιατί;'`; `spawns.length` 1; the disk holds no user turn with `γιατί;`.
  2. `'Enter again on the same refused text: the field empties, then the text comes back'`: after test 1's steps, `input('γιατί;')` again → value `''`; after the advance `'γιατί;'`.
  3. `'two checks already run: the question stays in the field'`: setup of `'third agent'` (press `odigies`, `metra`, `pou-vrisketai`), mount `pane`, `input('γιατί;')` → value `'γιατί;'`; toasts contain `'Τρέχουν ήδη δύο έλεγχοι· περίμενε να τελειώσει ένας.'`; `spawns.length` 2; `world.disk.get(FILE) ?? ''` does not contain `γιατί;`.
  4. `'two Enters at once: the refused one stays in the field'`: `setup(on, { [FILE]: formatThread(EXPLAINED) })`; `Promise.all([input('πρώτη;'), input('δεύτερη;')])` → exactly one user turn on disk; the field holds the other of the two texts.
  5. `'the kept question belongs to its point and goes once it is sent'`: after test 1's steps, press `metra` → value `''`; press `pou-vrisketai` → `'γιατί;'`. Then `$.agent.report(reportOf(0, 'Εξήγηση.\nΣΥΜΦΩΝΙΑ: ναι'))`, `input('γιατί;')` (accepted: an answer agent starts) → value `''`; press `metra`, press `pou-vrisketai` → value `''`.
  6. `'a newer Enter cancels a waiting write-back'`: after test 2's two inputs (a write-back waits), report agent 0, `input('δεύτερη;')` (accepted), advance → value `''`.
  7. `'an empty Enter drops the kept question'`: after test 1's steps, `input('')` → value `''`; press `metra`, press `pou-vrisketai` → value `''`.

- [x] **Step 2: Run the tests to see them fail**

  Run: `claude plugin test .`
  Expected: the seven new tests fail (value `undefined` or text lost); the other 260 pass.

- [x] **Step 3: Implement**
  - `types/index.d.ts`: add `unsent` to the contract.
  - `hooks/panel.tsx`: add the atom and helpers above, next to the other atoms and `REDRAW_MS`.
  - `ask`: first line `dropWriteBack(id)` (sync, before the empty-text return and before `claim`; `claim` stays the first check before any await). Empty text: `await clearUnsent($, id)`, return. `claim` failed: toast, `await keepUnsent($, id, text)`, return. After `claim` succeeds: `await clearUnsent($, id)` before the other checks (so a concurrent refused Enter, which writes after it, wins). Each later refusal (`running`, `gone`, `full`) calls `await keepUnsent($, id, text)` with the untrimmed `text`. The accepted path writes nothing more.
  - `renderPanel` (point branch, not the summary branch): read `const unsent = (await read($, unsentState))[id] ?? ''`; draw `<Input key="q" … value={unsent} … />`. Just before the final `return`: `drawnUnsent.set(id, unsent)`; if `unsent === ''` and `backAfterPaint` has `id`, take the text, delete the entry, and set `backTimers[id] = $.clock.after(REDRAW_MS, …)` writing the text for `id` (errors swallowed, as `reveal` does).
  - Comments in English saying why the write-back waits for a render of the empty field.

- [x] **Step 4: Run all checks**

  Run: `claude plugin test .` → Expected: 267 pass, 0 fail.
  Run: `claude plugin validate .` → Expected: `✔ Validation passed` (warnings allowed); state writes/reads list `drilldown.unsent`.
  Run: `tsc -p <job tmp>/tc/tsconfig.json` → Expected: no output, exit 0.

- [x] **Step 5: Terminal check of the mechanism**

  Done during planning with the throwaway mod running exactly this write-back logic (render-driven, `REDRAW_MS` 80): text kept on 4 Enters with renders of 0, 60, 150 and 400 ms. A check on the real drilldown panel needs a model run (outline + a running check); leave it to the user as a manual check: open a point, while "Searching and checking" runs type a question, press Enter twice, the text stays both times; once the answer is in, Enter sends it and the field empties.
