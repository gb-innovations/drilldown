import { expect, test } from 'claude-code/testing'

import type { PointThread } from '../types'
import { hasFreshFindings, newTurns, hasNewSince, lastOutline, markNew, sentIds } from './history'
import { parseOutline } from './parse'
import { assistant, BARE, PROJECT, stored, user } from './testkit'

test('lastOutline παίρνει το τελευταίο outline του ιστορικού', () => {
  const messages = [user('α'), assistant(stored('f', 1)), user('β'), assistant(stored('f', 2)), assistant('απάντηση')]

  expect(lastOutline(messages)?.version).toBe(2)
})

test('lastOutline χωρίς outline δίνει null', () => {
  expect(lastOutline([user('α'), assistant('απάντηση')])).toBeNull()
})

test('μετά από rewind που σβήνει το v2, συνεχίζει από το v1', () => {
  expect(lastOutline([user('α'), assistant(stored('f', 1)), user('β')])?.version).toBe(1)
})

test('sentIds βρίσκει σημεία που η διαδρομή τους είναι σε μήνυμα χρήστη', () => {
  const thread = (id: string, file: string): PointThread => ({ id, path: '', label: '', crumb: '', file, turns: [], flag: 'ok' })
  const threads = { 'pou-vrisketai': thread('pou-vrisketai', '3.2-pou-vrisketai.md'), metra: thread('metra', '3-metra.md') }
  const messages = [
    assistant(stored('f', 1)),
    user(`[3.2 «πού βρίσκεται»] μία φορά ανά σκηνή\nΛεπτομέρειες: ${PROJECT}/f/3.2-pou-vrisketai.md`),
    assistant(`δες το ${PROJECT}/f/3-metra.md`),
  ]

  expect(sentIds(messages, threads)).toEqual(['pou-vrisketai'])
})

test('sentIds: όνομα αρχείου που είναι κατάληξη άλλου δεν παίρνει ✓', () => {
  const thread = (id: string, file: string): PointThread => ({ id, path: '', label: '', crumb: '', file, turns: [], flag: 'ok' })
  const threads = { ekdosi: thread('ekdosi', 'ekdosi.md'), 'nea-ekdosi': thread('nea-ekdosi', '2-nea-ekdosi.md') }

  expect(sentIds([user(`Λεπτομέρειες: ${PROJECT}/f/2-nea-ekdosi.md`)], threads)).toEqual(['nea-ekdosi'])
})

test('hasNewSince χωρίς outline δίνει true', () => {
  expect(hasNewSince([user('α'), assistant('απάντηση')])).toBe(true)
})

test('hasNewSince με μόνο γραμμές εντολών μετά το outline δίνει false', () => {
  const messages = [
    user('α'),
    assistant(stored('f', 1)),
    user('<command-name>/compact</command-name> <command-message>compact</command-message>'),
    user('<local-command-stdout>Compacted </local-command-stdout>'),
    user('<local-command-caveat>The command below was run directly in Claude Code</local-command-caveat>'),
    user('<command-name>/drill</command-name>'),
  ]

  expect(hasNewSince(messages)).toBe(false)
})

test('hasNewSince με ερώτηση μετά το outline δίνει true', () => {
  expect(hasNewSince([assistant(stored('f', 1)), user('Πόσο κρατούν οι κριτές;')])).toBe(true)
})

test('νέο όνομα χωρίς new σημειώνεται νέο', () => {
  const prev = parseOutline(stored('f', 1))
  const next = parseOutline(`${stored('f', 2)}\n   - μέτρηση θολώματος <!--dd:tholoma-->`)
  const marked = next === null ? null : markNew(next, prev)

  expect(marked?.points.map(p => [p.id, p.change ?? '-'])).toEqual([
    ['odigies', '-'],
    ['metra', '-'],
    ['pou-vrisketai', '-'],
    ['tholoma', 'new'],
  ])
  expect(parseOutline(BARE) === null ? null : markNew(parseOutline(BARE)!, null).points.every(p => p.change === undefined)).toBe(true)
})

test('newTurns και hasFreshFindings: νέα απάντηση ναι, μόνο εξήγηση όχι, ⚠ που δόθηκε ήδη όχι', () => {
  const explain = { who: 'ai' as const, kind: 'explain' as const, text: 'ε' }
  const asked = { who: 'user' as const, text: 'γιατί;' }
  const answer = { who: 'ai' as const, kind: 'answer' as const, text: 'γιατί' }
  const base: PointThread = { id: 'a', path: '1', label: 'α', crumb: '', file: '1-a.md', turns: [explain], flag: 'none' }

  expect(hasFreshFindings({ a: { ...base, seen: 1 } })).toBe(false)
  expect(newTurns({ ...base, seen: 1, turns: [explain, asked, answer] }).length).toBe(2)
  expect(hasFreshFindings({ a: { ...base, seen: 1, turns: [explain, asked, answer] } })).toBe(true)
  expect(hasFreshFindings({ a: base })).toBe(false)
  // ένα ⚠ που δόθηκε ήδη στο AI δεν ξαναγράφει outline σε κάθε /outline
  expect(hasFreshFindings({ a: { ...base, seen: 3, conflict: 'x', turns: [explain, asked, answer] } })).toBe(false)
})

test('newTurns: εξήγηση από τα δεδομένα μετρά ως νέα, η παλιά εξήγηση όχι', () => {
  const base: PointThread = { id: 'a', path: '1', label: 'α', crumb: '', file: '1-a.md', turns: [], flag: 'none' }

  expect(hasFreshFindings({ a: { ...base, turns: [{ who: 'ai', kind: 'explain', checked: true, text: 'ε' }] } })).toBe(true)
  expect(hasFreshFindings({ a: { ...base, turns: [{ who: 'ai', kind: 'explain', text: 'ε' }] } })).toBe(false)
})
