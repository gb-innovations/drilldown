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
  forks: string[]
  noFork: boolean
  completes: { model: string; prompt: string }[]
}

const setup = (on: On, threads: PointThread[] = [THREAD]): World => {
  language(on, () => 'Greek')
  const world: World = { messages: [user('α'), assistant(RAW)], disk: new Map(), fills: [], submits: 0, forks: [], noFork: false, completes: [] }
  mock.env(on, { HOME })
  mock.clock(on, { now: NOW })
  on('session.root', () => ({ value: '/work/my-project' }))
  on('session.id', () => ({ value: 'sess-me' }))
  on('session.messages', () => ({ value: world.messages }))
  on('session.info', () => ({ value: { transcriptPath: `${HOME}/.claude/projects/-work-my-project/sess-me.jsonl` } }))
  on('command.register', () => ({ value: { command: 'drill' } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('model.fork', (_, e) => {
    world.forks.push(String(e.prompt))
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

test('«Στείλε» γεμίζει το πεδίο, δεν στέλνει', async ($, on) => {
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
  expect(parseThread(world.disk.get(FILE) ?? '', THREAD.file).flag).toBe('none')
})

test('«Στείλε» για επιλογή έχει ετικέτα [επιλογή «…»]', async ($, on) => {
  const world = setup(on, [THREAD, SELECTION])
  await $.session.start(start)
  await (await $.ui.mount(outline)).press({ key: 'epilogi-7-12' })

  await (await $.ui.mount(pane)).press({ key: 'send' })

  expect(world.fills[0]?.text.startsWith('[επιλογή «7–12′»] ')).toBe(true)
  expect(world.fills[0]?.text).toContain('/epilogi-7-12.md')
})

test('✓ όταν μήνυμα χρήστη έχει τη διαδρομή, χωρίς ✓ μετά από rewind', async ($, on) => {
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

test('αναφορά άλλου agent περνά όπως είναι', async ($, on) => {
  setup(on)
  on('agent.list', () => ({ value: [] }))
  on('agent.report', (_, e) => ({ text: `engine: ${e.text}` }))
  await $.session.start(start)

  const report = await $.agent.report({ agentId: 'other', subagentType: 'Explore', provider: { plugin: 'core', tier: 'core' }, status: 'completed', text: 'αλλού' })

  expect(report).toEqual({ text: 'engine: αλλού' })
})

test('το ✓ μένει μετά από /compact και resume, φεύγει μόνο σε rewind', async ($, on) => {
  const world = setup(on, [{ ...THREAD, flag: 'none' }])
  world.messages.push(user(`[3.1 «πού βρίσκεται…»] μία φορά ανά σκηνή\nΛεπτομέρειες: ${SHOWN}`))
  on('turn.complete', () => ({ text: '' }))
  await $.session.start(start)
  expect(parseThread(world.disk.get(FILE) ?? '', THREAD.file).sent).toBe(true)

  // μετά από /compact και resume: μόνο η σύνοψη και το outline που ξαναμπήκε
  world.messages = [user('This session is being continued from a previous conversation that ran out of context.'), assistant(RAW)]
  await $.turn.complete({ answer: '', durationMs: 1, isAborted: false, turnId: 't1', reason: 'answer' })
  const compacted = await $.ui.mount(outline)
  expect((await compacted.find({ type: 'Button', key: 'pou-vrisketai' }))?.text).toContain('✓')
  await compacted.unmount()

  // rewind χωρίς σύνοψη: το μήνυμα που στάλθηκε δεν υπάρχει πια
  world.messages = [user('α'), assistant(RAW)]
  await $.turn.complete({ answer: '', durationMs: 1, isAborted: false, turnId: 't2', reason: 'answer' })
  const rewound = await $.ui.mount(outline)
  expect((await rewound.find({ type: 'Button', key: 'pou-vrisketai' }))?.text).not.toContain('✓')
  expect(parseThread(world.disk.get(FILE) ?? '', THREAD.file).sent).toBeUndefined()
})

const conflictOf = (world: World) => parseThread(world.disk.get(FILE) ?? '', THREAD.file).conflict

test('απάντηση με ΣΥΜΦΩΝΙΑ: όχι βάζει ⚠ στο outline, γραμμή στο πάνελ και «Στείλε τη διόρθωση»', async ($, on) => {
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
  expect((await panel.find({ type: 'Button', key: 'send' }))?.text).toBe('Στείλε τη διόρθωση στο κύριο chat')
})

test('«Εντάξει» σβήνει το ⚠', async ($, on) => {
  const world = setup(on, [{ ...THREAD, conflict: 'x' }])
  await $.session.start(start)
  await (await $.ui.mount(outline)).press({ key: 'pou-vrisketai' })

  await (await $.ui.mount(pane)).press({ key: 'ok' })

  expect(conflictOf(world)).toBeUndefined()
})

test('«Στείλε τη διόρθωση» ζητά από το AI τη διόρθωση', async ($, on) => {
  const world = setup(on, [{ ...THREAD, conflict: 'x' }])
  await $.session.start(start)
  await (await $.ui.mount(outline)).press({ key: 'pou-vrisketai' })

  await (await $.ui.mount(pane)).press({ key: 'send' })

  expect(world.forks.at(-1)).toContain('διαφωνούν με το σημείο. Γράψε σε 1–2 προτάσεις ποια διόρθωση χρειάζεται')
})


test('«Στείλε» χωρίς προηγούμενη κλήση στο μοντέλο (μετά από resume): το συμπέρασμα έρχεται από το μοντέλο της συνεδρίας', async ($, on) => {
  const world = setup(on, [{ ...THREAD, conflict: 'x' }])
  world.noFork = true
  await $.session.start(start)
  await (await $.ui.mount(outline)).press({ key: 'pou-vrisketai' })

  await (await $.ui.mount(pane)).press({ key: 'send' })

  expect(world.completes.length).toBe(1)
  expect(world.completes[0]?.model).toBe('claude-opus-5-5')
  expect(world.completes[0]?.prompt).toContain('διαφωνούν με το σημείο. Γράψε σε 1–2 προτάσεις ποια διόρθωση χρειάζεται')
  expect(world.fills[0]?.text.startsWith('[3.1 «πού βρίσκεται…»] Θέλω πέντε επαναλήψεις.')).toBe(true)
})
