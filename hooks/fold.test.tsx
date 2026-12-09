import { expect, test } from 'claude-code/testing'

import type { Turn } from '../types'
import { firstLine, isSourcesTitle, itemsOf, problemsOf, questionLine, sectionsOf } from './fold'

const ai = (kind: Turn['kind'], text = 'x'): Turn => ({ who: 'ai', kind, text })
const me = (text = 'q'): Turn => ({ who: 'user', text })

test('itemsOf: εξήγηση μόνη· ερώτηση με την απάντησή της· ερώτηση που περιμένει· παλιό ψάξιμο μόνο', () => {
  expect(itemsOf([ai('explain'), me(), ai('answer'), ai('search'), me()])).toEqual([
    { first: 0, last: 0 },
    { first: 1, last: 2 },
    { first: 3, last: 3 },
    { first: 4, last: 4 },
  ])
})

test('sectionsOf: τίτλοι ## και κεφαλαία· ΣΥΜΦΩΝΙΑ χωριστά· όχι μέσα σε κώδικα ή πίνακα', () => {
  const text = [
    'Σύνοψη: δεν αλλάζει.',
    '',
    '## Ποια απόδειξη',
    'μια σελίδα',
    'ΤΙ ΣΗΜΑΙΝΕΙ',
    '| RUN | TOKENS |',
    '```sql',
    'SELECT NAME FROM T',
    '```',
    'ΣΥΜΦΩΝΙΑ: ναι',
  ].join('\n')

  expect(sectionsOf(text)).toEqual({
    intro: 'Σύνοψη: δεν αλλάζει.',
    sections: [
      { title: 'Ποια απόδειξη', body: 'μια σελίδα' },
      { title: 'ΤΙ ΣΗΜΑΙΝΕΙ', body: '| RUN | TOKENS |\n```sql\nSELECT NAME FROM T\n```' },
    ],
    agreement: 'ΣΥΜΦΩΝΙΑ: ναι',
  })
  expect(sectionsOf('Μόνο κείμενο.')).toEqual({ intro: 'Μόνο κείμενο.', sections: [], agreement: null })
})

test('firstLine: η πρώτη πρόταση χωρίς markdown και χωρίς «Σύνοψη:», κομμένη με «…»', () => {
  expect(firstLine('**Σύνοψη:** Στο `master` κανένας scheduler. Μετά άλλα.', 80)).toBe('Στο master κανένας scheduler.')
  expect(firstLine('### 1. Αρχεία\n\nanalyze.py', 80)).toBe('analyze.py')
  expect(firstLine('α'.repeat(30), 10)).toBe(`${'α'.repeat(9)}…`)
})

test('sectionsOf: ΣΥΜΦΩΝΙΑ με έντονα ή όχι τελευταία βγαίνει χωριστά, και δεν γίνεται τίτλος', () => {
  const bold = sectionsOf('Σύνοψη.\n## Α\nx\n**ΣΥΜΦΩΝΙΑ: όχι — δύο κομμάτια**')
  expect(bold.agreement).toBe('**ΣΥΜΦΩΝΙΑ: όχι — δύο κομμάτια**')
  expect(bold.sections).toEqual([{ title: 'Α', body: 'x' }])

  const notLast = sectionsOf('Σύνοψη.\n## Α\nx\nΣΥΜΦΩΝΙΑ: ΟΧΙ – ΛΑΘΟΣ\n(σημείωση)')
  expect(notLast.agreement).toBe('ΣΥΜΦΩΝΙΑ: ΟΧΙ – ΛΑΘΟΣ')
  expect(notLast.sections).toEqual([{ title: 'Α', body: 'x\n(σημείωση)' }])
})

test('firstLine: «Σύνοψη:» μόνο του δεν αφήνει κενή γραμμή· οι συντομογραφίες δεν κόβουν την πρόταση', () => {
  expect(firstLine('**Σύνοψη:**\nΣτο master κανένας scheduler. Μετά.', 80)).toBe('Στο master κανένας scheduler.')
  expect(firstLine('Το Watch μετρά π.χ. τα βήματα στο 4.1. Μετά άλλα.', 80)).toBe('Το Watch μετρά π.χ. τα βήματα στο 4.1.')
})

test('questionLine: ολόκληρη η πρώτη γραμμή της ερώτησης, κομμένη με «…»', () => {
  expect(questionLine('Είδα το 4.1. Γιατί αλλάζει;\nκαι άλλα', 80)).toBe('Είδα το 4.1. Γιατί αλλάζει;')
  expect(questionLine('α'.repeat(30), 10)).toBe(`${'α'.repeat(9)}…`)
})

test('itemsOf: ερώτηση μαζί μόνο με απάντηση· παλιό ψάξιμο μετά από ερώτηση μένει μόνο του', () => {
  expect(itemsOf([me(), ai('search'), ai('answer')])).toEqual([
    { first: 0, last: 0 },
    { first: 1, last: 1 },
    { first: 2, last: 2 },
  ])
})

test('firstLine: βγάζει και το «Summary:»', () => {
  expect(firstLine('Summary: It counts once. More.', 80)).toBe('It counts once.')
})


test('problemsOf: μετρά ✗ και ○, όχι ✓ και ↗, όχι μέσα σε κώδικα', () => {
  expect(problemsOf('α ✓\nβ ✗ λάθος: 3\nγ ○ δεν βρέθηκε\nδ ○ δεν βρέθηκε\nε ↗ από το διαδίκτυο\n```\n○ ✗\n```')).toEqual({ wrong: 1, missing: 2 })
})

test('problemsOf: οι παλιές λέξεις δεν μετράνε', () => {
  expect(problemsOf('Επιβεβαιώνεται: x. Το λάθος ήταν εδώ, δεν βρέθηκε.')).toEqual({ wrong: 0, missing: 0 })
})

test('isSourcesTitle: «Πηγές» και «Sources», με ή χωρίς τόνους και «:»· όχι άλλοι τίτλοι', () => {
  for (const title of ['Πηγές', 'ΠΗΓΕΣ', 'πηγές:', 'Sources', 'SOURCES']) {
    expect(isSourcesTitle(title)).toBe(true)
  }
  expect(isSourcesTitle('Πηγή του λάθους')).toBe(false)
  expect(isSourcesTitle('Αριθμοί')).toBe(false)
})
