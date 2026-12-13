import type { TurnStepChunk } from 'claude-code'

/**
 * While an outline is being written, the screen shows it without the `<!--dd:…-->` markers (design §7.14).
 * Whatever passes through the stream is also what gets saved; that is why we keep the original and put it back in session.append.
 */

const HEAD = '<!--dd:outline'
/** A marker together with the spaces before it, on one line. */
const MARK = /[ \t]*<!--dd:[^>\n]*-->/g
/** The end that may still become a marker: spaces, and the start of `<!--dd:` or a marker that has not closed. */
const MAYBE_MARK = /[ \t]*(?:<(?:!(?:-(?:-(?:d(?:d(?::[^>\n]*)?)?)?)?)?)?)?$/
const LEADING_BLANK = /^(?:[ \t]*\n)+/

export type LiveStrip = {
  /** The next piece of text; returns what can be shown now (maybe empty). */
  push(text: string): string
  /** What was held back, as it is; after this the text passes unchanged. */
  flush(): string
  /** wait: not yet clear whether it is an outline; strip: outline; pass: something else. */
  readonly mode: 'wait' | 'strip' | 'pass'
  /** Text is held that has not been shown yet. */
  readonly held: boolean
  /** What has been shown so far. */
  readonly shown: string
  /** All the text so far, as the model wrote it. */
  readonly original: string
}

export const createLiveStrip = (): LiveStrip => {
  let mode: LiveStrip['mode'] = 'wait'
  let original = ''
  let shown = ''
  /** How much of `original` has passed into `shown`. */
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
 * The stream of a reply, with every outline without markers. `keep` learns, for each block that changed, what was shown and
 * what the original was, every time it changes.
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
  // What was held in the open block goes out as it is.
  const close = (): string => {
    const strip = open === null ? undefined : blocks.get(open)
    const text = strip === undefined ? '' : strip.flush()
    if (strip !== undefined && open !== null) {
      remember(open, strip)
    }
    return text
  }
  /** Engine chunks that came while text was held: they go out after it, so that no text goes out after the end of its block. */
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
    // An engine chunk (start, end, ping) does not close the text: it may come in the middle of a marker.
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

/** Texts the screen showed without markers, with their original; the most recent ones. */
const KEEP = 8
const norm = (text: string): string => text.replace(/\s+/g, ' ').trim()
/** What the screen would show for this text. */
const visible = (text: string): string => {
  const strip = createLiveStrip()
  return strip.push(text) + strip.flush()
}

export const createLiveMemory = () => {
  const kept = new Map<string, { shown: string; original: string }>()

  return {
    /** Keeps the latest `shown`/`original` of a block (same `key` = the same block). */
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
    /** The original text, with the markers, for a text the screen showed; null if we do not know it. */
    original(text: string): string | null {
      const want = norm(text)
      if (want === '') {
        return null
      }
      for (const { shown, original } of [...kept.values()].reverse()) {
        if (shown === text || norm(shown) === want) {
          return original
        }
        // The reply started again (a retry after an error): what is saved is from the last header onward.
        const again = original.slice(Math.max(0, original.lastIndexOf(HEAD)))
        if (norm(visible(again)) === want) {
          return again
        }
      }
      return null
    },
  }
}
