# ✓ Means "Closed": Also After "OK", Gone After a New Question — Design

Agreed in chat on 2026-12-13.

## Problem

Pressing "OK, no change needed" in the panel shows nothing. It writes `flag=ok` to the point's file and removes the
`⚑` and the `⚠` from the outline, but the panel itself does not change, and nothing on the outline says the point was
looked at and closed. The user read it as "the button does nothing".

A second, older flaw: after "Send to main chat" the `✓` stays even when the user asks a new question about the
point. The outline then shows `◆4  ⚑ «…» ✓`: open and closed at once.

## Decision

`✓` changes meaning from "sent" to **"closed: checked and ready"**. Both buttons close a point:

- "Send to main chat": ready, with a change for the main chat to make;
- "OK, no change needed": ready, with no change.

So `✓` shows when **the point was sent or marked OK, and no question was asked since**.

| Event | `✓` |
| --- | --- |
| "Send" and the message reaches the main chat (its file path is in a user message) | appears (as today) |
| "OK" | appears |
| A question the panel takes (it becomes a user turn, `⚑` appears) | goes away, for both kinds |
| "OK" pressed while an answer still runs, and that answer then disagrees (`⚠`) | the `✓` of "OK" goes away: the user closed the point before reading a disagreement |
| "OK" or "Send" again after that question | comes back |
| Reopening the point to read it, without a question | stays |
| A question the panel refuses (an answer still running, two checks running, point gone) | stays: nothing new was opened |
| Rewind that removes the sent message | goes away, unless the point is also marked OK |
| Restart, resume, `/compact`, a new outline version | stays (`flag=ok` and `sent=yes` are in the point's file) |

A `✓` from "Send" stays beside a `⚠`, as today: after "Send the fix" the outline shows `⚠ … ✓` until a new outline
marks the point fixed. That reads as "fix sent, outline not corrected yet". A `✓` from "OK" does not: "OK" clears the
`⚠`, so a `⚠` together with `flag=ok` can only come from an answer that arrived after "OK".

What is given up: the outline no longer tells "closed with a change" from "closed without one". The main chat still
shows which points were sent.

## How

Only the drawing of the marks changes; no new stored value.

- `hooks/marks.ts`, `marksFor(t, isSent)`: the mark is on when `t.flag !== 'draft'` and (`isSent` or (`t.flag === 'ok'`
  and no `t.conflict`)).
  The `Marks` field `isSent` is renamed `isDone`, since it no longer means "sent".
- The flag already moves the right way: a taken question sets `draft` (`ask`), "OK" sets `ok` (`markOk`), "Send" sets
  `none` (`sendToMain`). `panel.tsx` and `storage.ts` do not change; `register.tsx` only in one comment.
- `README.md`: `✓ (sent)` becomes `✓ (closed: sent to the main chat or marked OK; a new question removes it)`.
- `hooks/register.tsx`: the comment of `refreshSent` says it recomputes which points were sent (one source of `✓`).

## Part 2: "Send" closes the point when the message arrives

Added on 2026-12-13, after the unsent-question work was committed to `main`.

Today "Send" sets `flag=none` when it fills the input field, before the user presses Enter (`panel.tsx`,
`sendToMain`). So the `⚑` goes even if the user discards the text; for a point already sent once, its `✓` comes back
at that moment; and for a point marked "OK", "Send" followed by a discarded text leaves neither `⚑` nor `✓`.

Decision: "Send" only fills the field. A point with `⚑` (`flag=draft`) is closed (`flag=none`) when a message the
user sent, naming the point's file, reaches the main conversation: the same test `sentIds` uses for `✓` (`/<file>` in
the text). The message reaches it by one of two routes (`session.append`, main loop only):

- door `prompt`: a prompt typed while the main chat is idle; rows with `isMeta` (not typed by the person: task
  notifications, other sessions) are skipped;
- door `attachment` with `name: 'queued_command'`: a prompt typed while the main chat works, delivered into the running
  turn. Door `queue` is not used: a queued prompt can still be pulled back and discarded.

Only `draft` changes: a point marked "OK" keeps `flag=ok`, so its `✓` survives a rewind of the sent message. The
threads are matched in memory first; the transcript is read (for the folder) only when one matches.

| Event | Result |
| --- | --- |
| "Send", then Enter | `⚑` goes, `✓` appears (as today) |
| "Send", then the text is discarded | the point stays as it was: `⚑` stays, or the `✓` of "OK" stays |
| "Send" again on a point sent before and asked about since | `✓` only after Enter |
| The user edits the text and deletes the "Details: <path>" line before Enter | not closed, no `✓`: the chat cannot tell it is that point (as `sentIds` today) |
| A message typed while the main chat works, delivered into the running turn | closed, as with Enter on an idle chat |

Files: `hooks/panel.tsx` (`sendToMain` loses its flag write), `hooks/register.tsx` (the `door: 'prompt'` hook closes
the points the new message names, before `refreshSent`), `hooks/history.ts` (one shared test for "this text names
this point's file", used by `sentIds` and the new step).

## Part 3: `✓` in the panel, and marks for selections and old points

Added on 2026-12-13 at the user's request (the two limits Part 1 had left open).

1. **The panel's "OK" button says `✓ Closed` while the point is closed.** With the panel in full window the outline
   is hidden, so "OK" showed nothing until the panel was closed. The title is no place for it: "OK" scrolls the panel
   to its end, so the title is usually off screen, and in the panel `✓` already starts the "the data agree" line. The
   bottom row of buttons is always on screen, so the "OK" button's label becomes `✓ Κλειστό` (`✓ Closed`) when the
   point is closed by the outline's rule (`marksFor(t, isSent).isDone`): after "OK" and after a sent message; back to
   "OK, no change needed" after a taken question. Pressing it again is harmless (it marks the point OK).
2. **Selections and old points get the same marks as points.** They are listed with `◆N` only in two places: the
   outline's "Other conversations" row (selections, and old points when there is no summary line) and the panel's
   "Old points" list (opened from the summary line). Both now show `markText(marksFor(t, isSent))` in place of the
   bare `◆N`: `⚠`, `◆N` (still yellow), `⚑ «…»`, `✓`, as on a point's row.

   The "Other conversations" row wraps (`flexWrap="wrap"`): with marks its entries are longer and two of them would
   pass the width.

Files: `hooks/panel.tsx` ("OK" label; "Old points" list; reads the `sent` atom, already in the contract),
`hooks/i18n.ts` (`closed`: `✓ Κλειστό` / `✓ Closed`), `hooks/outline-view.tsx` ("Other conversations" row).

## Known limits (out of scope)

- Rewind of a sent message whose point had a question (`flag` was `draft`, now `none`): neither `⚑` nor `✓`, as today.

## Tests

- `hooks/marks.test.tsx`: `marksFor` for "OK" not sent → done; sent then a question → not done, `⚑` shown; "OK" then a
  question → not done; sent with flag `none` → done; "OK" with a `⚠` → not done; `markText` with `isDone`.
- `hooks/send-search.test.tsx` (through the outline and the panel):
  1. "OK" puts `✓` on the outline;
  2. reopening a point marked OK keeps `✓`; a question removes it and shows `⚑`; after the answer, "OK" brings it back;
  3. a question after a sent message removes `✓`;
  4. "OK" pressed while the answer runs, then the answer disagrees: `⚠` and no `✓`.
- Part 2, `hooks/send-search.test.tsx`: "Send" alone leaves `flag=draft` and the `⚑`; "Send" then the message
  arriving closes the point (`flag=none`, `✓`, no `⚑`); "OK" then "Send" discarded keeps the `✓`; a second "Send" shows
  `✓` only after the message arrives; a message typed while the chat works (door `attachment`, `queued_command`)
  closes it too; a message from a subagent, or an `isMeta` row, naming the file closes nothing; "OK" then "Send" then
  the message arriving keeps `flag=ok`.
- `hooks/history.test.tsx`: the shared file test keeps refusing a file name that is the ending of another.
- Part 3: the "OK" button reads `✓ Κλειστό` after "OK" in full window and after a sent message, and "OK, no change
  needed" again after a question; a
  selection marked OK shows `✓` in the "Other conversations" row, and one with a question shows `⚑ «…»` there; an old
  point marked OK shows `✓` in the panel's "Old points" list; `◆N` keeps its yellow in both lists.

## Other work in progress

Part 1 stays out of `panel.tsx`. Part 2 removes one statement from `sendToMain` in `panel.tsx`; the `wait-meter` work,
in its own worktree, may also change `panel.tsx`, so a merge conflict there, if any, is that one line.
