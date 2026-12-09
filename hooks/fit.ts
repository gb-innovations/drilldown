// Το κείμενο του AI στο πάνελ, χωρισμένο ώστε πίνακες και διαγράμματα να ζωγραφίζονται χωρίς να σπάνε.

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

/** Αρχή μπλοκ που δεν ενώνεται με την προηγούμενη γραμμή: στοιχείο λίστας, παράθεση, τίτλος, πίνακας. */
const BLOCK = /^\s*(?:[-*+>#|]|\d+[.)](?:\s|$))/
/** Διαχωριστικό (`---`, `***`, `___`) ή υπογράμμιση τίτλου (`===`): δεν ενώνεται με τίποτα. */
const RULE = /^\s*([-*_=])(?:\s*\1){2,}\s*$/
/** Γραμμή που δεν δέχεται συνέχεια: τίτλος, παράθεση, πίνακας, ή που τελειώνει σε δύο κενά ή `\`. */
const HOLD = /^\s*[#>|]|( {2}|\\)$/
/**
 * Μια γραμμή που έσπασε το AI πιάνει σχεδόν όλο το πλάτος που του δόθηκε (60 ή παραπάνω). Πιο κοντές γραμμές, όπως
 * «Πριν: 60» και «Μετά: 110», γράφτηκαν χωριστές επίτηδες.
 */
const WRAPPED = 40

/**
 * Ενώνει τις γραμμές μιας παραγράφου (και τη συνέχεια ενός στοιχείου λίστας) που το AI έσπασε μόνο του, ώστε το
 * κείμενο να γεμίζει το πλάτος του πάνελ. Κενές γραμμές, λίστες, τίτλοι, παραθέσεις, πίνακες και κώδικας μένουν.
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

/** Χωρίζει markdown σε απλό κείμενο, πίνακες και μπλοκ κώδικα (διαγράμματα). */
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

/** Χωρίς τα σύμβολα του markdown (έντονα, κώδικας): ό,τι φαίνεται. */
export const plainCell = (cell: string): string => cell.replace(/\*\*|`/g, '')

/** Το πλάτος ενός πίνακα όπως ζωγραφίζεται: κάθε στήλη + 3 (περιθώρια και |), + 1. */
export const tableWidth = (t: { header: string[]; rows: string[][] }): number => {
  const all = [t.header, ...t.rows]
  const columns = Math.max(...all.map(r => r.length))
  let width = 1
  for (let c = 0; c < columns; c++) {
    width += Math.max(...all.map(r => plainCell(r[c] ?? '').length)) + 3
  }

  return width
}
