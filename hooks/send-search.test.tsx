import { expect, mock, test } from 'claude-code/testing'
import type { AgentInfo, On, SessionMessage } from 'claude-code'

import type { PointThread } from '../types'
import { formatThread, parseThread } from './storage'
import { agents, assistant, HOME, language, memoryFs, NOW, PROJECT, user } from './testkit'

const FOLDER = '2026-11-29-kanei-syggrafeas-34'
const FILE = `${PROJECT}/${FOLDER}/3.1-pou-vrisketai.md`
const SHOWN = `~/.claude/drilldown/my-project/${FOLDER}/3.1-pou-vrisketai.md`

const RAW = [
  `<!--dd:outline folder=${FOLDER} v=1-->`,
  '**Τι κάνει ο συγγραφέας (~34′)**',
  '',
  '3. Μετρά κάθε στοιχείο (~21,5′) <!--dd:metra-->',
  '   - πού βρίσκεται και πόσο μεγάλο είναι <!--dd:pou-vrisketai-->',
].join('\n')

const THREAD: PointThread = {
  id: 'pou-vrisketai',
  path: '3.1',
  label: 'πού βρίσκεται…',
  crumb: 'Μετρά κάθε στοιχείο › πού βρίσκεται…',
  file: '3.1-pou-vrisketai.md',
  turns: [
    { who: 'ai', kind: 'explain', text: 'Μετρά σε κάθε frame.' },
    { who: 'user', text: 'μία φορά ανά σκηνή' },
  ],
  flag: 'draft',
}

const SELECTION: PointThread = {
  id: 'epilogi-7-12',
  path: '',
  label: '7–12′',
  crumb: 'επιλογή',
  file: 'epilogi-7-12.md',
  turns: [{ who: 'ai', kind: 'explain', text: 'Το διάστημα 7–12′.' }],
  flag: 'draft',
}

const USAGE = { input_tokens: 1, output_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 }

type World = {
  messages: SessionMessage[]
  disk: Map<string, string>
  fills: { text: string; mode?: string }[]
  submits: number
  /** the panes the mod closed */
  closes: string[]
  /** what the user does while the AI writes the conclusion */
  meanwhile?: () => Promise<unknown>
  /** no input field takes the text (e.g. a dialog is open) */
  noField: boolean
  forks: string[]
  noFork: boolean
  completes: { model: string; prompt: string }[]
}

const setup = (on: On, threads: PointThread[] = [THREAD]): World => {
  language(on, () => 'Greek')
  const world: World = { messages: [user('α'), assistant(RAW)], disk: new Map(), fills: [], submits: 0, closes: [], noField: false, forks: [], noFork: false, completes: [] }
  mock.env(on, { HOME })
  mock.clock(on, { now: NOW })
  on('session.root', () => ({ value: '/work/my-project' }))
  on('session.id', () => ({ value: 'sess-me' }))
  on('session.messages', () => ({ value: world.messages }))
  on('session.info', () => ({ value: { transcriptPath: `${HOME}/.claude/projects/-work-my-project/sess-me.jsonl` } }))
  on('command.register', () => ({ value: { command: 'drill' } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('ui.close', (_, e) => {
    world.closes.push(e.id)

    return { value: undefined }
  })
  on('model.fork', async (_, e) => {
    world.forks.push(String(e.prompt))
    await world.meanwhile?.()
    if (world.noFork) {
      return { value: { isAnswered: false as const, reason: 'nothing-to-fork' as const } }
    }

    return { value: { isAnswered: true as const, text: 'Θέλω να μετριέται μία φορά ανά σκηνή.', usage: USAGE } }
  })
  on('session.model', () => ({ value: 'claude-opus-5-5' }))
  on('model.complete', (_, e) => {
    world.completes.push({ model: e.model ?? '', prompt: String(e.prompt) })

    return { value: { isAnswered: true as const, text: 'Θέλω πέντε επαναλήψεις.', usage: USAGE } }
  })
  on('prompt.fill', (_, e) => {
    if (world.noField) {
      return { isFilled: false }
    }
    world.fills.push({ text: e.text, mode: e.mode })

    return { isFilled: true, text: e.text, cursor: e.text.length }
  })
  on('prompt.submit', () => {
    world.submits += 1

    return { text: '' }
  })
  const files = Object.fromEntries(threads.map(t => [`${PROJECT}/${FOLDER}/${t.file}`, formatThread(t)]))
  world.disk = memoryFs(on, { [`${PROJECT}/${FOLDER}/outline.md`]: '# Τι κάνει ο συγγραφέας\n', ...files })

  return world
}

const outline = { plugin: 'drilldown', surface: 'terminal' as const, component: 'AssistantMessage' as const, props: { text: RAW, isFirstOfReply: true } }

const pane = {
  plugin: 'drilldown',
  surface: 'terminal' as const,
  component: 'Pane' as const,
  requestId: 'drilldown',
  props: { title: 'Λεπτομέρειες', isFocused: true, bodyColumns: 60, placement: 'dock', scroll: { offset: 0, bodyRows: 20 }, view: {} },
} as const

const start = { cwd: '/', surface: 'terminal' as const, isInteractive: true }

test('✎ fills the input field, does not send', async ($, on) => {
  const world = setup(on)
  await $.session.start(start)
  await (await $.ui.mount(outline)).press({ key: 'pou-vrisketai' })

  await (await $.ui.mount(pane)).press({ key: 'send' })

  expect(world.fills.length).toBe(1)
  expect(world.fills[0]?.mode).toBe('append')
  expect(world.fills[0]?.text.startsWith('[3.1 «πού βρίσκεται…»] Θέλω να μετριέται')).toBe(true)
  expect(world.fills[0]?.text).toContain(`\nΛεπτομέρειες: ${SHOWN}`)
  expect(world.fills[0]?.text).not.toContain('@')
  expect(world.submits).toBe(0)
  // the point closes only when the message reaches the chat: the user may still discard the text
  expect(parseThread(world.disk.get(FILE) ?? '', THREAD.file).flag).toBe('draft')
})

test('✎ closes the panel once the conclusion is in the field, at the side and in full window', async ($, on) => {
  const world = setup(on)
  await $.session.start(start)
  const ui = await $.ui.mount(outline)
  for (const placement of ['dock', 'full'] as const) {
    world.closes = []
    // still open while the AI writes
    let whileWriting: string[] | undefined
    world.meanwhile = async () => (whileWriting = [...world.closes])
    await ui.press({ key: 'pou-vrisketai' })
    const panel = await $.ui.mount({ ...pane, props: { ...pane.props, placement } })

    await panel.press({ key: 'send' })

    expect(whileWriting).toEqual([])
    expect(world.closes).toEqual(['drilldown'])
    await panel.unmount()
  }
  expect(world.fills.length).toBe(2)
})

test('✎ leaves the panel open when the user moved to another point meanwhile', async ($, on) => {
  const world = setup(on)
  agents(on)
  await $.session.start(start)
  const ui = await $.ui.mount(outline)
  await ui.press({ key: 'pou-vrisketai' })
  world.meanwhile = () => ui.press({ key: 'metra' })

  await (await $.ui.mount(pane)).press({ key: 'send' })

  expect(world.fills.length).toBe(1)
  expect(world.closes).toEqual([])
})

test('✎ leaves the panel open when its field has a question not sent yet: closing would lose it', async ($, on) => {
  const world = setup(on)
  await $.session.start(start)
  await (await $.ui.mount(outline)).press({ key: 'pou-vrisketai' })
  const panel = await $.ui.mount(pane)
  world.meanwhile = () => panel.input({ key: 'q', text: 'μισή ερώτ', kind: 'change' })
  await panel.press({ key: 'send' })
  expect(world.fills.length).toBe(1)
  expect(world.closes).toEqual([])

  // deleted again: nothing to lose
  world.meanwhile = () => panel.input({ key: 'q', text: '', kind: 'change' })
  await panel.press({ key: 'send' })
  expect(world.closes).toEqual(['drilldown'])
})

test('text left in the field of a panel the user closed does not count: ✎ closes the next one', async ($, on) => {
  const world = setup(on)
  await $.session.start(start)
  const ui = await $.ui.mount(outline)
  await ui.press({ key: 'pou-vrisketai' })
  const desktop = await $.ui.mount({ ...pane, surface: 'desktop' as const })
  await desktop.input({ key: 'q', text: 'μισή ερώτ', kind: 'change' })
  await desktop.press({ key: 'close' })
  world.closes = []

  await ui.press({ key: 'pou-vrisketai' })
  await desktop.press({ key: 'send' })

  expect(world.closes).toEqual(['drilldown'])
})

test('✎ leaves the panel open when no field took the text', async ($, on) => {
  const world = setup(on)
  world.noField = true
  await $.session.start(start)
  await (await $.ui.mount(outline)).press({ key: 'pou-vrisketai' })

  await (await $.ui.mount(pane)).press({ key: 'send' })

  expect(world.fills).toEqual([])
  expect(world.closes).toEqual([])
})

test('✎ for a selection has the tag [selection "…"]', async ($, on) => {
  const world = setup(on, [THREAD, { ...SELECTION, turns: [...SELECTION.turns, { who: 'user', text: 'κράτα το' }] }])
  await $.session.start(start)
  await (await $.ui.mount(outline)).press({ key: 'epilogi-7-12' })

  await (await $.ui.mount(pane)).press({ key: 'send' })

  expect(world.fills[0]?.text.startsWith('[επιλογή «7–12′»] ')).toBe(true)
  expect(world.fills[0]?.text).toContain('/epilogi-7-12.md')
})

test('✓ when a user message has the path, no ✓ after rewind', async ($, on) => {
  const world = setup(on, [{ ...THREAD, flag: 'none' }])
  world.messages.push(user(`[3.1 «πού βρίσκεται…»] μία φορά ανά σκηνή\nΛεπτομέρειες: ${SHOWN}`))
  on('turn.complete', () => ({ text: '' }))
  await $.session.start(start)

  const before = await $.ui.mount(outline)
  expect((await before.find({ type: 'Button', key: 'pou-vrisketai' }))?.text).toContain('✓')
  await before.unmount()

  world.messages.pop()
  await $.turn.complete({ answer: '', durationMs: 1, isAborted: false, turnId: 't1', reason: 'answer' })
  const after = await $.ui.mount(outline)
  expect((await after.find({ type: 'Button', key: 'pou-vrisketai' }))?.text).not.toContain('✓')
})

test("another agent's report passes as it is", async ($, on) => {
  setup(on)
  on('agent.list', () => ({ value: [] }))
  on('agent.report', (_, e) => ({ text: `engine: ${e.text}` }))
  await $.session.start(start)

  const report = await $.agent.report({ agentId: 'other', subagentType: 'Explore', provider: { plugin: 'core', tier: 'core' }, status: 'completed', text: 'αλλού' })

  expect(report).toEqual({ text: 'engine: αλλού' })
})

test('the ✓ stays after /compact and resume, goes away only on rewind', async ($, on) => {
  const world = setup(on, [{ ...THREAD, flag: 'none' }])
  world.messages.push(user(`[3.1 «πού βρίσκεται…»] μία φορά ανά σκηνή\nΛεπτομέρειες: ${SHOWN}`))
  on('turn.complete', () => ({ text: '' }))
  await $.session.start(start)
  expect(parseThread(world.disk.get(FILE) ?? '', THREAD.file).sent).toBe(true)

  // after /compact and resume: only the summary and the outline that was put back
  world.messages = [user('This session is being continued from a previous conversation that ran out of context.'), assistant(RAW)]
  await $.turn.complete({ answer: '', durationMs: 1, isAborted: false, turnId: 't1', reason: 'answer' })
  const compacted = await $.ui.mount(outline)
  expect((await compacted.find({ type: 'Button', key: 'pou-vrisketai' }))?.text).toContain('✓')
  await compacted.unmount()

  // rewind without a summary: the message that was sent no longer exists
  world.messages = [user('α'), assistant(RAW)]
  await $.turn.complete({ answer: '', durationMs: 1, isAborted: false, turnId: 't2', reason: 'answer' })
  const rewound = await $.ui.mount(outline)
  expect((await rewound.find({ type: 'Button', key: 'pou-vrisketai' }))?.text).not.toContain('✓')
  expect(parseThread(world.disk.get(FILE) ?? '', THREAD.file).sent).toBeUndefined()
})

/** The point's row on the outline, with its marks. */
const mark = async (ui: { find: (q: never) => Promise<{ text: string } | undefined> }) =>
  (await ui.find({ type: 'Button', key: 'pou-vrisketai' } as never))?.text

test('"Close the point as is" puts ✓ on the outline', async ($, on) => {
  setup(on, [{ ...THREAD, conflict: 'x' }])
  await $.session.start(start)
  const ui = await $.ui.mount(outline)
  await ui.press({ key: 'pou-vrisketai' })
  expect(await mark(ui)).not.toContain('✓')

  await (await $.ui.mount(pane)).press({ key: 'keep' })

  expect(await mark(ui)).toContain('✓')
  expect(await mark(ui)).not.toContain('⚑')
})

test('a closed point: reopening keeps the ✓, a question removes it, "Close the point as is" after an answer that disagrees brings it back', async ($, on) => {
  setup(on, [{ ...THREAD, flag: 'ok' }])
  const { reportOf } = agents(on)
  await $.session.start(start)
  const ui = await $.ui.mount(outline)
  expect(await mark(ui)).toContain('✓')
  await ui.press({ key: 'pou-vrisketai' })
  expect(await mark(ui)).toContain('✓')

  const panel = await $.ui.mount(pane)
  await panel.input({ key: 'q', text: 'και τώρα;' })
  expect(await mark(ui)).not.toContain('✓')
  expect(await mark(ui)).toContain('⚑ «και τώρα;»')

  await $.agent.report(reportOf(0, 'Όχι.\nΣΥΜΦΩΝΙΑ: όχι — δύο κομμάτια'))
  await panel.press({ key: 'keep' })
  expect(await mark(ui)).toContain('✓')
})

test('a question after a sent message removes the ✓', async ($, on) => {
  const world = setup(on, [{ ...THREAD, flag: 'none' }])
  agents(on)
  world.messages.push(user(`[3.1 «πού βρίσκεται…»] μία φορά ανά σκηνή\nΛεπτομέρειες: ${SHOWN}`))
  await $.session.start(start)
  const ui = await $.ui.mount(outline)
  expect(await mark(ui)).toContain('✓')
  await ui.press({ key: 'pou-vrisketai' })

  await (await $.ui.mount(pane)).input({ key: 'q', text: 'και τώρα;' })

  expect(await mark(ui)).not.toContain('✓')
  expect(await mark(ui)).toContain('⚑')
})

test('"Close the point as is" while the answer runs, then the answer disagrees: ⚠ and no ✓', async ($, on) => {
  setup(on, [{ ...THREAD, conflict: 'x' }])
  const { reportOf } = agents(on)
  await $.session.start(start)
  const ui = await $.ui.mount(outline)
  await ui.press({ key: 'pou-vrisketai' })
  const panel = await $.ui.mount(pane)
  await panel.input({ key: 'q', text: 'σωστό;' })
  await panel.press({ key: 'keep' })
  expect(await mark(ui)).toContain('✓')

  await $.agent.report(reportOf(0, 'Όχι ακριβώς.\nΣΥΜΦΩΝΙΑ: όχι — δύο κομμάτια'))

  expect(await mark(ui)).toContain('⚠')
  expect(await mark(ui)).not.toContain('✓')
})

/** A message the user sent while the main chat was idle. */
const arrived = (text: string) => ({
  message: { type: 'user' as const, role: 'user' as const, content: [{ type: 'text' as const, text }] },
  door: 'prompt' as const,
  origin: { kind: 'composer' as const },
  uuid: 'row-u',
})

/** A message the user typed while the main chat worked, delivered into the running turn. */
const queued = (text: string) => ({
  message: { type: 'attachment' as const, name: 'queued_command', content: [{ type: 'text' as const, text }] },
  door: 'attachment' as const,
  origin: { kind: 'engine' as const },
  uuid: 'row-q',
})

const flagOf = (world: World) => parseThread(world.disk.get(FILE) ?? '', THREAD.file).flag

test('✎, then the message arrives: ⚑ goes, ✓ appears', async ($, on) => {
  const world = setup(on)
  await $.session.start(start)
  const ui = await $.ui.mount(outline)
  await ui.press({ key: 'pou-vrisketai' })
  await (await $.ui.mount(pane)).press({ key: 'send' })
  expect(await mark(ui)).toContain('⚑')

  const text = world.fills[0]?.text ?? ''
  world.messages.push(user(text))
  await $.session.append(arrived(text))

  expect(flagOf(world)).toBe('none')
  expect(await mark(ui)).toContain('✓')
  expect(await mark(ui)).not.toContain('⚑')
})

test('the conclusion written, then "Close the point as is" and the text discarded: the ✓ stays', async ($, on) => {
  const world = setup(on, [{ ...THREAD, conflict: 'x' }])
  await $.session.start(start)
  const ui = await $.ui.mount(outline)
  await ui.press({ key: 'pou-vrisketai' })

  const panel = await $.ui.mount(pane)
  await panel.press({ key: 'send' })
  await ui.press({ key: 'pou-vrisketai' })
  await panel.press({ key: 'keep' })

  expect(flagOf(world)).toBe('ok')
  expect(await mark(ui)).toContain('✓')
})

test('a second ✎ of a sent point: ✓ only after the message arrives', async ($, on) => {
  // THREAD has a question after the first send (flag draft)
  const world = setup(on)
  world.messages.push(user(`[3.1 «πού βρίσκεται…»] μία φορά ανά σκηνή\nΛεπτομέρειες: ${SHOWN}`))
  await $.session.start(start)
  const ui = await $.ui.mount(outline)
  expect(await mark(ui)).toContain('⚑')
  expect(await mark(ui)).not.toContain('✓')
  await ui.press({ key: 'pou-vrisketai' })

  await (await $.ui.mount(pane)).press({ key: 'send' })
  expect(await mark(ui)).not.toContain('✓')

  const text = world.fills[0]?.text ?? ''
  world.messages.push(user(text))
  await $.session.append(arrived(text))
  expect(await mark(ui)).toContain('✓')
  expect(await mark(ui)).not.toContain('⚑')
})

test('a message naming the file closes nothing when a subagent or the engine sent it', async ($, on) => {
  const world = setup(on)
  await $.session.start(start)
  await (await $.ui.mount(outline)).press({ key: 'pou-vrisketai' })
  await (await $.ui.mount(pane)).press({ key: 'send' })
  const text = world.fills[0]?.text ?? ''

  await $.session.append({ ...arrived(text), agentId: 'ag-1' })
  const hidden = arrived(text)
  await $.session.append({ ...hidden, message: { ...hidden.message, isMeta: true as const } })

  expect(flagOf(world)).toBe('draft')
})

test('a message typed while the chat works closes the point too', async ($, on) => {
  const world = setup(on)
  await $.session.start(start)
  const ui = await $.ui.mount(outline)
  await ui.press({ key: 'pou-vrisketai' })
  await (await $.ui.mount(pane)).press({ key: 'send' })
  expect(flagOf(world)).toBe('draft')

  const text = world.fills[0]?.text ?? ''
  world.messages.push(user(text))
  await $.session.append(queued(text))

  expect(flagOf(world)).toBe('none')
  expect(await mark(ui)).not.toContain('⚑')
})

test('the conclusion written, "Close the point as is", then the message arrives: the flag stays ok', async ($, on) => {
  const world = setup(on, [{ ...THREAD, conflict: 'x' }])
  await $.session.start(start)
  const ui = await $.ui.mount(outline)
  await ui.press({ key: 'pou-vrisketai' })
  const panel = await $.ui.mount(pane)
  await panel.press({ key: 'send' })
  await ui.press({ key: 'pou-vrisketai' })
  await panel.press({ key: 'keep' })

  const text = world.fills[0]?.text ?? ''
  world.messages.push(user(text))
  await $.session.append(arrived(text))

  expect(flagOf(world)).toBe('ok')
  expect(await mark(ui)).toContain('✓')
})

type Finds = { find: (q: never) => Promise<{ text: string } | undefined> }

/** The icons under the size mark, from top to bottom. */
const column = async (panel: Finds): Promise<string[]> => {
  const icons: string[] = []
  for (const key of ['send', 'keep', 'done']) {
    const box = await panel.find({ type: 'Box', key: `mark-${key}` } as never)
    if (box !== undefined) {
      // its text is the icon and then its name
      icons.push(box.text.trim().slice(0, 1))
    }
  }

  return icons
}

const conflictOf = (world: World) => parseThread(world.disk.get(FILE) ?? '', THREAD.file).conflict

test('an answer whose agreement line says no puts ⚠ on the outline, a line in the panel, and ✎ and ✓ in the column', async ($, on) => {
  const world = setup(on)
  const { reportOf } = agents(on)
  await $.session.start(start)
  const ui = await $.ui.mount(outline)
  await ui.press({ key: 'pou-vrisketai' })
  const panel = await $.ui.mount(pane)
  await panel.input({ key: 'q', text: 'σωστό;' })

  await $.agent.report(reportOf(0, 'Όχι ακριβώς.\nΣΥΜΦΩΝΙΑ: όχι — δύο κομμάτια'))

  expect(world.disk.get(FILE)).toContain('conflict=yes')
  expect(conflictOf(world)).toBe('δύο κομμάτια')
  expect((await ui.find({ type: 'Button', key: 'pou-vrisketai' }))?.text).toContain('⚠')
  expect(await panel.find({ type: 'Text', text: '⚠ Τα δεδομένα διαφωνούν: δύο κομμάτια' })).toBeDefined()
  expect(await column(panel)).toEqual(['✎', '✓'])
})

test('"Close the point as is" clears the ⚠', async ($, on) => {
  const world = setup(on, [{ ...THREAD, conflict: 'x' }])
  await $.session.start(start)
  await (await $.ui.mount(outline)).press({ key: 'pou-vrisketai' })

  await (await $.ui.mount(pane)).press({ key: 'keep' })

  expect(conflictOf(world)).toBeUndefined()
})

test('"Write conclusion in main chat" with a ⚠ asks the AI for the fix', async ($, on) => {
  const world = setup(on, [{ ...THREAD, conflict: 'x' }])
  await $.session.start(start)
  await (await $.ui.mount(outline)).press({ key: 'pou-vrisketai' })

  await (await $.ui.mount(pane)).press({ key: 'send' })

  expect(world.forks.at(-1)).toContain('disagree with the point. Write in 1–2 sentences what correction is needed')
})


test('✎ with no earlier call to the model (after resume): the conclusion comes from the session model', async ($, on) => {
  const world = setup(on, [{ ...THREAD, conflict: 'x' }])
  world.noFork = true
  await $.session.start(start)
  await (await $.ui.mount(outline)).press({ key: 'pou-vrisketai' })

  await (await $.ui.mount(pane)).press({ key: 'send' })

  expect(world.completes.length).toBe(1)
  expect(world.completes[0]?.model).toBe('claude-opus-5-5')
  expect(world.completes[0]?.prompt).toContain('disagree with the point. Write in 1–2 sentences what correction is needed')
  expect(world.fills[0]?.text.startsWith('[3.1 «πού βρίσκεται…»] Θέλω πέντε επαναλήψεις.')).toBe(true)
})

const full = { ...pane, props: { ...pane.props, placement: 'full' as const } }

test('the column has only what the point needs: nothing after an explanation, ✎ and ✓ after a question or with a ⚠', async ($, on) => {
  setup(on, [{ ...THREAD, flag: 'none', turns: [THREAD.turns[0]!] }])
  const { reportOf } = agents(on)
  await $.session.start(start)
  await (await $.ui.mount(outline)).press({ key: 'pou-vrisketai' })
  const panel = await $.ui.mount(pane)
  expect(await column(panel)).toEqual([])

  await panel.input({ key: 'q', text: 'σωστό;' })
  expect(await column(panel)).toEqual(['✎', '✓'])

  await $.agent.report(reportOf(0, 'Όχι ακριβώς.\nΣΥΜΦΩΝΙΑ: όχι — δύο κομμάτια'))
  expect(await column(panel)).toEqual(['✎', '✓'])
})

test('a ⚠ from the explanation, with no question: ✎ and ✓', async ($, on) => {
  setup(on, [{ ...THREAD, flag: 'none', turns: [THREAD.turns[0]!], conflict: 'x' }])
  await $.session.start(start)
  await (await $.ui.mount(outline)).press({ key: 'pou-vrisketai' })

  expect(await column(await $.ui.mount(pane))).toEqual(['✎', '✓'])
})

test('questions and no ⚠: "Close the point as is" closes the point, writes nothing in the chat, and the next outline does not get the discussion', async ($, on) => {
  const world = setup(on)
  await $.session.start(start)
  const ui = await $.ui.mount(outline)
  await ui.press({ key: 'pou-vrisketai' })
  expect(await mark(ui)).toContain('⚑')
  const panel = await $.ui.mount(pane)

  await panel.press({ key: 'keep' })

  const t = parseThread(world.disk.get(FILE) ?? '', THREAD.file)
  expect(t.flag).toBe('ok')
  expect(t.seen).toBe(2)
  expect(world.fills).toEqual([])
  expect(await mark(ui)).toContain('✓')
  expect(await mark(ui)).not.toContain('⚑')
  expect(await column(panel)).toEqual(['✓'])
})

test('"Close the point as is", at the side and in full window: only the ✓ stays, and it says so', async ($, on) => {
  setup(on, [{ ...THREAD, conflict: 'x' }])
  await $.session.start(start)
  await (await $.ui.mount(outline)).press({ key: 'pou-vrisketai' })
  const panel = await $.ui.mount(full)

  await panel.press({ key: 'keep' })

  expect(await column(panel)).toEqual(['✓'])
  expect(await panel.find({ type: 'Text', text: ' Μένει όπως είναι ' })).toBeDefined()
  await panel.unmount()
  expect(await column(await $.ui.mount(pane))).toEqual(['✓'])
})

test('a sent point: a ✓ that says it was sent; a question brings ✎ back', async ($, on) => {
  const world = setup(on, [{ ...THREAD, flag: 'none' }])
  agents(on)
  world.messages.push(user(`[3.1 «πού βρίσκεται…»] μία φορά ανά σκηνή\nΛεπτομέρειες: ${SHOWN}`))
  await $.session.start(start)
  await (await $.ui.mount(outline)).press({ key: 'pou-vrisketai' })
  const panel = await $.ui.mount(pane)
  expect(await column(panel)).toEqual(['✓'])
  expect(await panel.find({ type: 'Text', text: ' Στάλθηκε στο κύριο chat ' })).toBeDefined()

  await panel.input({ key: 'q', text: 'και τώρα;' })

  expect(await column(panel)).toEqual(['✎', '✓'])
})
