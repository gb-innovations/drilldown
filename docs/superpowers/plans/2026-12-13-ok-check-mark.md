# ✓ Means "Closed" — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The outline's `✓` shows for a point that was sent to the main chat or marked "OK", and goes away when a new question is asked about it.

**Architecture:** One rule in `marksFor` (`hooks/marks.ts`): done = flag is not `draft` and (sent or (flag `ok` and no `conflict`)). The flag already moves the right way (`ask` → `draft`, `markOk` → `ok`, `sendToMain` → `none`), so nothing stored changes.

**Tech Stack:** Claude Code mod (TypeScript/TSX hooks module), `claude-code/testing` kit.

**Spec:** `docs/superpowers/specs/2026-12-13-ok-check-mark-design.md`

## Global Constraints

- Every file in English (code comments, test names, plan). Greek UI texts and Greek test data stay.
- Do not touch `hooks/panel.tsx`, `hooks/work.test.tsx`, `types/index.d.ts`: the main checkout is changing them for another feature.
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
