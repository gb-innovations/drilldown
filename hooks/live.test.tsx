import { expect, mock, test } from 'claude-code/testing'
import type { On, TurnStepChunk } from 'claude-code'

import { createLiveMemory, createLiveStrip, liveStream } from './live'
import { BARE, HOME, language, memoryFs, NOW } from './testkit'

const SEEN = ['**Ανάλυση συγγραφέα**', '', '1. Διαβάζει τις οδηγίες', '3. Μετρά κάθε στοιχείο', '   - πού βρίσκεται'].join('\n')

/** What is shown when the text comes in these pieces. */
const seen = (pieces: readonly string[]): string => {
  const live = createLiveStrip()
  return pieces.map(p => live.push(p)).join('') + live.flush()
}

test('the outline is shown without markers, whatever pieces it comes in', async () => {
  expect(seen([BARE])).toBe(SEEN)
  expect(seen([...BARE])).toBe(SEEN)
  for (let i = 1; i < BARE.length; i++) {
    expect(seen([BARE.slice(0, i), BARE.slice(i)])).toBe(SEEN)
  }
})

test('text that is not an outline passes unchanged', async () => {
  const said = 'Το mod ψάχνει την κεφαλή `<!--dd:outline-->` στο κείμενο.\n\n- σημείο <!--dd:a-->'

  expect(seen([...said])).toBe(said)
  expect(seen(['Ok'])).toBe('Ok')
})

test('a marker with no close at the end is shown as it is', async () => {
  expect(seen([`${BARE}\n- τελευταίο <!--dd:mis`])).toBe(`${SEEN}\n- τελευταίο <!--dd:mis`)
})

test('after the reply is retried, the saved outline finds its markers', async () => {
  const live = createLiveStrip()
  live.push('<!--dd:outline-->\n**Ανάλυ')
  live.push(BARE)
  live.flush()
  const memory = createLiveMemory()
  memory.remember('t1:0:0', live.shown, live.original)

  expect(memory.original(SEEN)).toBe(BARE)
  expect(memory.original(live.shown)).toBe(live.original)
  expect(memory.original('κάτι άλλο')).toBe(null)
})

const chunksOf = async function* (list: readonly TurnStepChunk[]): AsyncGenerator<TurnStepChunk> {
  yield* list
}

test('what was held at the end of the outline goes out before the end of the block', async () => {
  const out: string[] = []
  const list: TurnStepChunk[] = [
    { kind: 'text', index: 0, text: BARE },
    { kind: 'text', index: 0, text: '  ' },
    { kind: 'engine', ref: 1 },
    { kind: 'text', index: 1, text: 'Ok' },
    { kind: 'stop', stopReason: 'end_turn', usage: null },
  ]

  for await (const c of liveStream(chunksOf(list), () => {})) {
    out.push(c.kind === 'text' ? `text${c.index}:${c.text.length}` : c.kind)
  }

  expect(out).toEqual([`text0:${SEEN.length}`, 'text0:2', 'engine', 'text1:2', 'stop'])
})

const setup = (on: On): Map<string, string> => {
  language(on, () => 'Greek')
  mock.env(on, { HOME })
  mock.clock(on, { now: NOW })
  on('session.root', () => ({ value: '/work/my-project' }))
  on('session.id', () => ({ value: 'sess-me' }))
  on('session.messages', () => ({ value: [] }))

  return memoryFs(on, {})
}

/** The model's reply, below the mod, in pieces of 3 characters. */
const model = (on: On, text: string): void => {
  on('turn.step', async function* (_, e) {
    for (let i = 0; i < text.length; i += 3) {
      yield { kind: 'text' as const, index: 0, text: text.slice(i, i + 3) }
    }
    yield { kind: 'stop' as const, stopReason: 'end_turn' as const, usage: null }
    return { turnId: e.turnId, index: e.index, answer: text, toolUses: [], stopReason: 'end_turn' as const, usage: null }
  })
}

const shownOf = (chunks: readonly TurnStepChunk[]): string => chunks.map(c => (c.kind === 'text' ? c.text : '')).join('')

const reply = (text: string) => ({
  message: { type: 'assistant' as const, role: 'assistant' as const, content: [{ type: 'text' as const, text }] },
  door: 'response' as const,
  origin: { kind: 'model' as const, model: 'test' },
  uuid: 'row-1',
})

const keptText = (r: { message?: { content: readonly { type: string; text?: unknown }[] } }): string =>
  (r.message?.content ?? []).map(b => (b.type === 'text' && typeof b.text === 'string' ? b.text : '')).join('')

test('the stream in the main chat hides the markers and the saved outline keeps them', async ($, on) => {
  setup(on)
  model(on, BARE)
  const chunks: TurnStepChunk[] = []

  for await (const c of $.turn.step({ turnId: 't1', index: 0, model: 'test', messageCount: 1 })) {
    chunks.push(c)
  }
  const shown = shownOf(chunks)
  const kept = keptText(await $.session.append(reply(shown)))

  expect(shown).toBe(SEEN)
  expect(chunks.at(-1)?.kind).toBe('stop')
  expect(kept).toContain('<!--dd:outline folder=')
  expect(kept).toContain('<!--dd:odigies-->')
  expect(kept).toContain('<!--dd:pou-vrisketai-->')
})

test('the stream of another reply does not change', async ($, on) => {
  setup(on)
  const said = 'Απλή απάντηση με `<!--dd:a-->` μέσα.'
  model(on, said)
  const chunks: TurnStepChunk[] = []

  for await (const c of $.turn.step({ turnId: 't1', index: 0, model: 'test', messageCount: 1 })) {
    chunks.push(c)
  }

  expect(shownOf(chunks)).toBe(said)
  expect(keptText(await $.session.append(reply(said)))).toBe(said)
})

test('the stream of a subagent does not change', async ($, on) => {
  setup(on)
  model(on, BARE)
  const chunks: TurnStepChunk[] = []

  for await (const c of $.turn.step({ turnId: 't1', index: 0, model: 'test', messageCount: 1, agentId: 'a1' })) {
    chunks.push(c)
  }

  expect(shownOf(chunks)).toBe(BARE)
})
