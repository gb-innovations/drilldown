// The AI's text in the panel, split so that tables and diagrams are drawn without breaking.

export type Part =
  | { kind: 'md'; text: string }
  | { kind: 'table'; text: string; header: string[]; rows: string[][] }
  | { kind: 'code'; text: string; lines: string[] }

const FENCE = /^\s*```/
const ROW = /^\s*\|/
const SEPARATOR = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/

const cells = (line: string): string[] =>
  line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map(c => c.trim())

/** Start of a block that is not joined to the previous line: list item, quote, heading, table. */
const BLOCK = /^\s*(?:[-*+>#|]|\d+[.)](?:\s|$))/
/** Separator (`---`, `***`, `___`) or heading underline (`===`): it is joined to nothing. */
const RULE = /^\s*([-*_=])(?:\s*\1){2,}\s*$/
/** A line that takes no continuation: heading, quote, table, or one that ends in two spaces or `\`. */
const HOLD = /^\s*[#>|]|( {2}|\\)$/
/**
 * A line the AI broke takes almost all the width it was given (60 or more). Shorter lines, such as
 * "Before: 60" and "After: 110", were written separate on purpose.
 */
const WRAPPED = 40

/**
 * Joins the lines of a paragraph (and the continuation of a list item) that the AI broke on its own, so that the
 * text fills the width of the panel. Blank lines, lists, headings, quotes, tables and code stay as they are.
 */
export const reflow = (md: string): string => {
  const out: string[] = []
  let inCode = false
  let joinable = false
  for (const line of md.split('\n')) {
    if (FENCE.test(line) || inCode) {
      inCode = FENCE.test(line) ? !inCode : inCode
      out.push(line)
      joinable = false
      continue
    }
    if (joinable && line.trim() !== '' && !BLOCK.test(line) && !RULE.test(line)) {
      out[out.length - 1] = `${(out[out.length - 1] ?? '').trimEnd()} ${line.trimStart()}`
    } else {
      out.push(line)
    }
    const last = out[out.length - 1] ?? ''
    joinable = !HOLD.test(last) && !RULE.test(last) && Array.from(last.trim()).length >= WRAPPED
  }

  return out.join('\n')
}

/** Splits markdown into plain text, tables and code blocks (diagrams). */
export const splitMarkdown = (md: string): Part[] => {
  const lines = md.split('\n')
  const out: Part[] = []
  let text: string[] = []
  const flush = (): void => {
    if (text.some(l => l.trim() !== '')) {
      out.push({ kind: 'md', text: text.join('\n') })
    }
    text = []
  }
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? ''
    if (FENCE.test(line)) {
      const body: string[] = []
      let end = i + 1
      while (end < lines.length && !FENCE.test(lines[end] ?? '')) {
        body.push(lines[end] ?? '')
        end++
      }
      flush()
      out.push({ kind: 'code', text: lines.slice(i, end + 1).join('\n'), lines: body })
      i = end
    } else if (ROW.test(line) && SEPARATOR.test(lines[i + 1] ?? '')) {
      const rows: string[][] = []
      let end = i + 2
      while (end < lines.length && ROW.test(lines[end] ?? '')) {
        rows.push(cells(lines[end] ?? ''))
        end++
      }
      flush()
      out.push({ kind: 'table', text: lines.slice(i, end).join('\n'), header: cells(line), rows })
      i = end - 1
    } else {
      text.push(line)
    }
  }
  flush()

  return out
}

/** Without the markdown symbols (bold, code): what is shown. */
export const plainCell = (cell: string): string => cell.replace(/\*\*|`/g, '')

/** The width of a table as drawn: each column + 3 (padding and |), + 1. */
export const tableWidth = (t: { header: string[]; rows: string[][] }): number => {
  const all = [t.header, ...t.rows]
  const columns = Math.max(...all.map(r => r.length))
  let width = 1
  for (let c = 0; c < columns; c++) {
    width += Math.max(...all.map(r => plainCell(r[c] ?? '').length)) + 3
  }

  return width
}
