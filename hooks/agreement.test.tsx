import { expect, test } from 'claude-code/testing'

import { agreementOf, isAgreementLine } from './agreement'

test('agreementOf reads yes, and no with a reason', () => {
  expect(agreementOf('…\nAGREEMENT: yes')).toEqual({ agrees: true })
  expect(agreementOf('…\nAGREEMENT: no — τα 7′ ήταν οι κάρτες')).toEqual({ agrees: false, reason: 'τα 7′ ήταν οι κάρτες' })
  expect(agreementOf('…\nΣΥΜΦΩΝΙΑ: ναι')).toEqual({ agrees: true })
  expect(agreementOf('…\nΣΥΜΦΩΝΙΑ: όχι — τα 7′ ήταν οι κάρτες')).toEqual({ agrees: false, reason: 'τα 7′ ήταν οι κάρτες' })
})

test('agreementOf tolerates accents, lower case, bold, dashes, a bullet and a blank line at the end', () => {
  expect(agreementOf('**ΣΥΜΦΩΝΙΑ: Όχι - δύο κομμάτια**\n\n')).toEqual({ agrees: false, reason: 'δύο κομμάτια' })
  expect(agreementOf('Συμφωνία: οχι')).toEqual({ agrees: false })
  expect(agreementOf('- ΣΥΜΦΩΝΙΑ: ΟΧΙ – λάθος')).toEqual({ agrees: false, reason: 'λάθος' })
  expect(agreementOf('ΣΥΜΦΩΝΙΑ:όχι')).toEqual({ agrees: false })
  expect(agreementOf('ΣΥΜΦΩΝΙΑ: ναι, εκτός από ένα')).toEqual({ agrees: true })
})

test('agreementOf gives null without the line, or with the line far before the end', () => {
  expect(agreementOf('Βρήκα: analyze.py')).toBeNull()
  expect(agreementOf('ΣΥΜΦΩΝΙΑ: όχι\nα\nβ\nγ')).toBeNull()
})

test('the reason is cut at 100 characters', () => {
  expect(agreementOf(`ΣΥΜΦΩΝΙΑ: όχι — ${'α'.repeat(150)}`)?.reason?.length).toBeLessThanOrEqual(100)
})

test('the English line, in any letter case and in bold', () => {
  expect(agreementOf('x\nAGREEMENT: yes')).toEqual({ agrees: true })
  expect(agreementOf('x\n**Agreement: no — two parts**')).toEqual({ agrees: false, reason: 'two parts' })
  expect(isAgreementLine('Agreement: no')).toBe(true)
})

