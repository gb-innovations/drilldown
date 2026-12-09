import { expect, test } from 'claude-code/testing'

import { agreementOf, isAgreementLine } from './agreement'

test('agreementOf διαβάζει ναι και όχι με λόγο', () => {
  expect(agreementOf('…\nΣΥΜΦΩΝΙΑ: ναι')).toEqual({ agrees: true })
  expect(agreementOf('…\nΣΥΜΦΩΝΙΑ: όχι — τα 7′ ήταν οι κάρτες')).toEqual({ agrees: false, reason: 'τα 7′ ήταν οι κάρτες' })
})

test('agreementOf ανέχεται τόνους, πεζά, έντονα, παύλες, κουκκίδα και κενή γραμμή στο τέλος', () => {
  expect(agreementOf('**ΣΥΜΦΩΝΙΑ: Όχι - δύο κομμάτια**\n\n')).toEqual({ agrees: false, reason: 'δύο κομμάτια' })
  expect(agreementOf('Συμφωνία: οχι')).toEqual({ agrees: false })
  expect(agreementOf('- ΣΥΜΦΩΝΙΑ: ΟΧΙ – λάθος')).toEqual({ agrees: false, reason: 'λάθος' })
  expect(agreementOf('ΣΥΜΦΩΝΙΑ:όχι')).toEqual({ agrees: false })
  expect(agreementOf('ΣΥΜΦΩΝΙΑ: ναι, εκτός από ένα')).toEqual({ agrees: true })
})

test('agreementOf χωρίς τη γραμμή, ή με τη γραμμή πολύ πριν το τέλος, δίνει null', () => {
  expect(agreementOf('Βρήκα: analyze.py')).toBeNull()
  expect(agreementOf('ΣΥΜΦΩΝΙΑ: όχι\nα\nβ\nγ')).toBeNull()
})

test('ο λόγος κόβεται στους 100 χαρακτήρες', () => {
  expect(agreementOf(`ΣΥΜΦΩΝΙΑ: όχι — ${'α'.repeat(150)}`)?.reason?.length).toBeLessThanOrEqual(100)
})

test('η γραμμή μεταφρασμένη από το AI: AGREEMENT: yes|no', () => {
  expect(agreementOf('x\nAGREEMENT: yes')).toEqual({ agrees: true })
  expect(agreementOf('x\n**Agreement: no — two parts**')).toEqual({ agrees: false, reason: 'two parts' })
  expect(isAgreementLine('Agreement: no')).toBe(true)
})

