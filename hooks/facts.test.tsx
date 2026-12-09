import { expect, test } from 'claude-code/testing'

import { FACTS, FACTS_EN } from './facts'

test('50 facts, όλα διαφορετικά, με τη σειρά της λίστας, το καθένα με πηγή στο τέλος', () => {
  expect(FACTS.length).toBe(50)
  expect(new Set(FACTS).size).toBe(50)
  expect(FACTS[0]?.startsWith('Στις ρωμαϊκές πολυκατοικίες (insulae)')).toBe(true)
  expect(FACTS[49]?.startsWith('Οι «Βυζαντινοί» αποκαλούσαν')).toBe(true)
  for (const f of FACTS) {
    expect(f).toMatch(/^[^—\d][^—]* — \S[^—]*$/)
  }
})

/** Οι αριθμοί ενός fact με τη σειρά τους (χωρίς τελείες και κόμματα χιλιάδων): ίδιοι στη μετάφραση. */
const numbers = (f: string): string[] => f.replace(/(\d)[.,](?=\d)/g, '$1').match(/\d+/g) ?? []

test('FACTS_EN: 50, με τη σειρά των ελληνικών, ίδιοι αριθμοί και πηγή μετά το «— »', () => {
  expect(FACTS_EN.length).toBe(50)
  expect(new Set(FACTS_EN).size).toBe(50)
  expect(FACTS_EN[0]?.startsWith('In Roman apartment blocks (insulae)')).toBe(true)
  expect(FACTS_EN[49]?.startsWith('The “Byzantines” called themselves Romans')).toBe(true)
  FACTS_EN.forEach((f, i) => {
    expect(f).toMatch(/^[^—\d][^—]* — \S[^—]*$/)
    expect(numbers(f)).toEqual(numbers(FACTS[i] ?? ''))
  })
})

