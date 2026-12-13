// Names: commands, folders and files (Greek in Latin letters, lowercase, with hyphens).

const LETTERS: Record<string, string> = {
  α: 'a', β: 'v', γ: 'g', δ: 'd', ε: 'e', ζ: 'z', η: 'i', θ: 'th', ι: 'i', κ: 'k', λ: 'l', μ: 'm',
  ν: 'n', ξ: 'x', ο: 'o', π: 'p', ρ: 'r', σ: 's', ς: 's', τ: 't', υ: 'y', φ: 'f', χ: 'ch', ψ: 'ps', ω: 'o',
}

/**
 * The first `words` words in Latin letters, without words of 1–2 letters that are not numbers.
 * Anything that is not a letter or digit becomes a hyphen.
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

/** `<date>-<3 words of the title>`, with `-2`, `-3`… when the name already exists. */
export const folderName = async (date: string, title: string, isTaken: (name: string) => Promise<boolean>): Promise<string> => {
  const words = latin(title, 3)
  const base = words === '' ? `${date}-outline` : `${date}-${words}`

  return freeName(base, isTaken)
}

/** The `base`, or the first free `base-2`, `base-3`… */
export const freeName = async (base: string, isTaken: (name: string) => Promise<boolean>): Promise<string> => {
  let name = base
  for (let n = 2; await isTaken(name); n++) {
    name = `${base}-${n}`
  }

  return name
}

/** The file of a point: `<number>-<name>.md`, or `<name>.md` without a number. */
export const pointFile = (path: string, id: string): string => (path === '' ? `${id}.md` : `${path}-${id}.md`)
