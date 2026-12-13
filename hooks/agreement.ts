// The last line of a panel report: whether the data agree with the point.

export const DEFAULT_REASON = 'τα δεδομένα διαφωνούν με το σημείο'

const REASON_LENGTH = 100
const LAST_LINES = 3
// AGREEMENT: yes|no, as the instructions ask today; ΣΥΜΦΩΝΙΑ: ναι|όχι, as in reports written before 0.9.5
const LINE = /^(?:ΣΥΜΦΩΝΙΑ|AGREEMENT)\s*:\s*(ΝΑΙ|ΟΧΙ|YES|NO)(?![Α-ΩA-Z])/
const AFTER_ANSWER = /:\s*\S+\s*(?:—|–|\s-\s)\s*(.*)$/

/** Without accents, in capitals, without bold, code, or bullets at the start. */
const normal = (line: string): string =>
  line
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toUpperCase()
    .replace(/[*`]/g, '')
    .replace(/^[\s\->#]+/, '')
    .trim()

/** An `AGREEMENT: …` line, as `agreementOf` recognises it (with bold, a bullet, without accents). */
export const isAgreementLine = (line: string): boolean => LINE.test(normal(line))

/**
 * `AGREEMENT: yes` or `AGREEMENT: no — <reason>` on one of the last lines; null when it is missing.
 * A "yes" counts as yes whatever follows it.
 */
export const agreementOf = (text: string): { agrees: boolean; reason?: string } | null => {
  const lines = text.split('\n').filter(l => l.trim() !== '').slice(-LAST_LINES).reverse()
  for (const line of lines) {
    const answer = LINE.exec(normal(line))?.[1]
    if (answer === undefined) {
      continue
    }
    if (answer === 'ΝΑΙ' || answer === 'YES') {
      return { agrees: true }
    }
    const reason = (AFTER_ANSWER.exec(line.replace(/[*`]/g, ''))?.[1] ?? '').trim().slice(0, REASON_LENGTH).trim()

    return reason === '' ? { agrees: false } : { agrees: false, reason }
  }

  return null
}
