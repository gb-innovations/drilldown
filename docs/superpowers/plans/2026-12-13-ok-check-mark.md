# ✓ Means "Closed" — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The outline's `✓` shows for a point that was sent to the main chat or marked "OK", and goes away when a new question is asked about it; "Send" closes a point only when its message reaches the chat (Task 2).

**Architecture:** One rule in `marksFor` (`hooks/marks.ts`): done = flag is not `draft` and (sent or (flag `ok` and no `conflict`)). The flag already moves the right way (`ask` → `draft`, `markOk` → `ok`, `sendToMain` → `none`), so nothing stored changes.

**Tech Stack:** Claude Code mod (TypeScript/TSX hooks module), `claude-code/testing` kit.

**Spec:** `docs/superpowers/specs/2026-12-13-ok-check-mark-design.md`

## Global Constraints

- Every file in English (code comments, test names, plan). Greek UI texts and Greek test data stay.
- Task 1 does not touch `hooks/panel.tsx`; Task 2 removes one statement there and nothing else (the `wait-meter` work may change the same file).
- Checks before the commit: `claude plugin test .`, `claude plugin validate .`, `tsc -p <job tmp>/tc/tsconfig.json` (include: the engine's `claude-code.d.ts`, `hooks/`, `types/`).
- No version bump, no push.

## Review Focus

1. "OK" pressed while an answer runs, and the answer disagrees: `⚠`, no `✓`. → Task 1, integration test 4.
2. A point with `✓` from "Send" that then gets a question: `✓` must go, `⚑` must show. → Task 1, integration test 3.
3. "OK" pressed again after a question, once the answer agrees: `✓` must come back. → Task 1, integration test 2.
4. Reopening a closed point without a question: `✓` must stay. → Task 1, integration test 2 (first checks).
5. `⚠` and `✓` together after "Send the fix": both stay (existing `markText` test `'⚠  ◆2 ✓'`, and the unit case sent + conflict → done).

---

### Task 1: `✓` from "OK", removed by a question

**Files:**
- Modify: `hooks/marks.ts` (header comment line 1; `Marks` type line 4; `marksFor` lines 8-21; `markText` line 43)
- Modify: `README.md:22`
- Modify: `hooks/register.tsx:64` (comment of `refreshSent` only)
- Test: `hooks/marks.test.tsx`, `hooks/send-search.test.tsx` (new tests after `'the ✓ stays after /compact and resume, goes away only on rewind'`)

**Interfaces:**
- Produces: `export type Marks = { count: number; draft?: string; isDone: boolean; conflict?: true }` (field `isSent` renamed `isDone`).
- `marksFor(t: PointThread | undefined, isSent: boolean): Marks` — signature unchanged; `isDone = t.flag !== 'draft' && (isSent || (t.flag === 'ok' && t.conflict === undefined))`; with `t` undefined, `isDone = isSent`.
- `markText(m: Marks): string` — reads `m.isDone` where it read `m.isSent`; output unchanged.

- [x] **Step 1: Write the failing tests**

  `hooks/marks.test.tsx`: in the existing tests, rename `isSent` to `isDone` in every `markText` argument and `toEqual` value. Change `marksFor` test (`t` is the existing draft thread with turns explain / user `'μία φορά ανά σκηνή'` / answer):
  ```ts
  expect(marksFor(t, false)).toEqual({ count: 3, draft: 'μία φορά ανά σκηνή', isDone: false })
  expect(marksFor({ ...t, flag: 'ok' }, true)).toEqual({ count: 3, isDone: true })
  expect(marksFor(undefined, false)).toEqual({ count: 0, isDone: false })
  ```
  New test `'marksFor: ✓ when sent or OK, and no question since'`:
  ```ts
  expect(marksFor({ ...t, flag: 'ok' }, false).isDone).toBe(true)   // "OK", never sent
  expect(marksFor({ ...t, flag: 'none' }, true).isDone).toBe(true)   // sent
  expect(marksFor({ ...t, flag: 'none' }, false).isDone).toBe(false) // only read
  expect(marksFor(t, true)).toEqual({ count: 3, draft: 'μία φορά ανά σκηνή', isDone: false }) // sent, then a question
  expect(marksFor({ ...t, flag: 'ok', conflict: 'x' }, false).isDone).toBe(false) // a disagreeing answer after "OK"
  expect(marksFor({ ...t, flag: 'none', conflict: 'x' }, true).isDone).toBe(true) // "Send the fix"
  ```

  `hooks/send-search.test.tsx` (already there: `setup`, `THREAD` with flag `draft`, `agents`, `user`, `SHOWN`, `outline`, `pane`, `start`). New helper, typed like `textOf` in `work.test.tsx:607`:
  `const mark = async (ui: { find: (q: never) => Promise<{ text: string } | undefined> }) => (await ui.find({ type: 'Button', key: 'pou-vrisketai' } as never))?.text`
  1. `'"OK" puts ✓ on the outline'`: `setup(on)`; start; mount `outline`; press `pou-vrisketai`; `mark` not containing `'✓'`; mount `pane`, press `ok`; `mark` contains `'✓'` and not `'⚑'`.
  2. `'a closed point: reopening keeps the ✓, a question removes it, "OK" after the answer brings it back'`: `setup(on, [{ ...THREAD, flag: 'ok' }])`; `const { reportOf } = agents(on)`; start; mount `outline`; `mark` contains `'✓'`; press the point; `mark` still contains `'✓'`; mount `pane`; `panel.input({ key: 'q', text: 'και τώρα;' })`; `mark` does not contain `'✓'` and contains `'⚑ «και τώρα;»'`; `$.agent.report(reportOf(0, 'Ναι.\nΣΥΜΦΩΝΙΑ: ναι'))`; `panel.press({ key: 'ok' })`; `mark` contains `'✓'`.
  3. `'a question after a sent message removes the ✓'`: `setup(on, [{ ...THREAD, flag: 'none' }])`; `agents(on)`; `world.messages.push(user(\`[3.1 «πού βρίσκεται…»] μία φορά ανά σκηνή\nΛεπτομέρειες: ${SHOWN}\`))`; start; mount `outline`; `mark` contains `'✓'`; press the point; mount `pane`; input `'και τώρα;'`; `mark` does not contain `'✓'`, contains `'⚑'`.
  4. `'"OK" while the answer runs, then the answer disagrees: ⚠ and no ✓'`: `setup(on)`; `const { reportOf } = agents(on)`; start; mount `outline`; press the point; mount `pane`; input `'σωστό;'`; press `ok`; `mark` contains `'✓'`; `$.agent.report(reportOf(0, 'Όχι ακριβώς.\nΣΥΜΦΩΝΙΑ: όχι — δύο κομμάτια'))`; `mark` contains `'⚠'` and not `'✓'`.

- [x] **Step 2: Run the tests to see them fail**

  Run: `claude plugin test .`
  Expected: the `marks.test.tsx` tests fail on `isDone`; integration tests 1, 2 and 4 fail (no `✓` for flag `ok`); test 3 fails (`✓` stays after the question).

- [x] **Step 3: Implement**
  - `hooks/marks.ts`: rename the field; compute `isDone` as in Interfaces; header comment `✓ closed (sent or OK, no question since)`; the `marksFor` doc comment says when `✓` shows.
  - `README.md:22`: `✓ (sent)` → `✓ (closed: sent to the main chat or marked OK; a new question removes it)`.
  - `hooks/register.tsx:64`: `Recomputes the ✓.` → `Recomputes which points were sent (one of the two sources of the ✓).`

- [x] **Step 4: Run all checks**

  Run: `claude plugin test .` → Expected: 272 pass (267 + 1 unit + 4 integration), 0 fail.
  Run: `claude plugin validate .` → Expected: `✔ Validation passed`.
  Run: `tsc -p /Users/ias/.claude/jobs/5ac5fa69/tmp/tc/tsconfig.json` → Expected: no output, exit 0.

- [x] **Step 5: Commit** (only `hooks/marks.ts`, `hooks/marks.test.tsx`, `hooks/send-search.test.tsx`, `hooks/register.tsx`, `README.md`)

  The commit sits directly on `main` (931801d), so it holds only this task's diff.
  The spec and this plan go in a separate commit.

  ```bash
  git commit -m "✓ means closed: also after OK, gone after a new question"
  ```

---

### Task 2: "Send" closes the point when the message arrives

Spec section: "Part 2". Starts from the branch with Task 1 committed, on `main` 931801d. Test count before: 272.

**Files:**
- Modify: `hooks/history.ts` (`sentIds`, lines 27-34)
- Modify: `hooks/register.tsx` (new `closeSent` next to `refreshSent`; the `session.append` `{ door: 'prompt' }` hook)
- Modify: `hooks/panel.tsx` (`sendToMain`: delete the `changeThread(… flag: 'none' …)` statement after `$.prompt.fill`; nothing else)
- Test: `hooks/send-search.test.tsx`, `hooks/history.test.tsx`

**Interfaces:**
- Produces in `hooks/history.ts`: `export const namesFile = (text: string, t: PointThread): boolean` — `t.file !== ''` and `text` contains `/${t.file}`; `sentIds` uses it (same result as today).
- Produces in `hooks/register.tsx` (module-private): `async function closeSent($: EngineInterface, said: string): Promise<void>` — the threads in `threadsState` with `t.flag === 'draft'` and `namesFile(said, t)`; return at once when none; else `folder` from `lastOutline(await $.session.messages())` (nothing when null) and for each `changeThread($, folder, t.id, current => current && current.flag === 'draft' ? { ...current, flag: 'none' } : current)`.
- The `door: 'prompt'` hook: after `next(e)`, when `e.agentId === undefined` and `e.message.isMeta !== true`, `await closeSent($, <the text blocks of e.message.content joined by '\n'>)` (reuse the module's `textOf`), then `refreshSent($)` as today.
- New hook `on('session.append', { door: 'attachment' }, …)`: `const kept = await next(e)`; when `e.agentId === undefined` and `e.message.name === 'queued_command'`, `await closeSent($, <text blocks joined>)`; return `kept`; `.catch(($, e, next) => next(e))` like the other hooks.

- [x] **Step 1: Write the failing tests**

  `hooks/send-search.test.tsx`, new helper: `const arrived = (text: string) => ({ message: { type: 'user' as const, role: 'user' as const, content: [{ type: 'text' as const, text }] }, door: 'prompt' as const, origin: { kind: 'composer' as const }, uuid: 'row-u' })`. A message "arrives" by `world.messages.push(user(text))` then `await $.session.append(arrived(text))`.
  - Change the last line of `'"Send" fills the input field, does not send'` to `.flag).toBe('draft')`.
  A message typed while the chat works: `queued = (text: string) => ({ message: { type: 'attachment' as const, name: 'queued_command', content: [{ type: 'text' as const, text }] }, door: 'attachment' as const, origin: { kind: 'engine' as const }, uuid: 'row-q' })`.
  1. `'"Send", then the message arrives: ⚑ goes, ✓ appears'`: `setup(on)`; start; mount `outline`; press the point; mount `pane`, press `send`; `mark` contains `'⚑'`; the fill text arrives; flag on disk `'none'`; `mark` contains `'✓'`, not `'⚑'`.
  2. `'"OK", then "Send" with the text discarded: the ✓ stays'`: `setup(on, [{ ...THREAD, flag: 'ok' }])`; press the point; press `send`; flag `'ok'`; `mark` contains `'✓'`.
  3. `'a second "Send" of a sent point: ✓ only after the message arrives'`: `setup(on)` (THREAD is `draft`: a question after the first send); push `user(\`[3.1 «πού βρίσκεται…»] μία φορά ανά σκηνή\nΛεπτομέρειες: ${SHOWN}\`)` before start; mount; `mark` contains `'⚑'`, not `'✓'`; press the point; press `send`; `mark` not `'✓'`; the fill text arrives; `mark` contains `'✓'`, not `'⚑'`.
  4. `'a message naming the file closes nothing when a subagent or the engine sent it'`: `setup(on)`; press the point; press `send`; append `{ ...arrived(text), agentId: 'ag-1' }`; append `arrived(text)` with `message.isMeta: true`; flag `'draft'`.
  5. `'a message typed while the chat works closes the point too'`: `setup(on)`; press the point; press `send`; push `user(text)` and append `queued(text)`; flag `'none'`; `mark` contains `'✓'`.
  6. `'"OK", "Send", the message arrives: the flag stays ok'`: `setup(on, [{ ...THREAD, flag: 'ok' }])`; press the point; press `send`; the fill text arrives; flag `'ok'`; `mark` contains `'✓'`.

  `hooks/history.test.tsx`, a new test `'namesFile: the whole file name after a slash'` with its own small `PointThread` builder (`file` given): `namesFile('see /x/3.1-pou.md', …'3.1-pou.md')` true; `namesFile('see /x/13.1-pou.md', …'3.1-pou.md')` false; `file: ''` false.

- [x] **Step 2: Run the tests to see them fail**

  Run: `claude plugin test .` → Expected: the changed test and tests 1–6 fail (flag already `none` after "Send", or never closed by the attachment route); `history.test.tsx` fails as a file (`namesFile` missing). Others pass.

- [x] **Step 3: Implement** as in Interfaces. Comments in English: why the point closes on arrival (a discarded text must not close it), and why door `queue` is not used.

- [x] **Step 4: Run all checks**

  Run: `claude plugin test .` → Expected: 279 pass (272 + 6 + 1), 0 fail.
  Run: `claude plugin validate .` → `✔ Validation passed`.
  Run: `tsc -p /Users/ias/.claude/jobs/5ac5fa69/tmp/tc/tsconfig.json` → no output, exit 0.

- [x] **Step 5: Commit** `hooks/history.ts`, `hooks/history.test.tsx`, `hooks/register.tsx`, `hooks/panel.tsx`, `hooks/send-search.test.tsx`, and this plan and the spec, with the message `"Send" closes the point when the message arrives, not when the field fills`.

---

### Task 3: "OK" reads `✓ Κλειστό` while closed; marks for selections and old points

Spec section: "Part 3" (revised after review: the title is off screen after "OK", so the state goes on the always
visible "OK" button). Branch `ok-check-mark-2` from `main` 72499a9 (0.9.6). Test count before: 293.

**Files:**
- Modify: `hooks/i18n.ts` (`Texts.closed: string`; el `'✓ Κλειστό'`, en `'✓ Closed'`)
- Modify: `hooks/panel.tsx` (add `sentState` next to the other atoms; read it before the summary view's early return; "Old points" list; `labels[1]`)
- Modify: `hooks/outline-view.tsx` ("Other conversations" row: marks and `flexWrap="wrap"`)
- Test: `hooks/send-search.test.tsx`, `hooks/drill-summary.test.tsx`

**Interfaces:**
- Consumes: `marksFor`, `markText`, `markPieces`, `COUNT_COLOR` from `hooks/marks.ts`; `atom({ plugin: 'drilldown', key: 'sent' } as const, [] as string[])` (as in `register.tsx`).
- `labels[1] = marksFor(t, sent.includes(id)).isDone ? tx.closed : tx.ok` (the Button `ok` draws `labels[1]`, so `footerRows` measures it).
- Lists: label, two spaces, then `markPieces(markText(marksFor(x, sent.includes(x.id))))`, count pieces in `COUNT_COLOR`, the rest dim (as `marked`, `outline-view.tsx:54`). Outline row keeps `«label» ` before and `'  '` after.

- [x] **Step 1: Write the failing tests**

  `hooks/send-search.test.tsx` (`full = { ...pane, props: { ...pane.props, placement: 'full' as const } }`; `okText = async (p) => (await p.find({ type: 'Button', key: 'ok' } as never))?.text`, typed like `mark`):
  1. `'"OK" in full window: the button reads ✓ Κλειστό'`: `setup(on)`; press the point; mount `full`; `okText` is `'Εντάξει, δεν χρειάζεται αλλαγή'`; press `ok`; `okText` is `'✓ Κλειστό'`.
  2. `'a question reopens: the button reads OK again'`: `setup(on, [{ ...THREAD, flag: 'ok' }])`; `agents(on)`; press the point; mount `pane`; `okText` `'✓ Κλειστό'`; input `'και τώρα;'`; `okText` `'Εντάξει, δεν χρειάζεται αλλαγή'`.

  `hooks/drill-summary.test.tsx`:
  3. `'a selection with a question shows ⚑ in "Other conversations", ◆N stays yellow'`: `setup(on, [SELECTION])`; button `epilogi-7-12` text contains `'«7–12′» ◆2'` and `'⚑ «γιατί;»'`; the Text `/^◆2$/` has `color` `'warning'`.
  4. `'a selection marked OK shows ✓ in "Other conversations"'`: `setup(on, [{ ...SELECTION, flag: 'ok' }])`; text contains `'✓'`, not `'⚑'`.
  5. `'an old point marked OK shows ✓ in the panel\'s "Old points"'`: `setup(on, [{ ...OLD, flag: 'ok' }])`; press `summary`; button `palio-simeio` text contains `'✓'`; Text `/^◆1$/` `color` `'warning'`.

- [x] **Step 2: Run the tests to see them fail** — tests 1–5 fail. `claude plugin test .`

- [x] **Step 3: Implement** as in Interfaces.

- [x] **Step 4: Run all checks** — `claude plugin test .` → 298 pass (293 + 5), 0 fail; `claude plugin validate .` → `✔ Validation passed`; `tsc -p <job tmp>/tc/tsconfig.json` → exit 0.

- [x] **Step 5: Commit** code, tests, spec and plan on `ok-check-mark-2`: `"OK reads ✓ Closed while closed; selections and old points show their marks"`. No version bump.
