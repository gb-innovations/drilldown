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

## Known limits (out of scope)

- "Send" sets `flag=none` when it fills the input field, before the user presses Enter (`panel.tsx`, `sendToMain`).
  So: for a point already sent once, its `✓` comes back at that moment, even if the user then discards the text; and
  for a point marked "OK" and never sent, "Send" removes the `✓`, which does not come back if the text is discarded.
  Fixing it means moving that flag change to the moment the message reaches the chat; it waits until the
  unsent-question work in `panel.tsx` is in.
- Selections (`epilogi-…`) and discussions whose point left the outline are drawn in the "Other conversations" row
  with `◆N` only, no marks; they get no `✓` from either button, as today.
- With the panel in full window the outline is hidden, so "OK" still shows nothing until the panel is closed. A sign
  inside the panel needs `panel.tsx`; follow-up.

## Tests

- `hooks/marks.test.tsx`: `marksFor` for "OK" not sent → done; sent then a question → not done, `⚑` shown; "OK" then a
  question → not done; sent with flag `none` → done; "OK" with a `⚠` → not done; `markText` with `isDone`.
- `hooks/send-search.test.tsx` (through the outline and the panel):
  1. "OK" puts `✓` on the outline;
  2. reopening a point marked OK keeps `✓`; a question removes it and shows `⚑`; after the answer, "OK" brings it back;
  3. a question after a sent message removes `✓`;
  4. "OK" pressed while the answer runs, then the answer disagrees: `⚠` and no `✓`.

## Files the work in progress does not touch

The main checkout is also being changed for "keep an unsent question in the panel's field" (`panel.tsx`,
`work.test.tsx`, `types/index.d.ts`). This change stays out of those files, so the two merge without conflict.
