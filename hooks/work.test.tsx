import { expect, mock, test, type Engine, type MockClock } from 'claude-code/testing'
import type { AgentInfo, On, SessionMessage } from 'claude-code'

import type { PointThread } from '../types'
import { FACTS, FACTS_EN } from './facts'
import { textRows } from './footer'
import { formatThread, parseThread } from './storage'
import { agents, assistant, HOME, language, memoryFs, NOW, PROJECT, registered, user } from './testkit'

const FOLDER = '2026-11-29-kanei-syggrafeas-34'
const DIR = `${PROJECT}/${FOLDER}`
const FILE = `${DIR}/3.1-pou-vrisketai.md`

const RAW = [
  `<!--dd:outline folder=${FOLDER} v=1-->`,
  '**Τι κάνει ο συγγραφέας (~34′)**',
  '',
  '1. Διαβάζει τις οδηγίες (~1′) <!--dd:odigies-->',
  '3. Μετρά κάθε στοιχείο (~21,5′) <!--dd:metra-->',
  '   - πού βρίσκεται και πόσο μεγάλο είναι <!--dd:pou-vrisketai-->',
].join('\n')

const EXPLAINED: PointThread = {
  id: 'pou-vrisketai',
  path: '3.1',
  label: 'πού βρίσκεται και πόσο μεγάλο είναι',
  crumb: 'Μετρά κάθε στοιχείο (~21,5′) › πού βρίσκεται και πόσο μεγάλο είναι',
  file: '3.1-pou-vrisketai.md',
  turns: [{ who: 'ai', kind: 'explain', checked: true, text: 'Μετρά τη θέση σε κάθε frame.' }],
  flag: 'none',
}

type World = { messages: SessionMessage[]; disk: Map<string, string>; forks: number; toasts: string[]; fills: number; clock: MockClock; titles: string[]; filled: string[]; placements: (string | undefined)[] }

const setup = (on: On, files: Record<string, string> = {}, opts: { register?: boolean; lang?: () => string } = {}) => {
  language(on, opts.lang ?? (() => 'Greek'))
  const clock = mock.clock(on, { now: NOW })
  const world: World = { messages: [user('α'), assistant(RAW)], disk: new Map(), forks: 0, toasts: [], fills: 0, clock, titles: [], filled: [], placements: [] }
  mock.env(on, { HOME })
  on('session.root', () => ({ value: '/work/my-project' }))
  on('session.id', () => ({ value: 'sess-me' }))
  on('session.messages', () => ({ value: world.messages }))
  on('session.info', () => ({ value: { transcriptPath: `${HOME}/.claude/projects/x/sess-me.jsonl` } }))
  on('command.register', () => ({ value: { command: 'drill' } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('ui.open', (_, e) => {
    world.titles.push(String((e as unknown as { title?: unknown }).title ?? ''))
    world.placements.push((e as unknown as { placement?: string }).placement)

    return { value: { isPlaced: true } }
  })
  on('ui.close', () => ({ value: undefined }))
  on('ui.toast', (_, e) => {
    world.toasts.push(String((e as unknown as { text?: unknown }).text ?? ''))

    return { value: undefined }
  })
  on('model.fork', () => {
    world.forks += 1

    return { value: { isAnswered: true as const, text: 'Κατέληξα.', usage: { input_tokens: 1, output_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } } }
  })
  on('prompt.fill', (_, e) => {
    world.fills += 1
    world.filled.push(e.text)

    return { isFilled: true, text: e.text, cursor: e.text.length }
  })
  if (opts.register !== false) {
    registered(on)
  }
  world.disk = memoryFs(on, { [`${DIR}/outline.md`]: '# Τι κάνει ο συγγραφέας\n', ...files })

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
const threadOn = (world: World) => parseThread(world.disk.get(FILE) ?? '', EXPLAINED.file)

test('click: one drilldown:verifier agent, no model.fork; while it waits, "Searching and checking"; the report becomes an explanation from the data', async ($, on) => {
  const world = setup(on)
  const { spawns, reportOf } = agents(on)
  await $.session.start(start)
  const ui = await $.ui.mount(outline)

  await ui.press({ key: 'pou-vrisketai' })
  const panel = await $.ui.mount(pane)

  expect(spawns.length).toBe(1)
  expect(spawns[0]?.subagentType).toBe('drilldown:verifier')
  expect(spawns[0]?.isBackground).toBe(true)
  expect(spawns[0]?.description.startsWith('drilldown: εξήγηση για')).toBe(true)
  expect(spawns[0]?.prompt).toContain('✓ if confirmed')
  expect(world.forks).toBe(0)
  expect((await panel.find({ type: 'Text', in: 'meter' }))?.text).toBe('Ψάχνω και ελέγχω · 0:00 · 0 tokens · 0 χρήσεις εργαλείων')

  expect(await $.agent.report(reportOf(0, 'Εξήγηση.\nΣΥΜΦΩΝΙΑ: ναι'))).toEqual({ consumed: 'drilldown' })
  expect(world.disk.get(FILE)).toContain('### AI · εξήγηση από τα δεδομένα')
  expect((await ui.find({ type: 'Button', key: 'pou-vrisketai' }))?.text).toContain('◆1')
  expect((await panel.find({ type: 'Button', key: 'label-0' }))?.text).toBe('▾ Εξήγηση (από τα δεδομένα)')
})

test('with the type not registered, the agent is general-purpose', async ($, on) => {
  setup(on, {}, { register: false })
  const { spawns } = agents(on)
  await $.session.start(start)

  await (await $.ui.mount(outline)).press({ key: 'pou-vrisketai' })

  expect(spawns[0]?.subagentType).toBe('general-purpose')
})

test('double click: one agent; a point with an explanation opens without an agent', async ($, on) => {
  setup(on, { [`${DIR}/1-odigies.md`]: formatThread({ ...EXPLAINED, id: 'odigies', path: '1', file: '1-odigies.md' }) })
  const { spawns } = agents(on)
  await $.session.start(start)
  const ui = await $.ui.mount(outline)

  await Promise.all([ui.press({ key: 'pou-vrisketai' }), ui.press({ key: 'pou-vrisketai' })])
  await ui.press({ key: 'odigies' })

  expect(spawns.length).toBe(1)
})

test('explanation that stopped or came back empty: no message, red line, a new click starts again', async ($, on) => {
  const world = setup(on)
  const { spawns, reportOf } = agents(on)
  await $.session.start(start)
  const ui = await $.ui.mount(outline)
  await ui.press({ key: 'pou-vrisketai' })
  const panel = await $.ui.mount(pane)

  await $.agent.report(reportOf(0, 'μισή', 'stopped'))
  expect(await panel.find({ type: 'Text', text: /^Δεν βγήκε εξήγηση: .*Ξαναπάτα το σημείο\./ })).toBeDefined()
  expect(world.disk.get(FILE) ?? '').not.toContain('### AI')

  await ui.press({ key: 'pou-vrisketai' })
  await $.agent.report(reportOf(1, '   '))
  expect(world.disk.get(FILE) ?? '').not.toContain('### AI')

  await ui.press({ key: 'pou-vrisketai' })
  expect(spawns.length).toBe(3)
})

test('point with no explanation but with a question: the click starts an explanation', async ($, on) => {
  setup(on, { [FILE]: formatThread({ ...EXPLAINED, turns: [{ who: 'user', text: 'γιατί;' }], flag: 'draft' }) })
  const { spawns } = agents(on)
  await $.session.start(start)

  await (await $.ui.mount(outline)).press({ key: 'pou-vrisketai' })

  expect(spawns[0]?.description.startsWith('drilldown: εξήγηση για')).toBe(true)
})

test('question: ⚑, an answer agent with the question, answer from the data', async ($, on) => {
  const world = setup(on, { [FILE]: formatThread(EXPLAINED) })
  const { spawns, reportOf } = agents(on)
  await $.session.start(start)
  const ui = await $.ui.mount(outline)
  await ui.press({ key: 'pou-vrisketai' })
  const panel = await $.ui.mount(pane)

  await panel.input({ key: 'q', text: 'γιατί τόσο;' })
  expect(spawns.length).toBe(1)
  expect(spawns[0]?.description.startsWith('drilldown: απάντηση για')).toBe(true)
  expect(spawns[0]?.prompt).toContain('«γιατί τόσο;»')
  expect((await ui.find({ type: 'Button', key: 'pou-vrisketai' }))?.text).toContain('⚑')

  await $.agent.report(reportOf(0, 'Επειδή.\nΣΥΜΦΩΝΙΑ: ναι'))
  expect(world.disk.get(FILE)).toContain('### AI · απάντηση από τα δεδομένα')
  expect((await panel.find({ type: 'Button', key: 'label-2' }))?.text).toBe('▾ Εσύ')
  expect(await panel.find({ type: 'Text', text: 'Απάντηση (από τα δεδομένα)' })).toBeDefined()
})

test('two Enters at once: one question is written, one agent', async ($, on) => {
  const world = setup(on, { [FILE]: formatThread(EXPLAINED) })
  const { spawns } = agents(on)
  await $.session.start(start)
  await (await $.ui.mount(outline)).press({ key: 'pou-vrisketai' })
  const panel = await $.ui.mount(pane)

  await Promise.all([panel.input({ key: 'q', text: 'πρώτη;' }), panel.input({ key: 'q', text: 'δεύτερη;' })])

  expect(spawns.length).toBe(1)
  expect(threadOn(world).turns.filter(t => t.who === 'user').length).toBe(1)
  expect(world.toasts).toContain('Περίμενε πρώτα την απάντηση.')
})

/** The text the panel's question field is drawn with. */
const fieldOf = async (panel: { find: (q: { type: string; key: string }) => Promise<{ props: Record<string, unknown> } | undefined> }) =>
  (await panel.find({ type: 'Input', key: 'q' }))?.props.value

/** A point whose explanation is still being checked, the panel open on it, and a question refused meanwhile. */
const refusedWhileChecking = async ($: Engine, on: On) => {
  const world = setup(on)
  const team = agents(on)
  await $.session.start(start)
  const ui = await $.ui.mount(outline)
  await ui.press({ key: 'pou-vrisketai' })
  const panel = await $.ui.mount(pane)
  await panel.input({ key: 'q', text: 'γιατί;' })

  return { world, team, ui, panel }
}

test('a question while a check runs stays in the field', async ($, on) => {
  const { world, team, panel } = await refusedWhileChecking($, on)

  expect(world.toasts).toContain('Περίμενε πρώτα την απάντηση.')
  expect(await fieldOf(panel)).toBe('γιατί;')
  expect(team.spawns.length).toBe(1)
  expect(world.disk.get(FILE) ?? '').not.toContain('γιατί;')
})

test('Enter again on the same refused text: the field empties, then the text comes back', async ($, on) => {
  const { world, panel } = await refusedWhileChecking($, on)

  await panel.input({ key: 'q', text: 'γιατί;' })
  expect(await fieldOf(panel)).toBe('')

  await world.clock.advance(100)
  expect(await fieldOf(panel)).toBe('γιατί;')
})

test('two checks already run: the question stays in the field', async ($, on) => {
  const world = setup(on)
  const { spawns } = agents(on)
  await $.session.start(start)
  const ui = await $.ui.mount(outline)
  await ui.press({ key: 'odigies' })
  await ui.press({ key: 'metra' })
  await ui.press({ key: 'pou-vrisketai' })
  const panel = await $.ui.mount(pane)

  await panel.input({ key: 'q', text: 'γιατί;' })

  expect(await fieldOf(panel)).toBe('γιατί;')
  expect(world.toasts).toContain('Τρέχουν ήδη δύο έλεγχοι· περίμενε να τελειώσει ένας.')
  expect(spawns.length).toBe(2)
  expect(world.disk.get(FILE) ?? '').not.toContain('γιατί;')
})

test('terminal: \\ + Enter types a new line and asks nothing; the next Enter sends all the lines', async ($, on) => {
  setup(on, { [FILE]: formatThread(EXPLAINED) })
  const team = agents(on)
  await $.session.start(start)
  await (await $.ui.mount(outline)).press({ key: 'pou-vrisketai' })
  const panel = await $.ui.mount(pane)

  await panel.input({ key: 'q', text: 'πρώτη\\' })
  expect((await panel.find({ type: 'Input', key: 'q' }))?.props.value).toBe('πρώτη\n')
  expect(team.spawns.length).toBe(0)

  await panel.input({ key: 'q', text: 'πρώτη\nδεύτερη' })
  expect(team.spawns.length).toBe(1)
  expect((await panel.find({ type: 'Input', key: 'q' }))?.props.value).toBe('')
})

test('two Enters at once: the refused one stays in the field', async ($, on) => {
  const world = setup(on, { [FILE]: formatThread(EXPLAINED) })
  agents(on)
  await $.session.start(start)
  await (await $.ui.mount(outline)).press({ key: 'pou-vrisketai' })
  const panel = await $.ui.mount(pane)

  await Promise.all([panel.input({ key: 'q', text: 'πρώτη;' }), panel.input({ key: 'q', text: 'δεύτερη;' })])

  const sent = threadOn(world).turns.filter(t => t.who === 'user')
  expect(sent.length).toBe(1)
  expect(await fieldOf(panel)).toBe(sent[0]?.text === 'πρώτη;' ? 'δεύτερη;' : 'πρώτη;')
})

test('the kept question belongs to its point and goes once it is sent', async ($, on) => {
  const { team, ui, panel } = await refusedWhileChecking($, on)

  await ui.press({ key: 'metra' })
  expect(await fieldOf(panel)).toBe('')
  await ui.press({ key: 'pou-vrisketai' })
  expect(await fieldOf(panel)).toBe('γιατί;')

  await $.agent.report(team.reportOf(0, 'Εξήγηση.\nΣΥΜΦΩΝΙΑ: ναι'))
  await panel.input({ key: 'q', text: 'γιατί;' })
  expect(team.spawns.some(s => s.description.startsWith('drilldown: απάντηση για'))).toBe(true)
  expect(await fieldOf(panel)).toBe('')

  await ui.press({ key: 'metra' })
  await ui.press({ key: 'pou-vrisketai' })
  expect(await fieldOf(panel)).toBe('')
})

test('a newer Enter cancels a waiting write-back', async ($, on) => {
  const { world, team, panel } = await refusedWhileChecking($, on)
  await panel.input({ key: 'q', text: 'γιατί;' })

  await $.agent.report(team.reportOf(0, 'Εξήγηση.\nΣΥΜΦΩΝΙΑ: ναι'))
  await panel.input({ key: 'q', text: 'δεύτερη;' })
  await world.clock.advance(100)

  expect(await fieldOf(panel)).toBe('')
})

test('an empty Enter drops the kept question', async ($, on) => {
  const { ui, panel } = await refusedWhileChecking($, on)

  await panel.input({ key: 'q', text: '' })
  expect(await fieldOf(panel)).toBe('')

  await ui.press({ key: 'metra' })
  await ui.press({ key: 'pou-vrisketai' })
  expect(await fieldOf(panel)).toBe('')
})

test('✎ while a check is running: toast, the ⚑ stays', async ($, on) => {
  const world = setup(on, { [FILE]: formatThread(EXPLAINED) })
  agents(on)
  await $.session.start(start)
  await (await $.ui.mount(outline)).press({ key: 'pou-vrisketai' })
  const panel = await $.ui.mount(pane)
  await panel.input({ key: 'q', text: 'γιατί;' })

  await panel.press({ key: 'send' })

  expect(world.toasts).toContain('Περίμενε πρώτα την απάντηση.')
  expect(world.fills).toBe(0)
  expect(threadOn(world).flag).toBe('draft')
})

test('third agent: toast and red line', async ($, on) => {
  const world = setup(on)
  const { spawns } = agents(on)
  await $.session.start(start)
  const ui = await $.ui.mount(outline)

  await ui.press({ key: 'odigies' })
  await ui.press({ key: 'metra' })
  await ui.press({ key: 'pou-vrisketai' })

  expect(spawns.length).toBe(2)
  expect(world.toasts).toContain('Τρέχουν ήδη δύο έλεγχοι· περίμενε να τελειώσει ένας.')
  expect(await (await $.ui.mount(pane)).find({ type: 'Text', text: /Τρέχουν ήδη δύο έλεγχοι/ })).toBeDefined()
})

test('spawn denied: red line with the reason', async ($, on) => {
  setup(on)
  on('agent.spawn', () => ({ deny: 'όχι τώρα' }))
  await $.session.start(start)

  await (await $.ui.mount(outline)).press({ key: 'pou-vrisketai' })

  expect(await (await $.ui.mount(pane)).find({ type: 'Text', text: /^Δεν βγήκε εξήγηση: όχι τώρα/ })).toBeDefined()
})

test('closing the panel does not stop the work: the report is written', async ($, on) => {
  const world = setup(on)
  const { reportOf } = agents(on)
  await $.session.start(start)
  await (await $.ui.mount(outline)).press({ key: 'pou-vrisketai' })
  await (await $.ui.mount(onDesktop)).press({ key: 'close' })

  await $.agent.report(reportOf(0, 'Εξήγηση.\nΣΥΜΦΩΝΙΑ: ναι'))

  expect(world.disk.get(FILE)).toContain('### AI · εξήγηση από τα δεδομένα')
})

test('there are no "Search" and "Check" buttons any more; old messages show their titles', async ($, on) => {
  const old: PointThread = {
    ...EXPLAINED,
    turns: [
      { who: 'ai', kind: 'explain', text: 'παλιά εξήγηση' },
      { who: 'ai', kind: 'search', text: 'ψάξιμο' },
      { who: 'ai', kind: 'check', text: 'έλεγχος' },
    ],
  }
  setup(on, { [FILE]: formatThread(old) })
  agents(on)
  await $.session.start(start)
  await (await $.ui.mount(outline)).press({ key: 'pou-vrisketai' })
  const panel = await $.ui.mount(pane)

  expect(await panel.find({ type: 'Button', key: 'search' })).toBeUndefined()
  expect(await panel.find({ type: 'Button', key: 'check' })).toBeUndefined()
  const lines = await Promise.all(['label-0', 'label-1', 'label-2'].map(async key => (await panel.find({ type: 'Button', key }))?.text))
  expect(lines).toEqual(['▸ Εξήγηση: παλιά εξήγηση', '▸ Ψάξιμο στα δεδομένα: ψάξιμο', '▸ Έλεγχος: έλεγχος'])
})

test('explanation with AGREEMENT: no sets ⚠; an answer with yes clears it; stopped does not change it', async ($, on) => {
  const world = setup(on)
  const { reportOf } = agents(on)
  await $.session.start(start)
  await (await $.ui.mount(outline)).press({ key: 'pou-vrisketai' })
  const panel = await $.ui.mount(pane)

  await $.agent.report(reportOf(0, 'Εξήγηση.\nΣΥΜΦΩΝΙΑ: όχι — δύο κομμάτια'))
  expect(threadOn(world).conflict).toBe('δύο κομμάτια')
  await panel.input({ key: 'q', text: 'σίγουρα;' })
  await $.agent.report(reportOf(1, 'ΣΥΜΦΩΝΙΑ: ναι', 'stopped'))
  expect(threadOn(world).conflict).toBe('δύο κομμάτια')
  await panel.input({ key: 'q', text: 'ξανά;' })
  await $.agent.report(reportOf(2, 'Ναι.\nΣΥΜΦΩΝΙΑ: ναι'))
  expect(threadOn(world).conflict).toBeUndefined()
})

test('report from a 0.3.0 agent goes to its point, not to the main chat', async ($, on) => {
  const world = setup(on, { [FILE]: formatThread(EXPLAINED) })
  on('agent.list', () => ({
    value: [{ id: 'old-1', description: 'drilldown: ψάξιμο για «πού βρίσκεται…» [pou-vrisketai]', type: 'Explore', status: 'running', kind: 'local_agent' } as unknown as AgentInfo],
  }))
  on('agent.report', (_, e) => ({ text: e.text }))
  await $.session.start(start)

  const r = await $.agent.report({ agentId: 'old-1', subagentType: 'Explore', provider: { plugin: 'core', tier: 'core' }, status: 'completed', text: 'Βρήκα.' })

  expect(r).toEqual({ consumed: 'drilldown' })
  expect(world.disk.get(FILE)).toContain('### AI · ψάξιμο\nΒρήκα.')
})

test('report for a point that left the outline: it is consumed', async ($, on) => {
  const world = setup(on)
  const { reportOf } = agents(on)
  await $.session.start(start)
  await (await $.ui.mount(outline)).press({ key: 'pou-vrisketai' })
  world.messages = [user('α')]

  expect(await $.agent.report(reportOf(0, 'Εξήγηση.'))).toEqual({ consumed: 'drilldown' })
})

test('report without the AGREEMENT line (cut off or not delivered): no message, red line, a new click starts again', async ($, on) => {
  const world = setup(on)
  const { spawns, reportOf } = agents(on)
  await $.session.start(start)
  const ui = await $.ui.mount(outline)
  await ui.press({ key: 'pou-vrisketai' })
  const panel = await $.ui.mount(pane)

  expect(await $.agent.report(reportOf(0, 'Μετρά τη θέση και το μέγεθος, και μετά'))).toEqual({ consumed: 'drilldown' })

  expect(world.disk.get(FILE) ?? '').not.toContain('### AI')
  expect(await panel.find({ type: 'Text', text: /^Δεν βγήκε εξήγηση: .*ΣΥΜΦΩΝΙΑ.*Ξαναπάτα το σημείο\./ })).toBeDefined()
  await ui.press({ key: 'pou-vrisketai' })
  expect(spawns.length).toBe(2)
})

test('an agent that ended without a report holds neither the point nor a slot: a new click starts again', async ($, on) => {
  setup(on)
  const { spawns, end } = agents(on)
  await $.session.start(start)
  const ui = await $.ui.mount(outline)
  await ui.press({ key: 'odigies' })
  await ui.press({ key: 'metra' })
  end(0)
  end(1)

  await ui.press({ key: 'odigies' })
  await ui.press({ key: 'pou-vrisketai' })

  expect(spawns.length).toBe(4)
})

test('a report from our own agent that came after its job was forgotten is written to the point, not to the main chat', async ($, on) => {
  const world = setup(on)
  const { reportOf, end } = agents(on)
  await $.session.start(start)
  const ui = await $.ui.mount(outline)
  await ui.press({ key: 'pou-vrisketai' })
  end(0)
  await ui.press({ key: 'odigies' })

  expect(await $.agent.report(reportOf(0, 'Εξήγηση.\nΣΥΜΦΩΝΙΑ: ναι'))).toEqual({ consumed: 'drilldown' })
  expect(world.disk.get(FILE)).toContain('### AI · εξήγηση από τα δεδομένα')
})

const fact = (i: number): string => FACTS[i] ?? ''

test('while waiting: a fact about Rome under "Searching and checking"; it goes away with the report', async ($, on) => {
  setup(on)
  mock.store(on)
  const { reportOf } = agents(on)
  await $.session.start(start)
  const ui = await $.ui.mount(outline)

  await ui.press({ key: 'pou-vrisketai' })
  const panel = await $.ui.mount(pane)

  expect(await panel.find({ type: 'Text', text: 'Όσο περιμένεις, ένα fact για την αρχαία Ρώμη:' })).toBeDefined()
  expect(await panel.find({ type: 'Text', text: fact(0) })).toBeDefined()

  await $.agent.report(reportOf(0, 'Εξήγηση.\nΣΥΜΦΩΝΙΑ: ναι'))
  expect(await panel.find({ type: 'Text', text: fact(0) })).toBeUndefined()
  expect(await panel.find({ type: 'Text', text: 'Όσο περιμένεις, ένα fact για την αρχαία Ρώμη:' })).toBeUndefined()
})

test('the next wait shows the next fact; after the 50th, the 1st again', async ($, on) => {
  setup(on)
  mock.store(on, { factNext: 49 })
  agents(on)
  await $.session.start(start)
  const ui = await $.ui.mount(outline)

  await ui.press({ key: 'pou-vrisketai' })
  const panel = await $.ui.mount(pane)
  expect(await panel.find({ type: 'Text', text: fact(49) })).toBeDefined()

  await ui.press({ key: 'metra' })
  expect(await panel.find({ type: 'Text', text: fact(0) })).toBeDefined()
  expect(await panel.find({ type: 'Text', text: fact(49) })).toBeUndefined()
})

test('without store: the wait starts normally, with the 1st fact', async ($, on) => {
  setup(on)
  const { spawns } = agents(on)
  await $.session.start(start)
  const ui = await $.ui.mount(outline)

  await ui.press({ key: 'pou-vrisketai' })
  const panel = await $.ui.mount(pane)

  expect(spawns.length).toBe(1)
  expect(await panel.find({ type: 'Text', text: fact(0) })).toBeDefined()
})

test('invalid position in the store: the 1st fact, and the next wait the 2nd', async ($, on) => {
  setup(on)
  mock.store(on, { factNext: -3 })
  agents(on)
  await $.session.start(start)
  const ui = await $.ui.mount(outline)

  await ui.press({ key: 'pou-vrisketai' })
  const panel = await $.ui.mount(pane)

  expect(await panel.find({ type: 'Text', text: fact(0) })).toBeDefined()

  await ui.press({ key: 'metra' })
  expect(await panel.find({ type: 'Text', text: fact(1) })).toBeDefined()
})

/** The desktop app keeps its own "Expand" and "Close" buttons; in the terminal the ✕ closes. */
const onDesktop = { ...pane, surface: 'desktop' as const }

const paneAt = (offset: number, bodyRows: number, bodyColumns: number, placement: 'dock' | 'inline' | 'full' = 'dock') => ({
  ...pane,
  props: { ...pane.props, bodyColumns, placement, scroll: { offset, bodyRows } },
})

test('at the side: the field on the last visible lines, a blank of equal height at the end', async ($, on) => {
  setup(on, { [FILE]: formatThread(EXPLAINED) })
  agents(on)
  await $.session.start(start)
  const ui = await $.ui.mount(outline)
  await ui.press({ key: 'pou-vrisketai' })
  const panel = await $.ui.mount(paneAt(7, 20, 60))

  // it hangs from the last visible line and grows upwards; what it hangs from has no height, so it takes no clicks
  const dock = await panel.find({ type: 'Box', key: 'dock' })
  expect(dock?.props.position).toBe('absolute')
  expect(dock?.props.top).toBe(27)
  expect(dock?.props.height).toBe(0)
  const footer = await panel.find({ type: 'Box', key: 'footer' })
  expect(footer?.props.position).toBe('absolute')
  expect(footer?.props.bottom).toBe(0)
  expect(footer?.props.height).toBeUndefined()
  // divider 1 + field 1
  expect((await panel.find({ type: 'Box', key: 'room' }))?.props.height).toBe(2)
  expect((await panel.find({ type: 'Box', key: 'blank' }))?.children.length).toBe(20)
  // the tests' `in` searches only inside a Client; here the field is in the children of the bottom part
  const inside = JSON.stringify(footer?.children)
  expect(inside).toContain('"key":"q"')
  expect(await panel.find({ type: 'Box', key: 'buttons' })).toBeUndefined()
})

test('at the side and in full window: the field has no fixed height, so it grows with the text and Claude Code writes only "⏎ ask" next to it', async ($, on) => {
  setup(on, { [FILE]: formatThread(EXPLAINED) })
  agents(on)
  await $.session.start(start)
  await (await $.ui.mount(outline)).press({ key: 'pou-vrisketai' })

  for (const placement of ['dock', 'full'] as const) {
    const panel = await $.ui.mount(paneAt(7, 20, 60, placement))
    expect((await panel.find({ type: 'Input', key: 'q' }))?.props.rows).toBeUndefined()
    await panel.unmount()
  }
})

test('panel above the chat input field: the field at the end as before, no buttons', async ($, on) => {
  setup(on, { [FILE]: formatThread(EXPLAINED) })
  agents(on)
  await $.session.start(start)
  const ui = await $.ui.mount(outline)
  await ui.press({ key: 'pou-vrisketai' })
  const panel = await $.ui.mount(paneAt(0, 20, 60, 'inline'))

  expect(await panel.find({ type: 'Box', key: 'footer' })).toBeUndefined()
  expect(await panel.find({ type: 'Input', key: 'q' })).toBeDefined()
  expect((await panel.find({ type: 'Input', key: 'q' }))?.props.rows).toBeUndefined()
  expect((await panel.find({ type: 'Box', key: 'room' }))?.props.height).toBe(0)
  expect(await panel.find({ type: 'Box', key: 'buttons' })).toBeUndefined()
})

test('the line of each item has the key label-<i> (the panel scrolls there when a new message arrives)', async ($, on) => {
  setup(on, { [FILE]: formatThread(EXPLAINED) })
  agents(on)
  await $.session.start(start)
  await (await $.ui.mount(outline)).press({ key: 'pou-vrisketai' })
  const panel = await $.ui.mount(pane)

  expect((await panel.find({ type: 'Button', key: 'label-0' }))?.text.startsWith('▸ Εξήγηση:')).toBe(true)
})

test('desktop app: field and buttons at the end as before, even at the side', async ($, on) => {
  setup(on, { [FILE]: formatThread(EXPLAINED) })
  agents(on)
  await $.session.start(start)
  await (await $.ui.mount(outline)).press({ key: 'pou-vrisketai' })
  const panel = await $.ui.mount({ ...paneAt(0, 20, 60), surface: 'desktop' as const })

  expect(await panel.find({ type: 'Box', key: 'footer' })).toBeUndefined()
  expect((await panel.find({ type: 'Input', key: 'q' }))?.props.rows).toBeUndefined()
})

test('text shorter than the window position: the panel reaches the bottom, the bottom part stays inside', async ($, on) => {
  setup(on, { [FILE]: formatThread(EXPLAINED) })
  agents(on)
  await $.session.start(start)
  await (await $.ui.mount(outline)).press({ key: 'pou-vrisketai' })
  const panel = await $.ui.mount(paneAt(40, 20, 60))

  expect((await panel.find({ type: 'Box', key: 'body' }))?.props.minHeight).toBe(60)
  expect((await panel.find({ type: 'Box', key: 'dock' }))?.props.top).toBe(60)
})

const LONG = 'Σύνοψη: μετρά μία φορά. Και άλλα.\n\n## Πώς\nσε κάθε frame\n\n## Αριθμοί\n21,5′\nΣΥΜΦΩΝΙΑ: ναι'
const asked: PointThread = {
  ...EXPLAINED,
  turns: [{ ...EXPLAINED.turns[0]!, text: LONG }, { who: 'user', text: 'γιατί;' }, { who: 'ai', kind: 'answer', checked: true, text: 'Επειδή αλλάζει. Τέλος.' }],
}
const textOf = async (panel: { find: (q: never) => Promise<{ text: string } | undefined> }, key: string) =>
  (await panel.find({ type: 'Button', key } as never))?.text
const shows = async (panel: { findAll: (q: never) => Promise<{ text: string }[]> }, text: string) =>
  [...(await panel.findAll({ type: 'Text' } as never)), ...(await panel.findAll({ type: 'Markdown' } as never))].some(x => x.text.includes(text))

test('opening a point: each item closed on one line with its first sentence', async ($, on) => {
  setup(on, { [FILE]: formatThread(asked) })
  agents(on)
  await $.session.start(start)
  await (await $.ui.mount(outline)).press({ key: 'pou-vrisketai' })
  const panel = await $.ui.mount(pane)

  expect(await textOf(panel, 'label-0')).toBe('▸ Εξήγηση: μετρά μία φορά.')
  expect((await textOf(panel, 'label-2'))?.startsWith('▸ Εσύ: γιατί;')).toBe(true)
  expect(await shows(panel, 'Επειδή αλλάζει.')).toBe(true)
  expect(await shows(panel, 'σε κάθε frame')).toBe(false)
})

test('click: opens with the sections closed; click on a section: it opens; the AGREEMENT shows', async ($, on) => {
  setup(on, { [FILE]: formatThread(asked) })
  agents(on)
  await $.session.start(start)
  await (await $.ui.mount(outline)).press({ key: 'pou-vrisketai' })
  const panel = await $.ui.mount(pane)

  await panel.press({ key: 'label-0' })
  expect((await textOf(panel, 'label-0'))?.startsWith('▾')).toBe(true)
  expect(await textOf(panel, 'sec-0-0')).toBe('▸ Πώς')
  expect(await textOf(panel, 'sec-0-1')).toBe('▸ Αριθμοί')
  expect(await shows(panel, '✓ Τα δεδομένα συμφωνούν με το σημείο')).toBe(true)
  expect(await shows(panel, 'ΣΥΜΦΩΝΙΑ: ναι')).toBe(false)
  expect(await shows(panel, 'σε κάθε frame')).toBe(false)

  await panel.press({ key: 'sec-0-0' })
  expect(await shows(panel, 'σε κάθε frame')).toBe(true)

  await panel.press({ key: 'label-0' })
  expect((await textOf(panel, 'label-0'))?.startsWith('▸')).toBe(true)
})

test('new answer: opens by itself; opening the point again: all closed', async ($, on) => {
  setup(on, { [FILE]: formatThread(EXPLAINED) })
  const { reportOf } = agents(on)
  await $.session.start(start)
  const ui = await $.ui.mount(outline)
  await ui.press({ key: 'pou-vrisketai' })
  const panel = await $.ui.mount(pane)
  await panel.input({ key: 'q', text: 'γιατί;' })

  await $.agent.report(reportOf(0, 'Επειδή.\nΣΥΜΦΩΝΙΑ: ναι'))
  expect((await textOf(panel, 'label-2'))?.startsWith('▾')).toBe(true)

  await ui.press({ key: 'pou-vrisketai' })
  expect((await textOf(panel, 'label-2'))?.startsWith('▸')).toBe(true)
})


const MARKED = 'Σύνοψη: μετρά μία φορά. ✓\n\n## Σύγκριση με το σημείο\nσυμφωνεί ✓\n\n## Αριθμοί\n21,5′ ✗ λάθος: 22′\nτο 3 ○ δεν βρέθηκε\n\n## Πηγές\n- 21,5′: data.json\nΣΥΜΦΩΝΙΑ: ναι'
const marked: PointThread = {
  ...EXPLAINED,
  turns: [
    { ...EXPLAINED.turns[0]!, text: MARKED },
    { who: 'user', text: 'γιατί;' },
    { who: 'ai', kind: 'answer', checked: true, text: 'Επειδή αλλάζει. ○ δεν βρέθηκε\nΣΥΜΦΩΝΙΑ: όχι — δύο μέρη' },
  ],
}
const openWith = async ($: Engine, on: On, t: PointThread, at = pane as typeof pane | ReturnType<typeof paneAt>) => {
  const world = setup(on, { [FILE]: formatThread(t) })
  const { spawns } = agents(on)
  await $.session.start(start)
  await (await $.ui.mount(outline)).press({ key: 'pou-vrisketai' })

  return { world, spawns, panel: await $.ui.mount(at) }
}

test('counts: on the line of the closed message, under a closed question, in the section title', async ($, on) => {
  const { panel } = await openWith($, on, marked)

  expect(await textOf(panel, 'label-0')).toBe('▸ Εξήγηση · 1 λάθος, 1 δεν βρέθηκε: μετρά μία φορά.')
  expect(await shows(panel, '  1 δεν βρέθηκε · Επειδή αλλάζει.')).toBe(true)

  await panel.press({ key: 'label-0' })
  expect(await textOf(panel, 'sec-0-0')).toBe('▸ Σύγκριση με το σημείο')
  expect(await textOf(panel, 'sec-0-1')).toBe('▸ Αριθμοί · 1 λάθος, 1 δεν βρέθηκε')
  expect(await textOf(panel, 'sec-0-2')).toBe('▸ Πηγές')
})

test('open message: only the label; the verdict as a phrase, not the AGREEMENT', async ($, on) => {
  const { panel } = await openWith($, on, marked)

  await panel.press({ key: 'label-0' })
  expect(await textOf(panel, 'label-0')).toBe('▾ Εξήγηση (από τα δεδομένα)')
  const agrees = await panel.find({ type: 'Text', text: '✓ Τα δεδομένα συμφωνούν με το σημείο' })
  expect(agrees).toBeDefined()
  expect(agrees?.props.dimColor).toBe(true)
  expect(await shows(panel, 'ΣΥΜΦΩΝΙΑ')).toBe(false)

  await panel.press({ key: 'label-2' })
  expect(await textOf(panel, 'label-2')).toBe('▾ Εσύ')
  expect((await panel.findAll({ type: 'Text' } as never)).filter(x => (x as { text: string }).text.includes('γιατί;')).length).toBe(1)
  const disagrees = await panel.find({ type: 'Text', text: '✗ Τα δεδομένα διαφωνούν: δύο μέρη' })
  expect(disagrees).toBeDefined()
  expect(disagrees?.props.color).toBe('warning')
})

test('the Sources and the AGREEMENT line do not count: neither in their title nor in the total', async ($, on) => {
  const sourced =
    'Σύνοψη: μετρά μία φορά. ✓\n\n## Σύγκριση με το σημείο\n21,5′ ✗ λάθος: 22′\n\n## ΠΗΓΕΣ\n- ✗ λάθος: 22′ — data.json\n- ○ Δεν χρειάστηκε διαδίκτυο.\nΣΥΜΦΩΝΙΑ: όχι — ✗ 22′ αντί για 21,5′'
  const { panel } = await openWith($, on, { ...EXPLAINED, turns: [{ ...EXPLAINED.turns[0]!, text: sourced }] })

  expect(await textOf(panel, 'label-0')).toBe('▸ Εξήγηση · 1 λάθος: μετρά μία φορά.')
  await panel.press({ key: 'label-0' })
  expect(await textOf(panel, 'sec-0-0')).toBe('▸ Σύγκριση με το σημείο · 1 λάθος')
  expect(await textOf(panel, 'sec-0-1')).toBe('▸ ΠΗΓΕΣ')
})

test('open section: the text indented by 2', async ($, on) => {
  const { panel } = await openWith($, on, marked)

  await panel.press({ key: 'label-0' })
  await panel.press({ key: 'sec-0-1' })
  expect((await panel.find({ type: 'Box', key: 'sec-0-1-body' } as never))?.props.paddingLeft).toBe(2)
  expect(await shows(panel, '21,5′ ✗ λάθος: 22′')).toBe(true)
})

test('old answer: opens unwrapped, without counts, with a verdict', async ($, on) => {
  const old =
    'Τα αρχεία επιβεβαιώνουν και τα δύο σημεία του outline\nμαζί. Επιβεβαιώνεται: commands/outline.md, γραμμή 4,\nκαι στο τεστ.\n\n## Αριθμοί\n- 50 commits αγγίζουν το drilldown. Επιβεβαιώνεται:\n  git log.\nΣΥΜΦΩΝΙΑ: ναι'
  const { panel } = await openWith($, on, { ...EXPLAINED, turns: [{ ...EXPLAINED.turns[0]!, text: old }] }, paneAt(0, 20, 89))

  expect(await textOf(panel, 'label-0')).toBe('▸ Εξήγηση: Τα αρχεία επιβεβαιώνουν και τα δύο σημεία του outline μαζί.')
  await panel.press({ key: 'label-0' })
  expect(await shows(panel, 'Τα αρχεία επιβεβαιώνουν και τα δύο σημεία του outline μαζί. Επιβεβαιώνεται: commands/outline.md, γραμμή 4, και στο τεστ.')).toBe(true)
  await panel.press({ key: 'sec-0-0' })
  expect(await shows(panel, '- 50 commits αγγίζουν το drilldown. Επιβεβαιώνεται: git log.')).toBe(true)
  expect(await textOf(panel, 'sec-0-0')).toBe('▾ Αριθμοί')
  expect(await panel.find({ type: 'Text', text: '✓ Τα δεδομένα συμφωνούν με το σημείο' })).toBeDefined()
})

test('answer without AGREEMENT: no verdict', async ($, on) => {
  const { panel } = await openWith($, on, { ...EXPLAINED, turns: [{ ...EXPLAINED.turns[0]!, text: 'Μόνο κείμενο.' }] })

  await panel.press({ key: 'label-0' })
  expect(await panel.findAll({ type: 'Text', text: /Τα δεδομένα (συμφωνούν|διαφωνούν)/ })).toEqual([])
  expect(await shows(panel, 'Μόνο κείμενο.')).toBe(true)
})

test('in the full window: text up to 110 columns, bottom part across the full width', async ($, on) => {
  const { panel } = await openWith($, on, EXPLAINED, paneAt(0, 40, 198, 'full'))

  expect((await panel.find({ type: 'Box', key: 'column' } as never))?.props.width).toBe(110)
  expect((await panel.find({ type: 'Box', key: 'footer' } as never))?.props.width).toBe(198)
})

test('at the side: the text takes the width of the panel, without the 4 columns of the icons', async ($, on) => {
  const { panel } = await openWith($, on, EXPLAINED, paneAt(0, 20, 89))

  expect((await panel.find({ type: 'Box', key: 'column' } as never))?.props.width).toBe(85)
})

test('the agent gets the width of the text: 110 in the full window', async ($, on) => {
  const { panel, spawns } = await openWith($, on, EXPLAINED, paneAt(0, 40, 198, 'full'))

  await panel.input({ key: 'q', text: 'γιατί;' })
  expect(spawns.at(-1)?.prompt).toContain('about 110 characters wide')
})

test('answer that came while you were viewing another point: open when you go back to it', async ($, on) => {
  setup(on, { [FILE]: formatThread(EXPLAINED) })
  const { reportOf } = agents(on)
  await $.session.start(start)
  const ui = await $.ui.mount(outline)
  await ui.press({ key: 'pou-vrisketai' })
  const panel = await $.ui.mount(pane)
  await panel.input({ key: 'q', text: 'γιατί;' })
  await ui.press({ key: 'odigies' })

  await $.agent.report(reportOf(0, 'Επειδή.\nΣΥΜΦΩΝΙΑ: ναι'))
  await ui.press({ key: 'pou-vrisketai' })

  expect((await textOf(panel, 'label-2'))?.startsWith('▾')).toBe(true)
})

test('every 30 seconds of waiting the next fact, not more often', async ($, on) => {
  const { clock } = setup(on)
  mock.store(on, { factNext: 7 })
  agents(on)
  await $.session.start(start)
  await (await $.ui.mount(outline)).press({ key: 'pou-vrisketai' })
  const panel = await $.ui.mount(pane)
  expect(await panel.find({ type: 'Text', text: fact(7) })).toBeDefined()

  await clock.advance(29_000)
  expect(await panel.find({ type: 'Text', text: fact(7) })).toBeDefined()

  await clock.advance(1_000)
  expect(await panel.find({ type: 'Text', text: fact(8) })).toBeDefined()
  expect(await panel.find({ type: 'Text', text: fact(7) })).toBeUndefined()

  await clock.advance(30_000)
  expect(await panel.find({ type: 'Text', text: fact(9) })).toBeDefined()
})

test('after the answer the fact does not advance; the next wait continues after the last one', async ($, on) => {
  const { clock } = setup(on)
  mock.store(on, { factNext: 7 })
  const { reportOf } = agents(on)
  await $.session.start(start)
  const ui = await $.ui.mount(outline)
  await ui.press({ key: 'pou-vrisketai' })
  const panel = await $.ui.mount(pane)
  await clock.advance(30_000)
  expect(await panel.find({ type: 'Text', text: fact(8) })).toBeDefined()

  await $.agent.report(reportOf(0, 'Εξήγηση.\nΣΥΜΦΩΝΙΑ: ναι'))
  await clock.advance(120_000)
  await ui.press({ key: 'metra' })

  expect(await panel.find({ type: 'Text', text: fact(9) })).toBeDefined()
})

test('while another point is shown, the fact of its wait does not advance', async ($, on) => {
  const { clock } = setup(on)
  mock.store(on, { factNext: 7 })
  agents(on)
  await $.session.start(start)
  const ui = await $.ui.mount(outline)
  await ui.press({ key: 'pou-vrisketai' })
  await ui.press({ key: 'metra' })
  const panel = await $.ui.mount(pane)
  expect(await panel.find({ type: 'Text', text: fact(8) })).toBeDefined()

  await clock.advance(30_000)
  expect(await panel.find({ type: 'Text', text: fact(9) })).toBeDefined()

  await ui.press({ key: 'pou-vrisketai' })
  expect(await panel.find({ type: 'Text', text: fact(7) })).toBeDefined()
})

test('answer and new question within the same 30 seconds: the new wait changes fact 30 seconds after its start', async ($, on) => {
  const { clock } = setup(on)
  mock.store(on, { factNext: 7 })
  const { reportOf } = agents(on)
  await $.session.start(start)
  await (await $.ui.mount(outline)).press({ key: 'pou-vrisketai' })
  const panel = await $.ui.mount(pane)
  await clock.advance(10_000)
  await $.agent.report(reportOf(0, 'Εξήγηση.\nΣΥΜΦΩΝΙΑ: ναι'))
  await clock.advance(10_000)
  await panel.input({ key: 'q', text: 'γιατί;' })
  expect(await panel.find({ type: 'Text', text: fact(8) })).toBeDefined()

  // the old wait would change at 30″ from its start; the new one started at 20″ and changes at 50″
  await clock.advance(11_000)
  expect(await panel.find({ type: 'Text', text: fact(8) })).toBeDefined()

  await clock.advance(18_000)
  expect(await panel.find({ type: 'Text', text: fact(8) })).toBeDefined()

  await clock.advance(1_000)
  expect(await panel.find({ type: 'Text', text: fact(9) })).toBeDefined()
})

test('the fact always takes as many lines as the longest one needs: the bottom part does not move when it changes', async ($, on) => {
  const { clock } = setup(on)
  mock.store(on, { factNext: 7 })
  agents(on)
  await $.session.start(start)
  await (await $.ui.mount(outline)).press({ key: 'pou-vrisketai' })
  const panel = await $.ui.mount(pane)
  const rows = Math.max(...FACTS.map(f => textRows(f, 56)))

  expect((await panel.find({ type: 'Box', key: 'fact' }))?.props.minHeight).toBe(rows)
  await clock.advance(30_000)
  expect((await panel.find({ type: 'Box', key: 'fact' }))?.props.minHeight).toBe(rows)
})

const english = { lang: () => 'English' }

test('panel in English: title, field, wait', async ($, on) => {
  const world = setup(on, {}, english)
  mock.store(on, { factNext: 7 })
  agents(on)
  await $.session.start(start)
  await (await $.ui.mount(outline)).press({ key: 'pou-vrisketai' })
  const panel = await $.ui.mount(pane)

  expect(world.titles.at(-1)).toBe('Details')
  expect((await panel.find({ type: 'Input', key: 'q' }))?.props.placeholder).toBe('write a comment or question…')
  expect((await panel.find({ type: 'Input', key: 'q' }))?.props.submitLabel).toBe('ask')
  expect((await panel.find({ type: 'Text', in: 'meter' }))?.text).toBe('Searching and checking · 0:00 · 0 tokens · 0 tool uses')
  expect(await panel.find({ type: 'Text', text: 'While you wait, a fact about ancient Rome:' })).toBeDefined()
})

test('messages in English: message title, ⚠, AGREEMENT line, names of the icons', async ($, on) => {
  const disagreed: PointThread = {
    ...EXPLAINED,
    conflict: 'two parts',
    turns: [{ who: 'ai', kind: 'explain', checked: true, text: 'It measures the position. More.\nΣΥΜΦΩΝΙΑ: όχι — two parts' }],
  }
  setup(on, { [FILE]: formatThread(disagreed) }, english)
  agents(on)
  await $.session.start(start)
  await (await $.ui.mount(outline)).press({ key: 'pou-vrisketai' })
  const panel = await $.ui.mount(pane)

  expect((await panel.find({ type: 'Button', key: 'label-0' }))?.text).toBe('▸ Explanation: It measures the position.')
  expect(await panel.find({ type: 'Text', text: '⚠ The data disagree: two parts' })).toBeDefined()
  await panel.press({ key: 'label-0' })
  expect(await panel.find({ type: 'Text', text: '✗ The data disagree: two parts' })).toBeDefined()
  expect((await panel.find({ type: 'Button', key: 'send' }))?.props.label).toBe('Write conclusion in main chat')
  expect((await panel.find({ type: 'Button', key: 'keep' }))?.props.label).toBe('Close the point as is')
})

test('the saved file in English: English titles, also in a file that had Greek ones', async ($, on) => {
  const world = setup(on, { [FILE]: formatThread(EXPLAINED, 'el') }, english)
  const { reportOf } = agents(on)
  await $.session.start(start)
  await (await $.ui.mount(outline)).press({ key: 'pou-vrisketai' })
  await (await $.ui.mount(pane)).input({ key: 'q', text: 'why?' })
  await $.agent.report(reportOf(0, 'Because.\nAGREEMENT: yes'))

  const file = world.disk.get(FILE) ?? ''
  expect(file).toContain('### You\nwhy?')
  expect(file).toContain('### AI · answer from the data\nBecause.')
  expect(file).not.toMatch(/^### .*[α-ω]/m)
  expect(threadOn(world).turns.length).toBe(EXPLAINED.turns.length + 2)
})

test('"Write conclusion in main chat" in English: ["…"] and Details:', async ($, on) => {
  const world = setup(on, { [FILE]: formatThread(asked) }, english)
  agents(on)
  await $.session.start(start)
  await (await $.ui.mount(outline)).press({ key: 'pou-vrisketai' })
  await (await $.ui.mount(pane)).press({ key: 'send' })

  expect(world.filled.at(-1)).toContain('[3.1 "πού βρίσκεται και πόσο μεγάλο είναι"]')
  expect(world.filled.at(-1)).toContain('\nDetails: ')
})

test('language change from /config: the next render of the panel is in English', async ($, on) => {
  let value = 'Greek'
  setup(on, {}, { lang: () => value })
  on('config.set', () => ({ value: 'English' }))
  await $.session.start(start)
  const panel = await $.ui.mount(pane)
  expect(await panel.find({ type: 'Text', text: 'Πάτησε ένα σημείο του outline.' })).toBeDefined()

  value = 'English'
  await $.config.set({ key: 'language', value: 'English', previous: 'Greek', provider: { plugin: 'core', tier: 'core' } as never, origin: { kind: 'composer' } })

  expect(await panel.find({ type: 'Text', text: 'Click a point in the outline.' })).toBeDefined()
})

test('facts in English: the same position in the list, height from the English ones', async ($, on) => {
  setup(on, {}, english)
  mock.store(on, { factNext: 7 })
  agents(on)
  await $.session.start(start)
  await (await $.ui.mount(outline)).press({ key: 'pou-vrisketai' })
  const panel = await $.ui.mount(pane)

  expect(await panel.find({ type: 'Text', text: FACTS_EN[7] ?? '' })).toBeDefined()
  expect((await panel.find({ type: 'Box', key: 'fact' }))?.props.minHeight).toBe(Math.max(...FACTS_EN.map(f => textRows(f, 56))))
})

test('⚠ without a reason, written in Greek in the file: in English the English reason shows', async ($, on) => {
  const noReason: PointThread = { ...EXPLAINED, conflict: 'τα δεδομένα διαφωνούν με το σημείο' }
  setup(on, { [FILE]: formatThread(noReason) }, english)
  agents(on)
  await $.session.start(start)
  await (await $.ui.mount(outline)).press({ key: 'pou-vrisketai' })
  const panel = await $.ui.mount(pane)

  expect(await panel.find({ type: 'Text', text: '⚠ The data disagree: the data disagree with the point' })).toBeDefined()
})

test('Expand: the full window, and the next point also opens large', async ($, on) => {
  const world = setup(on, { [FILE]: formatThread(EXPLAINED) })
  mock.store(on)
  agents(on)
  await $.session.start(start)
  const ui = await $.ui.mount(outline)
  await ui.press({ key: 'pou-vrisketai' })
  const panel = await $.ui.mount(pane)
  expect(world.placements.at(-1)).toBeUndefined()
  expect((await panel.find({ type: 'Button', key: 'size' }))?.text).toBe(' ⇱ ')

  await panel.press({ key: 'size' })
  expect(world.placements.at(-1)).toBe('full')

  await ui.press({ key: 'metra' })
  expect(world.placements.at(-1)).toBe('full')
})

test('with the "large" choice saved, the panel opens large', async ($, on) => {
  const world = setup(on, { [FILE]: formatThread(EXPLAINED) })
  mock.store(on, { paneFull: true })
  agents(on)
  await $.session.start(start)
  await (await $.ui.mount(outline)).press({ key: 'pou-vrisketai' })

  expect(world.placements.at(-1)).toBe('full')
})

test('Shrink: back to the side, and the next point at the side', async ($, on) => {
  const world = setup(on, { [FILE]: formatThread(EXPLAINED) })
  mock.store(on, { paneFull: true })
  agents(on)
  await $.session.start(start)
  const ui = await $.ui.mount(outline)
  await ui.press({ key: 'pou-vrisketai' })
  const panel = await $.ui.mount(paneAt(0, 20, 60, 'full'))
  expect((await panel.find({ type: 'Button', key: 'size' }))?.text).toBe(' ⇲ ')

  await panel.press({ key: 'size' })
  expect(world.placements.at(-1)).toBeUndefined()

  await ui.press({ key: 'metra' })
  expect(world.placements.at(-1)).toBeUndefined()
})

test('in the full window the bottom part stays at the bottom', async ($, on) => {
  setup(on, { [FILE]: formatThread(EXPLAINED) })
  agents(on)
  await $.session.start(start)
  await (await $.ui.mount(outline)).press({ key: 'pou-vrisketai' })
  const panel = await $.ui.mount(paneAt(7, 20, 60, 'full'))

  expect((await panel.find({ type: 'Box', key: 'dock' }))?.props.top).toBe(27)
  expect((await panel.find({ type: 'Box', key: 'footer' }))?.props.bottom).toBe(0)
})

test('store that cannot be read: the panel opens at the side', async ($, on) => {
  const world = setup(on, { [FILE]: formatThread(EXPLAINED) })
  agents(on)
  await $.session.start(start)
  await (await $.ui.mount(outline)).press({ key: 'pou-vrisketai' })

  expect(world.placements.at(-1)).toBeUndefined()
  expect(world.titles.at(-1)).toBe('Λεπτομέρειες')
})

test('the size mark has a name in English: Expand / Shrink', async ($, on) => {
  setup(on, { [FILE]: formatThread(EXPLAINED) }, english)
  agents(on)
  await $.session.start(start)
  await (await $.ui.mount(outline)).press({ key: 'pou-vrisketai' })

  const side = await $.ui.mount(pane)
  expect((await side.find({ type: 'Button', key: 'size' }))?.props.label).toBe('Expand')
  await side.unmount()
  expect((await (await $.ui.mount(paneAt(0, 20, 60, 'full'))).find({ type: 'Button', key: 'size' }))?.props.label).toBe('Shrink')
})

test('terminal: the first line stays on screen while the text scrolls, with the size mark at its right end', async ($, on) => {
  setup(on, { [FILE]: formatThread(EXPLAINED) })
  agents(on)
  await $.session.start(start)
  await (await $.ui.mount(outline)).press({ key: 'pou-vrisketai' })

  for (const placement of ['dock', 'full', 'inline'] as const) {
    const panel = await $.ui.mount(paneAt(7, 20, 60, placement))
    const top = await panel.find({ type: 'Box', key: 'top' })
    expect(top?.props.position).toBe('absolute')
    expect(top?.props.top).toBe(7)
    expect(top?.props.height).toBe(1)
    const mark = await panel.find({ type: 'Box', key: 'mark-size' })
    expect(mark?.props.left).toBe(57)
    expect(JSON.stringify(mark?.children)).toContain('"key":"size"')
    // its place in the text: one empty line
    expect((await panel.find({ type: 'Box', key: 'top-room' }))?.props.height).toBe(1)
    await panel.unmount()
  }
})

/** An icon of the column under the ✕, with the strip that names it. */
const iconOf = async (panel: { find: (q: never) => Promise<{ props: Record<string, unknown>; children: unknown[] } | undefined> }, key: string) => {
  const box = await panel.find({ type: 'Box', key: `mark-${key}` } as never)

  const name = box?.children.at(-1) as { props?: Record<string, unknown>; hover?: unknown } | undefined

  return { box: box?.props, name: { ...name?.props, hover: name?.hover } as Record<string, unknown> }
}
const DISAGREED: PointThread = { ...asked, conflict: 'δύο μέρη' }

test('terminal: the actions are icons in the column right under the size mark, and stay while the text scrolls', async ($, on) => {
  setup(on, { [FILE]: formatThread(DISAGREED) })
  agents(on)
  await $.session.start(start)
  await (await $.ui.mount(outline)).press({ key: 'pou-vrisketai' })

  for (const placement of ['dock', 'full', 'inline'] as const) {
    const panel = await $.ui.mount(paneAt(7, 20, 60, placement))
    // inside the first line's box, which follows the scroll
    const top = JSON.stringify((await panel.find({ type: 'Box', key: 'top' }))?.children)
    expect(top).toContain('"key":"send"')
    expect(top).toContain('"key":"keep"')
    expect((await iconOf(panel, 'size')).box).toMatchObject({ position: 'absolute', top: 0, left: 57, width: 3 })
    expect((await iconOf(panel, 'send')).box).toMatchObject({ position: 'absolute', top: 1, left: 57, width: 3 })
    expect((await iconOf(panel, 'keep')).box).toMatchObject({ position: 'absolute', top: 2, left: 57, width: 3 })
    expect(await panel.find({ type: 'Box', key: 'buttons' })).toBeUndefined()
    expect(await panel.find({ type: 'Button', key: 'close' })).toBeUndefined()
    await panel.unmount()
  }
})

test('terminal: the pointer on an icon opens its name to its left, in yellow', async ($, on) => {
  setup(on, { [FILE]: formatThread(DISAGREED) })
  agents(on)
  await $.session.start(start)
  await (await $.ui.mount(outline)).press({ key: 'pou-vrisketai' })
  const panel = await $.ui.mount(paneAt(0, 20, 60))

  for (const [key, text] of [['size', 'Μεγάλωσε'], ['send', 'Γράψε συμπέρασμα στο κύριο chat'], ['keep', 'Κλείσε το σημείο όπως είναι']] as const) {
    expect((await iconOf(panel, key)).name).toMatchObject({
      position: 'absolute',
      top: 0,
      right: 3,
      width: text.length + 2,
      display: 'none',
      hover: { display: 'flex' },
      backgroundColor: 'warning',
    })
    expect(await panel.find({ type: 'Text', text: ` ${text} ` })).toBeDefined()
    expect((await panel.find({ type: 'Button', key }))?.props.label).toBe(text)
  }
})

test('terminal, narrow panel: the name of an icon is never wider than the panel', async ($, on) => {
  setup(on, { [FILE]: formatThread(DISAGREED) })
  agents(on)
  await $.session.start(start)
  await (await $.ui.mount(outline)).press({ key: 'pou-vrisketai' })
  const panel = await $.ui.mount(paneAt(0, 20, 20))

  expect((await iconOf(panel, 'send')).name.width).toBe(17)
})

test('terminal: the text leaves 4 columns for the icons, also before there are any', async ($, on) => {
  setup(on, { [FILE]: formatThread(EXPLAINED) })
  agents(on)
  await $.session.start(start)
  await (await $.ui.mount(outline)).press({ key: 'pou-vrisketai' })

  for (const [columns, placement, text] of [[60, 'dock', 56], [60, 'inline', 56], [112, 'full', 108], [198, 'full', 110]] as const) {
    const panel = await $.ui.mount(paneAt(0, 20, columns, placement))
    expect((await panel.find({ type: 'Box', key: 'column' }))?.props.width).toBe(text)
    await panel.unmount()
  }
  expect((await (await $.ui.mount({ ...paneAt(0, 20, 60), surface: 'desktop' as const })).find({ type: 'Box', key: 'column' }))?.props.width).toBe(60)
})

test('desktop app: the actions stay buttons with words, only when the point needs them; closed is a text', async ($, on) => {
  setup(on, { [FILE]: formatThread(DISAGREED) })
  agents(on)
  await $.session.start(start)
  const ui = await $.ui.mount(outline)
  await ui.press({ key: 'pou-vrisketai' })
  const panel = await $.ui.mount(onDesktop)
  expect((await panel.find({ type: 'Button', key: 'send' }))?.text).toBe('Γράψε συμπέρασμα στο κύριο chat')
  expect((await panel.find({ type: 'Button', key: 'send' }))?.props.variant).toBe('primary')
  expect((await panel.find({ type: 'Button', key: 'keep' }))?.text).toBe('Κλείσε το σημείο όπως είναι')

  await panel.press({ key: 'keep' })

  expect(await panel.find({ type: 'Button', key: 'send' })).toBeUndefined()
  expect(await panel.find({ type: 'Button', key: 'keep' })).toBeUndefined()
  expect(await panel.find({ type: 'Text', text: '✓ Μένει όπως είναι' })).toBeDefined()
})

test('desktop app: "Expand" and "Close" stay at the bottom, and nothing floats', async ($, on) => {
  setup(on, { [FILE]: formatThread(EXPLAINED) })
  agents(on)
  await $.session.start(start)
  await (await $.ui.mount(outline)).press({ key: 'pou-vrisketai' })
  const panel = await $.ui.mount(onDesktop)

  expect((await panel.find({ type: 'Button', key: 'size' }))?.text).toBe('Μεγάλωσε')
  expect((await panel.find({ type: 'Button', key: 'close' }))?.text).toBe('Κλείσε')
  expect(await panel.find({ type: 'Box', key: 'top' })).toBeUndefined()
})

test('above each message, also under a ⚠, there is an empty line with the key above-<i>: the panel scrolls there, so its first line does not cover the message', async ($, on) => {
  setup(on)
  const { reportOf } = agents(on)
  await $.session.start(start)
  await (await $.ui.mount(outline)).press({ key: 'pou-vrisketai' })
  const panel = await $.ui.mount(pane)
  await $.agent.report(reportOf(0, 'Εξήγηση.\nΣΥΜΦΩΝΙΑ: όχι — άλλο'))

  const column = (await panel.find({ type: 'Box', key: 'column' }))?.children as { props?: { key?: string; height?: number }; key?: string }[]
  const keys = column.map(c => c.key ?? c.props?.key)
  const at = keys.indexOf('above-0')
  expect(at).toBeGreaterThan(0)
  expect(keys[at + 1]).toBe('label-0')
  expect((await panel.find({ type: 'Box', key: 'above-0' }))?.props.height).toBe(1)
})


test('in the full window: a gray background that follows the theme, over the whole panel and behind the bottom part; at the side none', async ($, on) => {
  setup(on, { [FILE]: formatThread(EXPLAINED) })
  agents(on)
  await $.session.start(start)
  await (await $.ui.mount(outline)).press({ key: 'pou-vrisketai' })
  const full = await $.ui.mount(paneAt(7, 20, 60, 'full'))

  expect((await full.find({ type: 'Box', key: 'body' }))?.props.backgroundColor).toBe('userMessageBackground')
  expect((await full.find({ type: 'Box', key: 'footer' }))?.props.backgroundColor).toBe('userMessageBackground')
  await full.unmount()

  const side = await $.ui.mount(paneAt(7, 20, 60))
  expect((await side.find({ type: 'Box', key: 'body' }))?.props.backgroundColor).toBeUndefined()
  expect((await side.find({ type: 'Box', key: 'footer' }))?.props.backgroundColor).toBeUndefined()
})

test('the wait says it is a fact about ancient Rome', async ($, on) => {
  setup(on)
  mock.store(on, { factNext: 7 })
  agents(on)
  await $.session.start(start)
  await (await $.ui.mount(outline)).press({ key: 'pou-vrisketai' })
  const panel = await $.ui.mount(pane)

  expect(await panel.find({ type: 'Text', text: 'Όσο περιμένεις, ένα fact για την αρχαία Ρώμη:' })).toBeDefined()
})
