import { expect, test } from 'claude-code/testing'
import { withOwnRowHidden } from './panel'

// Η γραμμή του agent στη λίστα κάτω από το πεδίο μεγαλώνει τη λίστα και μικραίνει το chat (που «πηδά» πάνω-κάτω)·
// το πάνελ δείχνει ήδη την πρόοδο, οπότε η γραμμή του agent του drilldown κρύβεται. Μένει στο /tasks.
const row = (spawnedBy: string | undefined, type = 'general-purpose') => ({ id: 'a1', description: 'x', type, spawnedBy, isHidden: false })

test('η γραμμή του agent του drilldown κρύβεται από τη λίστα κάτω από το πεδίο', () => {
  expect(withOwnRowHidden(row('drilldown')).isHidden).toBe(true)
})

test('κρύβεται και πριν το Claude Code πει ποιο mod τον ξεκίνησε: τον αναγνωρίζει το είδος του, drilldown:verifier', () => {
  // σε πραγματικό τερματικό, τις πρώτες στιγμές το spawnedBy λείπει και η γραμμή φαινόταν
  expect(withOwnRowHidden(row(undefined, 'drilldown:verifier')).isHidden).toBe(true)
})

test('των άλλων agents η γραμμή μένει όπως είναι', () => {
  const other = row('another-plugin')
  const main = row(undefined)

  expect(withOwnRowHidden(other)).toBe(other)
  expect(withOwnRowHidden(main)).toBe(main)
})
