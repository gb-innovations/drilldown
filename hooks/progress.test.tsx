import { expect, test } from 'claude-code/testing'

import { TEXT } from './i18n'
import { clockText, compactNumber, countUse, forgetUses, progressLine, usesOf } from './progress'

test('time: m:ss, then h:mm:ss', () => {
  expect([0, 7, 102, 725, 3599, 3600, 3725].map(clockText)).toEqual(['0:00', '0:07', '1:42', '12:05', '59:59', '1:00:00', '1:02:05'])
  expect(clockText(-3)).toBe('0:00')
})

test('tokens at the unit edges', () => {
  expect([0, 850, 999, 1000, 12345, 12000, 999_949, 999_960, 1_234_567].map(n => compactNumber(n, '.'))).toEqual([
    '0',
    '850',
    '999',
    '1k',
    '12.3k',
    '12k',
    '999.9k',
    '1M',
    '1.2M',
  ])
  expect(compactNumber(12345, ',')).toBe('12,3k')
  expect([-5, Number.NaN].map(n => compactNumber(n, '.'))).toEqual(['0', '0'])
})

test('the line in Greek and in English, with one and many tool uses', () => {
  expect(progressLine(TEXT.el, { seconds: 102, tokens: 12345, uses: 7 })).toBe('Ψάχνω και ελέγχω · 1:42 · 12,3k tokens · 7 χρήσεις εργαλείων')
  expect(progressLine(TEXT.el, { seconds: 0, tokens: 0, uses: 1 })).toBe('Ψάχνω και ελέγχω · 0:00 · 0 tokens · 1 χρήση εργαλείου')
  expect(progressLine(TEXT.en, { seconds: 102, tokens: 12345, uses: 7 })).toBe('Searching and checking · 1:42 · 12.3k tokens · 7 tool uses')
  expect(progressLine(TEXT.en, { seconds: 0, tokens: 0, uses: 1 })).toBe('Searching and checking · 0:00 · 0 tokens · 1 tool use')
})

test('the tool-use count per agent', () => {
  countUse('a')
  countUse('a')
  countUse('b')
  expect([usesOf('a'), usesOf('b'), usesOf('c')]).toEqual([2, 1, 0])
  forgetUses('a')
  expect(usesOf('a')).toBe(0)
})

test('the tool-use count keeps at most 200 agents: the oldest goes first', () => {
  countUse('first')
  for (let i = 0; i < 200; i += 1) {
    countUse(`other-${i}`)
  }
  expect(usesOf('first')).toBe(0)
  expect(usesOf('other-199')).toBe(1)
})
