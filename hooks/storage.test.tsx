import { expect, test } from 'claude-code/testing'

import type { PointThread } from '../types'
import { DEFAULT_REASON } from './agreement'
import { formatThread, mergeThreads, parseThread } from './storage'

const THREAD: PointThread = {
  id: 'pou-vrisketai',
  path: '3.2',
  label: 'πού βρίσκεται και πόσο μεγάλο είναι',
  crumb: 'Μετρά κάθε στοιχείο › πού βρίσκεται και πόσο μεγάλο είναι',
  file: '3.2-pou-vrisketai.md',
  turns: [
    { who: 'ai', kind: 'explain', text: 'Μετρά τη θέση σε κάθε frame.\n\nΑυτό κοστίζει ~6′.' },
    { who: 'user', text: 'θέλω να μετριέται μία φορά ανά σκηνή' },
    { who: 'ai', kind: 'answer', text: 'Γίνεται· κερδίζει ~4′.' },
  ],
  flag: 'draft',
}

test('formatThread/parseThread round-trip', () => {
  expect(parseThread(formatThread(THREAD), THREAD.file)).toEqual(THREAD)
})

test('a point with no number and no parent round-trips', () => {
  const t: PointThread = { ...THREAD, path: '', crumb: '', file: 'xronos.md', id: 'xronos', turns: [THREAD.turns[0]!], flag: 'none' }

  expect(parseThread(formatThread(t), t.file)).toEqual(t)
})

test('seen and conflict round-trip, and the reason comes from the last report', () => {
  const t: PointThread = {
    ...THREAD,
    seen: 2,
    conflict: 'δύο κομμάτια',
    turns: [...THREAD.turns, { who: 'ai', kind: 'check', text: 'λάθος: «μία κίνηση»\nΣΥΜΦΩΝΙΑ: όχι — δύο κομμάτια' }],
  }

  expect(parseThread(formatThread(t), t.file)).toEqual(t)
  expect(formatThread(t).split('\n')[0]).toBe('<!--dd:point id=pou-vrisketai path=3.2 flag=draft seen=2 conflict=yes-->')
})

test('an old header without seen and conflict is read without them', () => {
  const old = ['<!--dd:point id=pou-vrisketai path=3.2 flag=draft-->', ...formatThread(THREAD).split('\n').slice(1)].join('\n')
  const t = parseThread(old, THREAD.file)

  expect(t).toEqual(THREAD)
  expect('seen' in t || 'conflict' in t).toBe(false)
})

test('conflict without an AGREEMENT line gets the default reason', () => {
  const head = formatThread(THREAD).replace('flag=draft', 'flag=draft conflict=yes')

  expect(parseThread(head, THREAD.file).conflict).toBe(DEFAULT_REASON)
})

test('mergeThreads: keeps whichever has more messages; on a tie, the disk one', () => {
  const longer: PointThread = { ...THREAD, turns: [...THREAD.turns, { who: 'user', text: 'νέο' }] }
  const disk = { a: { ...THREAD, id: 'a', flag: 'ok' as const }, b: { ...THREAD, id: 'b' } }
  const atom = { a: { ...THREAD, id: 'a', flag: 'none' as const }, b: { ...longer, id: 'b' }, c: { ...THREAD, id: 'c' } }

  const merged = mergeThreads(disk, atom)

  expect(merged.a?.flag).toBe('ok')
  expect(merged.b?.turns.length).toBe(longer.turns.length)
  expect(merged.c).toBeUndefined()
})

test('messages from the data round-trip with their heading; the old headings stay', () => {
  const t: PointThread = {
    ...THREAD,
    turns: [
      { who: 'ai', kind: 'explain', text: 'παλιά εξήγηση' },
      { who: 'ai', kind: 'explain', text: 'νέα εξήγηση', checked: true },
      { who: 'user', text: 'γιατί;' },
      { who: 'ai', kind: 'answer', text: 'νέα απάντηση', checked: true },
      { who: 'ai', kind: 'answer', text: 'παλιά απάντηση' },
    ],
  }
  const text = formatThread(t)

  expect(parseThread(text, t.file)).toEqual(t)
  expect(text).toContain('### AI · εξήγηση από τα δεδομένα\nνέα εξήγηση')
  expect(text).toContain('### AI · απάντηση από τα δεδομένα\nνέα απάντηση')
  expect(text).toContain('### AI · εξήγηση\nπαλιά εξήγηση')
  expect(text).toContain('### AI\nπαλιά απάντηση')
})

test('the reason for the ⚠ also comes from an explanation or an answer', () => {
  const t: PointThread = {
    ...THREAD,
    conflict: 'δύο κομμάτια',
    turns: [{ who: 'ai', kind: 'explain', checked: true, text: 'Εξήγηση.\nΣΥΜΦΩΝΙΑ: όχι — δύο κομμάτια' }],
  }

  expect(parseThread(formatThread(t), t.file).conflict).toBe('δύο κομμάτια')
})

const EVERY_KIND: PointThread = {
  ...THREAD,
  turns: [
    { who: 'ai', kind: 'explain', text: 'a' },
    { who: 'ai', kind: 'explain', text: 'b', checked: true },
    { who: 'user', text: 'c' },
    { who: 'ai', kind: 'answer', text: 'd', checked: true },
    { who: 'ai', kind: 'answer', text: 'e' },
    { who: 'ai', kind: 'search', text: 'f' },
    { who: 'ai', kind: 'check', text: 'g' },
  ],
}
const headsOf = (text: string) => text.split('\n').filter(l => l.startsWith('### '))

test('the titles in the file are in the language of the interface, and a file in either language is read', () => {
  const greek = formatThread(EVERY_KIND, 'el')
  const english = formatThread(EVERY_KIND, 'en')

  expect(headsOf(greek)).toEqual([
    '### AI · εξήγηση',
    '### AI · εξήγηση από τα δεδομένα',
    '### Εσύ',
    '### AI · απάντηση από τα δεδομένα',
    '### AI',
    '### AI · ψάξιμο',
    '### AI · έλεγχος',
  ])
  expect(headsOf(english)).toEqual([
    '### AI · explanation',
    '### AI · explanation from the data',
    '### You',
    '### AI · answer from the data',
    '### AI',
    '### AI · search',
    '### AI · check',
  ])
  expect(parseThread(greek, THREAD.file)).toEqual(EVERY_KIND)
  expect(parseThread(english, THREAD.file)).toEqual(EVERY_KIND)
})

test('a line of a message that is the same as a title does not cut the message in two', () => {
  for (const ui of ['el', 'en'] as const) {
    const t: PointThread = { ...THREAD, turns: [{ who: 'ai', kind: 'answer', text: 'The file has:\n### You\nand then\n### Εσύ\nand\n### AI' }] }
    const back = parseThread(formatThread(t, ui), t.file)

    expect(back.turns.length).toBe(1)
    expect(back.turns[0]?.text.replace(/ +$/gm, '')).toBe(t.turns[0]!.text)
    // written again, it stays the same
    expect(formatThread(back, ui)).toBe(formatThread(t, ui))
  }
})
