import { expect, test } from 'claude-code/testing'
import { withOwnRowHidden } from './panel'

// The agent's row in the list below the input field makes the list grow and the chat shrink (which "jumps" up and down);
// the panel already shows the progress, so the drilldown agent's row is hidden. It stays in /tasks.
const row = (spawnedBy: string | undefined, type = 'general-purpose') => ({ id: 'a1', description: 'x', type, spawnedBy, isHidden: false })

test("the drilldown agent's row is hidden from the list below the input field", () => {
  expect(withOwnRowHidden(row('drilldown')).isHidden).toBe(true)
})

test('it is hidden even before Claude Code says which mod started it: its type, drilldown:verifier, identifies it', () => {
  // in a real terminal, in the first moments spawnedBy is missing and the row was shown
  expect(withOwnRowHidden(row(undefined, 'drilldown:verifier')).isHidden).toBe(true)
})

test('the row of other agents stays as it is', () => {
  const other = row('another-plugin')
  const main = row(undefined)

  expect(withOwnRowHidden(other)).toBe(other)
  expect(withOwnRowHidden(main)).toBe(main)
})
