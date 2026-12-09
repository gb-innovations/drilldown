import { expect, test } from 'claude-code/testing'

import type { PointThread } from '../types'
import { COUNT_COLOR, markPieces, marksFor, markText } from './marks'

test('markText', () => {
  expect(markText({ count: 3, draft: 'θέλω να μετριέται μία φορά ανά σκηνή και όχι σε κάθε frame', isSent: false })).toBe(
    '◆3  ⚑ «θέλω να μετριέται μία φορά ανά σκηνή και…»',
  )
  expect(markText({ count: 1, isSent: true })).toBe('◆1 ✓')
  expect(markText({ count: 0, isSent: false })).toBe('')
})

test('marksFor: ⚑ μόνο όπου έγραψε ο χρήστης και δεν έκλεισε', () => {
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

  expect(marksFor(t, false)).toEqual({ count: 3, draft: 'μία φορά ανά σκηνή', isSent: false })
  expect(marksFor({ ...t, flag: 'ok' }, true)).toEqual({ count: 3, isSent: true })
  expect(marksFor(undefined, false)).toEqual({ count: 0, isSent: false })
})

test('markText με ⚠', () => {
  expect(markText({ count: 2, isSent: false, conflict: true })).toBe('⚠  ◆2')
  expect(markText({ count: 2, isSent: true, conflict: true })).toBe('⚠  ◆2 ✓')
})

test('markPieces: το ◆N χωριστά, για να πάρει το δικό του χρώμα (κίτρινο)', () => {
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
