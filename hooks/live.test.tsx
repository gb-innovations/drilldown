import { expect, mock, test } from 'claude-code/testing'
import type { On, TurnStepChunk } from 'claude-code'

import { createLiveMemory, createLiveStrip, liveStream } from './live'
import { BARE, HOME, language, memoryFs, NOW } from './testkit'

const SEEN = ['**Ανάλυση συγγραφέα**', '', '1. Διαβάζει τις οδηγίες', '3. Μετρά κάθε στοιχείο', '   - πού βρίσκεται'].join('\n')

/** Ό,τι φαίνεται όταν το κείμενο έρχεται σε αυτά τα κομμάτια. */
const seen = (pieces: readonly string[]): string => {
  const live = createLiveStrip()
  return pieces.map(p => live.push(p)).join('') + live.flush()
}

test('το outline φαίνεται χωρίς σημάδια, σε όποια κομμάτια κι αν έρθει', async () => {
  expect(seen([BARE])).toBe(SEEN)
  expect(seen([...BARE])).toBe(SEEN)
  for (let i = 1; i < BARE.length; i++) {
    expect(seen([BARE.slice(0, i), BARE.slice(i)])).toBe(SEEN)
  }
})

test('κείμενο που δεν είναι outline περνά ίδιο', async () => {
  const said = 'Το mod ψάχνει την κεφαλή `<!--dd:outline-->` στο κείμενο.\n\n- σημείο <!--dd:a-->'

  expect(seen([...said])).toBe(said)
  expect(seen(['Ok'])).toBe('Ok')
})

test('σημάδι χωρίς κλείσιμο στο τέλος φαίνεται όπως είναι', async () => {
  expect(seen([`${BARE}\n- τελευταίο <!--dd:mis`])).toBe(`${SEEN}\n- τελευταίο <!--dd:mis`)
})

test('μετά από επανάληψη της απάντησης, το αποθηκευμένο outline βρίσκει τα σημάδια του', async () => {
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

test('ό,τι κρατήθηκε στο τέλος του outline φεύγει πριν από το τέλος του κομματιού', async () => {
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

/** Η απάντηση του μοντέλου, κάτω από το mod, σε κομμάτια των 3 χαρακτήρων. */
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

test('η ροή στο κύριο chat κρύβει τα σημάδια και το αποθηκευμένο outline τα κρατά', async ($, on) => {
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

test('η ροή μιας άλλης απάντησης δεν αλλάζει', async ($, on) => {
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

test('η ροή ενός subagent δεν αλλάζει', async ($, on) => {
  setup(on)
  model(on, BARE)
  const chunks: TurnStepChunk[] = []

  for await (const c of $.turn.step({ turnId: 't1', index: 0, model: 'test', messageCount: 1, agentId: 'a1' })) {
    chunks.push(c)
  }

  expect(shownOf(chunks)).toBe(BARE)
})
