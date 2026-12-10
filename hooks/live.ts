import type { TurnStepChunk } from 'claude-code'

/**
 * Όσο γράφεται ένα outline, η οθόνη το δείχνει χωρίς τα σημάδια `<!--dd:…-->` (σχέδιο §7.14).
 * Ό,τι περνά από τη ροή αποθηκεύεται κιόλας· γι' αυτό κρατάμε το αρχικό και το βάζουμε πίσω στο session.append.
 */

const HEAD = '<!--dd:outline'
/** Ένα σημάδι μαζί με τα κενά πριν από αυτό, σε μία γραμμή. */
const MARK = /[ \t]*<!--dd:[^>\n]*-->/g
/** Το τέλος που μπορεί ακόμα να γίνει σημάδι: κενά, και αρχή του `<!--dd:` ή σημάδι που δεν έκλεισε. */
const MAYBE_MARK = /[ \t]*(?:<(?:!(?:-(?:-(?:d(?:d(?::[^>\n]*)?)?)?)?)?)?)?$/
const LEADING_BLANK = /^(?:[ \t]*\n)+/

export type LiveStrip = {
  /** Το επόμενο κομμάτι κειμένου· επιστρέφει ό,τι μπορεί να φανεί τώρα (ίσως κενό). */
  push(text: string): string
  /** Ό,τι κρατήθηκε, όπως είναι· μετά από αυτό το κείμενο περνά ίδιο. */
  flush(): string
  /** wait: δεν φάνηκε ακόμα αν είναι outline· strip: outline· pass: κάτι άλλο. */
  readonly mode: 'wait' | 'strip' | 'pass'
  /** Κρατιέται κείμενο που δεν φάνηκε ακόμα. */
  readonly held: boolean
  /** Ό,τι έχει φανεί ως τώρα. */
  readonly shown: string
  /** Όλο το κείμενο ως τώρα, όπως το έγραψε το μοντέλο. */
  readonly original: string
}

export const createLiveStrip = (): LiveStrip => {
  let mode: LiveStrip['mode'] = 'wait'
  let original = ''
  let shown = ''
  /** Πόσο από το `original` έχει περάσει στο `shown`. */
  let used = 0

  const show = (text: string): string => {
    shown += text
    used = original.length
    return text
  }

  const strip = (): string => {
    const rest = original.slice(used)
    const safe = rest.slice(0, rest.length - (MAYBE_MARK.exec(rest)?.[0].length ?? 0))
    let text = safe.replace(MARK, '')
    if (shown === '') {
      text = text.replace(LEADING_BLANK, '')
    }
    shown += text
    used += safe.length
    return text
  }

  return {
    push(text) {
      original += text
      if (mode === 'pass') {
        return show(text)
      }
      if (mode === 'wait') {
        const start = original.trimStart()
        if (start.length < HEAD.length && HEAD.startsWith(start)) {
          return ''
        }
        mode = start.startsWith(HEAD) ? 'strip' : 'pass'
        if (mode === 'pass') {
          return show(original.slice(used))
        }
      }
      return strip()
    },
    flush() {
      mode = 'pass'
      return show(original.slice(used))
    },
    get mode() {
      return mode
    },
    get held() {
      return original.length > used
    },
    get shown() {
      return shown
    },
    get original() {
      return original
    },
  }
}

/**
 * Η ροή μιας απάντησης με κάθε outline χωρίς σημάδια. `keep` μαθαίνει, για κάθε κομμάτι που άλλαξε, τι φάνηκε και
 * ποιο ήταν το αρχικό, κάθε φορά που αλλάζει.
 */
export async function* liveStream(
  chunks: AsyncIterable<TurnStepChunk>,
  keep: (index: number, shown: string, original: string) => void,
): AsyncGenerator<TurnStepChunk, void> {
  const blocks = new Map<number, LiveStrip>()
  let open: number | null = null
  const remember = (index: number, strip: LiveStrip): void => {
    if (strip.shown !== strip.original) {
      keep(index, strip.shown, strip.original)
    }
  }
  // Ό,τι κρατήθηκε στο ανοιχτό κομμάτι φεύγει όπως είναι.
  const close = (): string => {
    const strip = open === null ? undefined : blocks.get(open)
    const text = strip === undefined ? '' : strip.flush()
    if (strip !== undefined && open !== null) {
      remember(open, strip)
    }
    return text
  }
  /** Κομμάτια του engine που ήρθαν όσο κρατιόταν κείμενο: φεύγουν μετά από αυτό, ώστε κανένα κείμενο να μη φύγει μετά το τέλος του κομματιού του. */
  const waiting: TurnStepChunk[] = []
  for await (const chunk of chunks) {
    const strip = open === null ? undefined : blocks.get(open)
    if (chunk.kind === 'engine' && strip?.held === true) {
      waiting.push(chunk)
      continue
    }
    if (chunk.kind === 'text' && open !== null && chunk.index === open && strip !== undefined) {
      const text = strip.push(chunk.text)
      remember(open, strip)
      if (text !== '') {
        yield { ...chunk, text }
      }
      yield* waiting.splice(0)
      continue
    }
    // Ένα κομμάτι του engine (αρχή, τέλος, ping) δεν κλείνει το κείμενο: μπορεί να έρθει στη μέση ενός σημαδιού.
    if (chunk.kind !== 'engine' && open !== null) {
      const index = open
      const rest = close()
      open = null
      if (rest !== '') {
        yield { kind: 'text', index, text: rest }
      }
    }
    yield* waiting.splice(0)
    if (chunk.kind !== 'text') {
      yield chunk
      continue
    }
    open = chunk.index
    const next = blocks.get(chunk.index) ?? createLiveStrip()
    blocks.set(chunk.index, next)
    const text = next.push(chunk.text)
    remember(chunk.index, next)
    if (text !== '') {
      yield { ...chunk, text }
    }
  }
  if (open !== null) {
    const index = open
    const rest = close()
    if (rest !== '') {
      yield { kind: 'text', index, text: rest }
    }
  }
  yield* waiting.splice(0)
}

/** Κείμενα που η οθόνη έδειξε χωρίς σημάδια, με το αρχικό τους· τα πιο πρόσφατα. */
const KEEP = 8
const norm = (text: string): string => text.replace(/\s+/g, ' ').trim()
/** Ό,τι θα έδειχνε η οθόνη για αυτό το κείμενο. */
const visible = (text: string): string => {
  const strip = createLiveStrip()
  return strip.push(text) + strip.flush()
}

export const createLiveMemory = () => {
  const kept = new Map<string, { shown: string; original: string }>()

  return {
    /** Κρατά το τελευταίο `shown`/`original` ενός κομματιού (ίδιο `key` = το ίδιο κομμάτι). */
    remember(key: string, shown: string, original: string): void {
      kept.delete(key)
      kept.set(key, { shown, original })
      for (const old of kept.keys()) {
        if (kept.size <= KEEP) {
          break
        }
        kept.delete(old)
      }
    },
    /** Το αρχικό κείμενο, με τα σημάδια, για ένα κείμενο που έδειξε η οθόνη· null αν δεν το ξέρουμε. */
    original(text: string): string | null {
      const want = norm(text)
      if (want === '') {
        return null
      }
      for (const { shown, original } of [...kept.values()].reverse()) {
        if (shown === text || norm(shown) === want) {
          return original
        }
        // Η απάντηση ξανάρχισε (επανάληψη μετά από σφάλμα): το αποθηκευμένο είναι από την τελευταία κεφαλή και μετά.
        const again = original.slice(Math.max(0, original.lastIndexOf(HEAD)))
        if (norm(visible(again)) === want) {
          return again
        }
      }
      return null
    },
  }
}
