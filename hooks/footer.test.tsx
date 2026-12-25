import { expect, test } from 'claude-code/testing'

import { textRows } from './footer'

test('textRows: words in lines of the width; a word longer than the line is cut', () => {
  expect(textRows('αβγ δε ζηθ', 6)).toBe(2)
  expect(textRows('α'.repeat(13), 5)).toBe(3)
  expect(textRows('', 10)).toBe(1)
})
