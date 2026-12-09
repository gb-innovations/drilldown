// Η τελευταία γραμμή του ψαξίματος και του ελέγχου: αν τα δεδομένα συμφωνούν με το σημείο.

export const DEFAULT_REASON = 'τα δεδομένα διαφωνούν με το σημείο'

const REASON_LENGTH = 100
const LAST_LINES = 3
// και μεταφρασμένη από το AI (AGREEMENT: yes|no), όταν γράφει σε άλλη γλώσσα
const LINE = /^(?:ΣΥΜΦΩΝΙΑ|AGREEMENT)\s*:\s*(ΝΑΙ|ΟΧΙ|YES|NO)(?![Α-ΩA-Z])/
const AFTER_ANSWER = /:\s*\S+\s*(?:—|–|\s-\s)\s*(.*)$/

/** Χωρίς τόνους, κεφαλαία, χωρίς έντονα, κώδικα και κουκκίδες στην αρχή. */
const normal = (line: string): string =>
  line
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toUpperCase()
    .replace(/[*`]/g, '')
    .replace(/^[\s\->#]+/, '')
    .trim()

/** Μια γραμμή `ΣΥΜΦΩΝΙΑ: …`, όπως την αναγνωρίζει το `agreementOf` (με έντονα, κουκκίδα, χωρίς τόνους). */
export const isAgreementLine = (line: string): boolean => LINE.test(normal(line))

/**
 * `ΣΥΜΦΩΝΙΑ: ναι` ή `ΣΥΜΦΩΝΙΑ: όχι — <λόγος>` σε μία από τις τελευταίες γραμμές· null όταν λείπει.
 * Το «ναι» μετρά ως ναι ό,τι κι αν ακολουθεί.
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
