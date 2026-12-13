// The panel's messages as items that open and close: which messages go together, the sections of a text, and the
// first sentence that shows when an item is closed.
import type { Turn } from '../types'
import { isAgreementLine } from './agreement'

/** One item of the panel: from message `first` to `last` (indexes in `turns`). */
export type Item = { first: number; last: number }

/** An explanation alone; a question together with its answer; a question that is waiting; an old search or check alone (also after a question). */
export const itemsOf = (turns: readonly Turn[]): Item[] => {
  const items: Item[] = []
  for (let i = 0; i < turns.length; i += 1) {
    if (turns[i]?.who === 'user' && turns[i + 1]?.who === 'ai' && turns[i + 1]?.kind === 'answer') {
      items.push({ first: i, last: i + 1 })
      i += 1
    } else {
      items.push({ first: i, last: i })
    }
  }

  return items
}

export type Sections = { intro: string; sections: { title: string; body: string }[]; agreement: string | null }

const FENCE = /^\s*```/
/** `## Title` or `### Title`: the title without the #. */
const MARKED = /^#{2,3}\s+(.+?)\s*$/

/** Section title: `## …`/`### …`, or a line all in capitals (at least 4 letters) that is not a table or a list. */
const titleOf = (line: string): string | null => {
  const marked = MARKED.exec(line)
  if (marked !== null) {
    return marked[1] ?? null
  }
  const text = line.trim()
  if (text === '' || /^[|\-*>]/.test(text) || isAgreementLine(text)) {
    return null
  }
  const letters = text.match(/\p{L}/gu) ?? []

  return letters.length >= 4 && !/\p{Ll}/u.test(text) ? text : null
}

const trimBlank = (lines: string[]): string => lines.join('\n').replace(/^\s*\n/, '').replace(/\n\s*$/, '').trim()

/** The text up to the first section, the sections, and the AGREEMENT line separately. Titles inside code do not count. */
export const sectionsOf = (text: string): Sections => {
  const lines = text.split('\n')
  // as in agreementOf: in one of the last 3 non-empty lines, also with bold or a bullet
  let agreement: string | null = null
  let seen = 0
  for (let i = lines.length - 1; i >= 0 && seen < 3; i -= 1) {
    const line = lines[i]?.trim() ?? ''
    if (line === '') {
      continue
    }
    seen += 1
    if (isAgreementLine(line)) {
      agreement = line
      lines.splice(i, 1)
      break
    }
  }
  const intro: string[] = []
  const sections: { title: string; lines: string[] }[] = []
  let inCode = false
  for (const line of lines) {
    if (FENCE.test(line)) {
      inCode = !inCode
    }
    const title = inCode || FENCE.test(line) ? null : titleOf(line)
    if (title !== null) {
      sections.push({ title, lines: [] })
    } else {
      ;(sections.at(-1)?.lines ?? intro).push(line)
    }
  }

  return { intro: trimBlank(intro), sections: sections.map(s => ({ title: s.title, body: trimBlank(s.lines) })), agreement }
}

/** The section with the sources ("Πηγές", "Sources"): there the agent writes the same findings again, so it does not count. */
export const isSourcesTitle = (title: string): boolean =>
  ['πηγες', 'sources'].includes(
    title
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .toLowerCase()
      .replace(/:\s*$/, '')
      .trim(),
  )

/** How many ✗ (wrong) and ○ (not found) a text has, outside code blocks. */
export const problemsOf = (text: string): { wrong: number; missing: number } => {
  let wrong = 0
  let missing = 0
  let inCode = false
  for (const line of text.split('\n')) {
    if (FENCE.test(line)) {
      inCode = !inCode
      continue
    }
    if (!inCode) {
      wrong += line.split('✗').length - 1
      missing += line.split('○').length - 1
    }
  }

  return { wrong, missing }
}

const plain = (line: string): string =>
  line
    .replace(/\*\*|`/g, '')
    .replace(/^\s*#+\s*/, '')
    .replace(/^(Σύνοψη|Summary):\s*/i, '')
    .trim()

/** Cuts with "…" at `max` characters, without breaking emoji. */
const cut = (text: string, max: number): string => {
  const chars = Array.from(text)

  return chars.length > max ? `${chars.slice(0, Math.max(0, max - 1)).join('')}…` : text
}

/** An abbreviation such as "π.χ.", "κ.λπ.", "e.g.": the sentence does not end there. */
const ABBREVIATION = /^(\p{L}{1,3}\.){2,}$/u

/** The first sentence of the text (not a title, if there is another line), without markdown and "Σύνοψη:", up to `max` characters. */
export const firstLine = (text: string, max: number): string => {
  const lines = text.split('\n').filter(l => plain(l) !== '')
  const line = lines.find(l => titleOf(l) === null && !FENCE.test(l)) ?? lines[0] ?? ''
  const clean = plain(line)
  let end = -1
  for (const m of clean.matchAll(/\. /g)) {
    const i = m.index ?? 0
    const word = clean.slice(clean.lastIndexOf(' ', i) + 1, i + 1)
    if (!ABBREVIATION.test(word)) {
      end = i
      break
    }
  }

  return cut(end === -1 ? clean : clean.slice(0, end + 1), max)
}

/** The whole first line of a question (not only the first sentence), without markdown, up to `max` characters. */
export const questionLine = (text: string, max: number): string =>
  cut(text.split('\n').map(l => l.replace(/\*\*|`/g, '').trim()).find(l => l !== '') ?? '', max)
