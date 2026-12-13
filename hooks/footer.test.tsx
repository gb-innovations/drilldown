import { expect, test } from 'claude-code/testing'

import { buttonRows, footerRows, textRows } from './footer'

const L = ['Στείλε στο κύριο chat', 'Εντάξει, δεν χρειάζεται αλλαγή', 'Κλείσε']

test('buttonRows: "[ label ]" with 2 spaces between, a new line when it does not fit', () => {
  expect(buttonRows(L, 80)).toBe(1)
  expect(buttonRows(L, 60)).toBe(2)
  expect(buttonRows(L, 45)).toBe(3)
  expect(footerRows(L, 60)).toBe(4)
})

test('footerRows: divider, the field\'s lines and the lines of the buttons', () => {
  expect(footerRows(L, 60, 3)).toBe(6)
  expect(footerRows(L, 80, 3)).toBe(5)
})

test('buttonRows: a button wider than the panel gets its own line', () => {
  expect(buttonRows(['α'.repeat(50), 'β'], 30)).toBe(2)
})

test('textRows: words in lines of the width; a word longer than the line is cut', () => {
  expect(textRows('αβγ δε ζηθ', 6)).toBe(2)
  expect(textRows('α'.repeat(13), 5)).toBe(3)
  expect(textRows('', 10)).toBe(1)
})
