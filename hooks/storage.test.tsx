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

test('formatThread/parseThread αντιστρέφονται', () => {
  expect(parseThread(formatThread(THREAD), THREAD.file)).toEqual(THREAD)
})

test('σημείο χωρίς αριθμό και χωρίς γονικό αντιστρέφεται', () => {
  const t: PointThread = { ...THREAD, path: '', crumb: '', file: 'xronos.md', id: 'xronos', turns: [THREAD.turns[0]!], flag: 'none' }

  expect(parseThread(formatThread(t), t.file)).toEqual(t)
})

test('seen και conflict αντιστρέφονται, και ο λόγος βγαίνει από την τελευταία αναφορά', () => {
  const t: PointThread = {
    ...THREAD,
    seen: 2,
    conflict: 'δύο κομμάτια',
    turns: [...THREAD.turns, { who: 'ai', kind: 'check', text: 'λάθος: «μία κίνηση»\nΣΥΜΦΩΝΙΑ: όχι — δύο κομμάτια' }],
  }

  expect(parseThread(formatThread(t), t.file)).toEqual(t)
  expect(formatThread(t).split('\n')[0]).toBe('<!--dd:point id=pou-vrisketai path=3.2 flag=draft seen=2 conflict=yes-->')
})

test('παλιά κεφαλή χωρίς seen και conflict διαβάζεται χωρίς αυτά', () => {
  const old = ['<!--dd:point id=pou-vrisketai path=3.2 flag=draft-->', ...formatThread(THREAD).split('\n').slice(1)].join('\n')
  const t = parseThread(old, THREAD.file)

  expect(t).toEqual(THREAD)
  expect('seen' in t || 'conflict' in t).toBe(false)
})

test('conflict χωρίς γραμμή ΣΥΜΦΩΝΙΑ παίρνει τον προεπιλεγμένο λόγο', () => {
  const head = formatThread(THREAD).replace('flag=draft', 'flag=draft conflict=yes')

  expect(parseThread(head, THREAD.file).conflict).toBe(DEFAULT_REASON)
})

test('mergeThreads: κρατά όποιο έχει περισσότερα μηνύματα· σε ισοπαλία τον δίσκο', () => {
  const longer: PointThread = { ...THREAD, turns: [...THREAD.turns, { who: 'user', text: 'νέο' }] }
  const disk = { a: { ...THREAD, id: 'a', flag: 'ok' as const }, b: { ...THREAD, id: 'b' } }
  const atom = { a: { ...THREAD, id: 'a', flag: 'none' as const }, b: { ...longer, id: 'b' }, c: { ...THREAD, id: 'c' } }

  const merged = mergeThreads(disk, atom)

  expect(merged.a?.flag).toBe('ok')
  expect(merged.b?.turns.length).toBe(longer.turns.length)
  expect(merged.c).toBeUndefined()
})

test('μηνύματα από τα δεδομένα αντιστρέφονται με τον τίτλο τους· οι παλιοί τίτλοι μένουν', () => {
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

test('ο λόγος του ⚠ βγαίνει και από εξήγηση ή απάντηση', () => {
  const t: PointThread = {
    ...THREAD,
    conflict: 'δύο κομμάτια',
    turns: [{ who: 'ai', kind: 'explain', checked: true, text: 'Εξήγηση.\nΣΥΜΦΩΝΙΑ: όχι — δύο κομμάτια' }],
  }

  expect(parseThread(formatThread(t), t.file).conflict).toBe('δύο κομμάτια')
})
