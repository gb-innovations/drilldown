import { expect, test } from 'claude-code/testing'

import type { PointThread } from '../types'
import { hasFreshFindings, newTurns, hasNewSince, lastOutline, markNew, namesFile, sentIds } from './history'
import { parseOutline } from './parse'
import { assistant, BARE, PROJECT, stored, user } from './testkit'

test('lastOutline takes the last outline in the history', () => {
  const messages = [user('α'), assistant(stored('f', 1)), user('β'), assistant(stored('f', 2)), assistant('απάντηση')]

  expect(lastOutline(messages)?.version).toBe(2)
})

test('lastOutline with no outline gives null', () => {
  expect(lastOutline([user('α'), assistant('απάντηση')])).toBeNull()
})

test('after a rewind that erases v2, it continues from v1', () => {
  expect(lastOutline([user('α'), assistant(stored('f', 1)), user('β')])?.version).toBe(1)
})

test('sentIds finds points whose path is in a user message', () => {
  const thread = (id: string, file: string): PointThread => ({ id, path: '', label: '', crumb: '', file, turns: [], flag: 'ok' })
  const threads = { 'pou-vrisketai': thread('pou-vrisketai', '3.2-pou-vrisketai.md'), metra: thread('metra', '3-metra.md') }
  const messages = [
    assistant(stored('f', 1)),
    user(`[3.2 «πού βρίσκεται»] μία φορά ανά σκηνή\nΛεπτομέρειες: ${PROJECT}/f/3.2-pou-vrisketai.md`),
    assistant(`δες το ${PROJECT}/f/3-metra.md`),
  ]

  expect(sentIds(messages, threads)).toEqual(['pou-vrisketai'])
})

test('sentIds: a file name that is the ending of another does not get ✓', () => {
  const thread = (id: string, file: string): PointThread => ({ id, path: '', label: '', crumb: '', file, turns: [], flag: 'ok' })
  const threads = { ekdosi: thread('ekdosi', 'ekdosi.md'), 'nea-ekdosi': thread('nea-ekdosi', '2-nea-ekdosi.md') }

  expect(sentIds([user(`Λεπτομέρειες: ${PROJECT}/f/2-nea-ekdosi.md`)], threads)).toEqual(['nea-ekdosi'])
})

test('hasNewSince with no outline gives true', () => {
  expect(hasNewSince([user('α'), assistant('απάντηση')])).toBe(true)
})

test('hasNewSince with only command lines after the outline gives false', () => {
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

test('hasNewSince with a question after the outline gives true', () => {
  expect(hasNewSince([assistant(stored('f', 1)), user('Πόσο κρατούν οι κριτές;')])).toBe(true)
})

test('a new name without new is marked new', () => {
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

test('newTurns and hasFreshFindings: a new answer yes, only an explanation no, a ⚠ already given no', () => {
  const explain = { who: 'ai' as const, kind: 'explain' as const, text: 'ε' }
  const asked = { who: 'user' as const, text: 'γιατί;' }
  const answer = { who: 'ai' as const, kind: 'answer' as const, text: 'γιατί' }
  const base: PointThread = { id: 'a', path: '1', label: 'α', crumb: '', file: '1-a.md', turns: [explain], flag: 'none' }

  expect(hasFreshFindings({ a: { ...base, seen: 1 } })).toBe(false)
  expect(newTurns({ ...base, seen: 1, turns: [explain, asked, answer] }).length).toBe(2)
  expect(hasFreshFindings({ a: { ...base, seen: 1, turns: [explain, asked, answer] } })).toBe(true)
  expect(hasFreshFindings({ a: base })).toBe(false)
  // a ⚠ already given to the AI does not rewrite the outline on every /outline
  expect(hasFreshFindings({ a: { ...base, seen: 3, conflict: 'x', turns: [explain, asked, answer] } })).toBe(false)
})

test('newTurns: an explanation from the data counts as new, the old explanation does not', () => {
  const base: PointThread = { id: 'a', path: '1', label: 'α', crumb: '', file: '1-a.md', turns: [], flag: 'none' }

  expect(hasFreshFindings({ a: { ...base, turns: [{ who: 'ai', kind: 'explain', checked: true, text: 'ε' }] } })).toBe(true)
  expect(hasFreshFindings({ a: { ...base, turns: [{ who: 'ai', kind: 'explain', text: 'ε' }] } })).toBe(false)
})

test('namesFile: the whole file name after a slash', () => {
  const named = (file: string): PointThread => ({ id: 'a', path: '3.1', label: 'α', crumb: '', file, turns: [], flag: 'draft' })

  expect(namesFile('see /x/3.1-pou.md', named('3.1-pou.md'))).toBe(true)
  expect(namesFile('see /x/13.1-pou.md', named('3.1-pou.md'))).toBe(false)
  expect(namesFile('see /x/.md', named(''))).toBe(false)
})
