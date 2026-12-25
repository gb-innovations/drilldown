import { expect, test } from 'claude-code/testing'

import type { PointThread } from '../types'
import { COUNT_COLOR, markPieces, marksFor, markText } from './marks'

test('markText', () => {
  expect(markText({ count: 3, draft: 'θέλω να μετριέται μία φορά ανά σκηνή και όχι σε κάθε frame', isDone: false })).toBe(
    '◆3  ⚑ «θέλω να μετριέται μία φορά ανά σκηνή και…»',
  )
  expect(markText({ count: 1, isDone: true })).toBe('◆1 ✓')
  expect(markText({ count: 0, isDone: false })).toBe('')
})

test('marksFor: ⚑ only where the user wrote and did not close', () => {
  const t: PointThread = {
    id: 'a',
    path: '1',
    label: 'α',
    crumb: '',
    file: '1-a.md',
    turns: [
      { who: 'ai', kind: 'explain', text: 'εξήγηση' },
      { who: 'user', text: 'μία φορά ανά σκηνή' },
      { who: 'ai', kind: 'answer', text: 'γίνεται' },
    ],
    flag: 'draft',
  }

  expect(marksFor(t, false)).toEqual({ count: 3, draft: 'μία φορά ανά σκηνή', isDone: false })
  expect(marksFor({ ...t, flag: 'ok' }, true)).toEqual({ count: 3, isDone: true })
  expect(marksFor(undefined, false)).toEqual({ count: 0, isDone: false })
})

test('marksFor: ✓ when sent or OK, and no question since', () => {
  const t: PointThread = {
    id: 'a',
    path: '1',
    label: 'α',
    crumb: '',
    file: '1-a.md',
    turns: [
      { who: 'ai', kind: 'explain', text: 'εξήγηση' },
      { who: 'user', text: 'μία φορά ανά σκηνή' },
      { who: 'ai', kind: 'answer', text: 'γίνεται' },
    ],
    flag: 'draft',
  }

  // "Close the point as is", never sent
  expect(marksFor({ ...t, flag: 'ok' }, false).isDone).toBe(true)
  // sent
  expect(marksFor({ ...t, flag: 'none' }, true).isDone).toBe(true)
  // only read
  expect(marksFor({ ...t, flag: 'none' }, false).isDone).toBe(false)
  // sent, then a question
  expect(marksFor(t, true)).toEqual({ count: 3, draft: 'μία φορά ανά σκηνή', isDone: false })
  // a disagreeing answer that arrived after "Close the point as is"
  expect(marksFor({ ...t, flag: 'ok', conflict: 'x' }, false).isDone).toBe(false)
  // "Send the fix": the ✓ of the sent message stays beside the ⚠
  expect(marksFor({ ...t, flag: 'none', conflict: 'x' }, true).isDone).toBe(true)
})

test('markText with ⚠', () => {
  expect(markText({ count: 2, isDone: false, conflict: true })).toBe('⚠  ◆2')
  expect(markText({ count: 2, isDone: true, conflict: true })).toBe('⚠  ◆2 ✓')
})

test('markPieces: the ◆N apart, so it gets its own color (yellow)', () => {
  expect(COUNT_COLOR).toBe('warning')
  expect(markPieces('⚠  ◆2 ✓')).toEqual([
    { text: '⚠  ', isCount: false },
    { text: '◆2', isCount: true },
    { text: ' ✓', isCount: false },
  ])
  expect(markPieces('«Χρώματα» ◆12')).toEqual([
    { text: '«Χρώματα» ', isCount: false },
    { text: '◆12', isCount: true },
  ])
  expect(markPieces('νέο')).toEqual([{ text: 'νέο', isCount: false }])
})
