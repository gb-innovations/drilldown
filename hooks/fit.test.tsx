import { expect, test } from 'claude-code/testing'

import { reflow, splitMarkdown, tableWidth } from './fit'

const TABLE = ['| Run | Συγγραφέας | Φάση |', '|---|---|---|', '| 985 | 37,9′ | 71,0′ |', '| 989 | **43,5′** | 79,2′ |'].join('\n')

test('splitMarkdown χωρίζει κείμενο, πίνακα και κώδικα', () => {
  const parts = splitMarkdown(`Πριν.\n\n${TABLE}\n\nΜετά.\n\`\`\`\n┌──┐\n└──┘\n\`\`\`\nΤέλος.`)

  expect(parts.map(p => p.kind)).toEqual(['md', 'table', 'md', 'code', 'md'])
  const table = parts[1]
  expect(table?.kind === 'table' ? [table.header, table.rows] : null).toEqual([
    ['Run', 'Συγγραφέας', 'Φάση'],
    [
      ['985', '37,9′', '71,0′'],
      ['989', '**43,5′**', '79,2′'],
    ],
  ])
  const code = parts[3]
  expect(code?.kind === 'code' ? code.lines : null).toEqual(['┌──┐', '└──┘'])
})

test('tableWidth μετρά το πλάτος όπως ζωγραφίζεται', () => {
  const table = splitMarkdown(TABLE)[0]

  // στήλες 3, 10, 5 χαρακτήρες· κάθε στήλη +3 (περιθώρια και |), +1 για το πρώτο |
  expect(table?.kind === 'table' ? tableWidth(table) : 0).toBe(1 + 6 + 13 + 8)
})

// μια γραμμή όσο μακριά όσο μια γραμμή που έσπασε το AI (≥40 χαρακτήρες)
const WRAPPED = 'Τα αρχεία επιβεβαιώνουν και τα δύο, και το κλικ ανοίγει'

test('reflow: οι γραμμές μιας παραγράφου ενώνονται με ένα κενό', () => {
  expect(reflow(`${WRAPPED}\nτο πάνελ. ✓`)).toBe(`${WRAPPED} το πάνελ. ✓`)
})

test('reflow: η συνέχεια ενός στοιχείου λίστας ενώνεται· τα στοιχεία και οι υπολίστες όχι', () => {
  expect(reflow(`- ${WRAPPED}\n  κάτι. ✓\n- Δεύτερο\n  - υπο\n* τρίτο\n1. ένα\n2) δύο`)).toBe(
    `- ${WRAPPED} κάτι. ✓\n- Δεύτερο\n  - υπο\n* τρίτο\n1. ένα\n2) δύο`,
  )
})

test('reflow: κενές γραμμές, τίτλοι, παραθέσεις, πίνακες και γραμμές με δύο κενά στο τέλος μένουν', () => {
  expect(reflow(`${WRAPPED}\nβ\n\n# Τ\nγ\n> π\n> ρ\nδ  \nε\n| x |`)).toBe(`${WRAPPED} β\n\n# Τ\nγ\n> π\n> ρ\nδ  \nε\n| x |`)
})

test('reflow: ο κώδικας μένει όπως είναι', () => {
  expect(reflow(`${WRAPPED}\n\`\`\`\nβ\nγ\n\`\`\`\nδ`)).toBe(`${WRAPPED}\n\`\`\`\nβ\nγ\n\`\`\`\nδ`)
})

test('reflow: κοντές γραμμές μένουν χωριστές· δεν μοιάζουν με γραμμή που έσπασε', () => {
  expect(reflow('Πριν: 60\nΜετά: 110')).toBe('Πριν: 60\nΜετά: 110')
})

test('reflow: διαχωριστικά και υπογραμμίσεις τίτλων δεν ενώνονται', () => {
  expect(reflow(`${WRAPPED}\n---\nβ`)).toBe(`${WRAPPED}\n---\nβ`)
  expect(reflow(`${WRAPPED}\n===`)).toBe(`${WRAPPED}\n===`)
  expect(reflow(`${WRAPPED}\n* * *`)).toBe(`${WRAPPED}\n* * *`)
})

test('reflow: μια ενωμένη γραμμή που τελειώνει σε δύο κενά κρατά την αλλαγή γραμμής', () => {
  expect(reflow(`${WRAPPED}\nσυνέχεια  \nεπόμενη`)).toBe(`${WRAPPED} συνέχεια  \nεπόμενη`)
})
