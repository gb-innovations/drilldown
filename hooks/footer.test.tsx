import { expect, test } from 'claude-code/testing'

import { buttonRows, footerRows, textRows } from './footer'

const L = ['Στείλε στο κύριο chat', 'Εντάξει, δεν χρειάζεται αλλαγή', 'Κλείσε']

test('buttonRows: «[ ετικέτα ]» με 2 κενά ανάμεσα, νέα γραμμή όταν δεν χωρά', () => {
  expect(buttonRows(L, 80)).toBe(1)
  expect(buttonRows(L, 60)).toBe(2)
  expect(buttonRows(L, 45)).toBe(3)
  expect(footerRows(L, 60)).toBe(4)
})

test('buttonRows: κουμπί πιο φαρδύ από το πάνελ παίρνει δική του γραμμή', () => {
  expect(buttonRows(['α'.repeat(50), 'β'], 30)).toBe(2)
})

test('textRows: λέξεις σε γραμμές του πλάτους· λέξη πιο μακριά από τη γραμμή κόβεται', () => {
  expect(textRows('αβγ δε ζηθ', 6)).toBe(2)
  expect(textRows('α'.repeat(13), 5)).toBe(3)
  expect(textRows('', 10)).toBe(1)
})
