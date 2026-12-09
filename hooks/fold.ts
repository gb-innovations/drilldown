// Τα μηνύματα του πάνελ σε στοιχεία που ανοιγοκλείνουν: ποια μηνύματα πάνε μαζί, οι ενότητες ενός κειμένου, και η
// πρώτη πρόταση που φαίνεται όταν ένα στοιχείο είναι κλειστό.
import type { Turn } from '../types'
import { isAgreementLine } from './agreement'

/** Ένα στοιχείο του πάνελ: από το μήνυμα `first` ως το `last` (αριθμοί στο `turns`). */
export type Item = { first: number; last: number }

/** Μια εξήγηση μόνη· μια ερώτηση μαζί με την απάντησή της· μια ερώτηση που περιμένει· παλιό ψάξιμο ή έλεγχος μόνο (και μετά από ερώτηση). */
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
/** `## Τίτλος` ή `### Τίτλος`: ο τίτλος χωρίς τα #. */
const MARKED = /^#{2,3}\s+(.+?)\s*$/

/** Τίτλος ενότητας: `## …`/`### …`, ή γραμμή όλη με κεφαλαία (τουλάχιστον 4 γράμματα), που δεν είναι πίνακας ή λίστα. */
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

/** Το κείμενο ως την πρώτη ενότητα, οι ενότητες, και η γραμμή ΣΥΜΦΩΝΙΑ χωριστά. Τίτλοι μέσα σε κώδικα δεν μετράνε. */
export const sectionsOf = (text: string): Sections => {
  const lines = text.split('\n')
  // όπως το agreementOf: σε μία από τις 3 τελευταίες μη κενές γραμμές, και με έντονα ή κουκκίδα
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

/** Η ενότητα με τις πηγές («Πηγές», «Sources»): εκεί ο agent ξαναγράφει τα ίδια ευρήματα, οπότε δεν μετρά. */
export const isSourcesTitle = (title: string): boolean =>
  ['πηγες', 'sources'].includes(
    title
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .toLowerCase()
      .replace(/:\s*$/, '')
      .trim(),
  )

/** Πόσα ✗ (λάθος) και ○ (δεν βρέθηκε) έχει ένα κείμενο, έξω από μπλοκ κώδικα. */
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

/** Κόβει με «…» στους `max` χαρακτήρες, χωρίς να σπάει emoji. */
const cut = (text: string, max: number): string => {
  const chars = Array.from(text)

  return chars.length > max ? `${chars.slice(0, Math.max(0, max - 1)).join('')}…` : text
}

/** Συντομογραφία όπως «π.χ.», «κ.λπ.», «e.g.»: εκεί δεν τελειώνει η πρόταση. */
const ABBREVIATION = /^(\p{L}{1,3}\.){2,}$/u

/** Η πρώτη πρόταση του κειμένου (όχι τίτλος, αν υπάρχει άλλη γραμμή), χωρίς markdown και «Σύνοψη:», έως `max` χαρακτήρες. */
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

/** Η πρώτη γραμμή μιας ερώτησης ολόκληρη (όχι μόνο η πρώτη πρόταση), χωρίς markdown, έως `max` χαρακτήρες. */
export const questionLine = (text: string, max: number): string =>
  cut(text.split('\n').map(l => l.replace(/\*\*|`/g, '').trim()).find(l => l !== '') ?? '', max)
