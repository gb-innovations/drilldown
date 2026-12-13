import { expect, test } from 'claude-code/testing'

import { FACTS, FACTS_EN } from './facts'

test('50 facts, all different, in the order of the list, each with a source at the end', () => {
  expect(FACTS.length).toBe(50)
  expect(new Set(FACTS).size).toBe(50)
  expect(FACTS[0]?.startsWith('Στις ρωμαϊκές πολυκατοικίες (insulae)')).toBe(true)
  expect(FACTS[49]?.startsWith('Οι «Βυζαντινοί» αποκαλούσαν')).toBe(true)
  for (const f of FACTS) {
    expect(f).toMatch(/^[^—\d][^—]* — \S[^—]*$/)
  }
})

/** The numbers of a fact in their order (without thousands dots and commas): the same in the translation. */
const numbers = (f: string): string[] => f.replace(/(\d)[.,](?=\d)/g, '$1').match(/\d+/g) ?? []

test('FACTS_EN: 50, in the order of the Greek ones, the same numbers, and a source after "— "', () => {
  expect(FACTS_EN.length).toBe(50)
  expect(new Set(FACTS_EN).size).toBe(50)
  expect(FACTS_EN[0]?.startsWith('In Roman apartment blocks (insulae)')).toBe(true)
  expect(FACTS_EN[49]?.startsWith('The “Byzantines” called themselves Romans')).toBe(true)
  FACTS_EN.forEach((f, i) => {
    expect(f).toMatch(/^[^—\d][^—]* — \S[^—]*$/)
    expect(numbers(f)).toEqual(numbers(FACTS[i] ?? ''))
  })
})

