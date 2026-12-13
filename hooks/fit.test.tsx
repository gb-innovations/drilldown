import { expect, test } from 'claude-code/testing'

import { reflow, splitMarkdown, tableWidth } from './fit'

const TABLE = ['| Run | Συγγραφέας | Φάση |', '|---|---|---|', '| 985 | 37,9′ | 71,0′ |', '| 989 | **43,5′** | 79,2′ |'].join('\n')

test('splitMarkdown splits text, table and code', () => {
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

test('tableWidth measures the width as drawn', () => {
  const table = splitMarkdown(TABLE)[0]

  // columns of 3, 10, 5 characters; each column +3 (padding and |), +1 for the first |
  expect(table?.kind === 'table' ? tableWidth(table) : 0).toBe(1 + 6 + 13 + 8)
})

// a line as long as a line the AI broke (≥40 characters)
const WRAPPED = 'Τα αρχεία επιβεβαιώνουν και τα δύο, και το κλικ ανοίγει'

test('reflow: the lines of a paragraph are joined with one space', () => {
  expect(reflow(`${WRAPPED}\nτο πάνελ. ✓`)).toBe(`${WRAPPED} το πάνελ. ✓`)
})

test('reflow: the continuation of a list item is joined; the items and sublists are not', () => {
  expect(reflow(`- ${WRAPPED}\n  κάτι. ✓\n- Δεύτερο\n  - υπο\n* τρίτο\n1. ένα\n2) δύο`)).toBe(
    `- ${WRAPPED} κάτι. ✓\n- Δεύτερο\n  - υπο\n* τρίτο\n1. ένα\n2) δύο`,
  )
})

test('reflow: blank lines, headings, quotes, tables and lines with two spaces at the end stay', () => {
  expect(reflow(`${WRAPPED}\nβ\n\n# Τ\nγ\n> π\n> ρ\nδ  \nε\n| x |`)).toBe(`${WRAPPED} β\n\n# Τ\nγ\n> π\n> ρ\nδ  \nε\n| x |`)
})

test('reflow: code stays as it is', () => {
  expect(reflow(`${WRAPPED}\n\`\`\`\nβ\nγ\n\`\`\`\nδ`)).toBe(`${WRAPPED}\n\`\`\`\nβ\nγ\n\`\`\`\nδ`)
})

test('reflow: short lines stay separate; they do not look like a broken line', () => {
  expect(reflow('Πριν: 60\nΜετά: 110')).toBe('Πριν: 60\nΜετά: 110')
})

test('reflow: separators and heading underlines are not joined', () => {
  expect(reflow(`${WRAPPED}\n---\nβ`)).toBe(`${WRAPPED}\n---\nβ`)
  expect(reflow(`${WRAPPED}\n===`)).toBe(`${WRAPPED}\n===`)
  expect(reflow(`${WRAPPED}\n* * *`)).toBe(`${WRAPPED}\n* * *`)
})

test('reflow: a joined line that ends in two spaces keeps the line break', () => {
  expect(reflow(`${WRAPPED}\nσυνέχεια  \nεπόμενη`)).toBe(`${WRAPPED} συνέχεια  \nεπόμενη`)
})
