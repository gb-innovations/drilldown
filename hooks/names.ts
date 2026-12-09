// Ονόματα: εντολές, φάκελοι και αρχεία (ελληνικά σε λατινικά, μικρά, με παύλες).

const LETTERS: Record<string, string> = {
  α: 'a', β: 'v', γ: 'g', δ: 'd', ε: 'e', ζ: 'z', η: 'i', θ: 'th', ι: 'i', κ: 'k', λ: 'l', μ: 'm',
  ν: 'n', ξ: 'x', ο: 'o', π: 'p', ρ: 'r', σ: 's', ς: 's', τ: 't', υ: 'y', φ: 'f', χ: 'ch', ψ: 'ps', ω: 'o',
}

/**
 * Οι πρώτες `words` λέξεις σε λατινικά, χωρίς λέξεις 1–2 γραμμάτων που δεν είναι αριθμοί.
 * Ό,τι δεν είναι γράμμα ή ψηφίο γίνεται παύλα.
 */
export const latin = (text: string, words: number): string =>
  text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/ου/g, 'ou')
    .replace(/[α-ως]/g, c => LETTERS[c] ?? c)
    .replace(/[^a-z0-9]+/g, '-')
    .split('-')
    .filter(w => w !== '' && (w.length > 2 || /^\d+$/.test(w)))
    .slice(0, words)
    .join('-')

/** `<ημερομηνία>-<3 λέξεις του τίτλου>`, με `-2`, `-3`… όταν το όνομα υπάρχει ήδη. */
export const folderName = async (date: string, title: string, isTaken: (name: string) => Promise<boolean>): Promise<string> => {
  const words = latin(title, 3)
  const base = words === '' ? `${date}-outline` : `${date}-${words}`

  return freeName(base, isTaken)
}

/** Το `base`, ή το πρώτο ελεύθερο `base-2`, `base-3`… */
export const freeName = async (base: string, isTaken: (name: string) => Promise<boolean>): Promise<string> => {
  let name = base
  for (let n = 2; await isTaken(name); n++) {
    name = `${base}-${n}`
  }

  return name
}

/** Το αρχείο ενός σημείου: `<αριθμός>-<όνομα>.md`, ή `<όνομα>.md` χωρίς αριθμό. */
export const pointFile = (path: string, id: string): string => (path === '' ? `${id}.md` : `${path}-${id}.md`)
