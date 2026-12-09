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

test('κλικ: ένας agent drilldown:verifier, κανένα model.fork· όσο περιμένει «Ψάχνω και ελέγχω»· η αναφορά γίνεται εξήγηση από τα δεδομένα', async ($, on) => {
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
  expect(spawns[0]?.prompt).toContain('✓ αν επιβεβαιώνεται')
  expect(world.forks).toBe(0)
  expect((await panel.find({ type: 'Text', text: /^Ψάχνω και ελέγχω/, in: 'dots-work' }))?.text.trimEnd()).toBe('Ψάχνω και ελέγχω')

  expect(await $.agent.report(reportOf(0, 'Εξήγηση.\nΣΥΜΦΩΝΙΑ: ναι'))).toEqual({ consumed: 'drilldown' })
  expect(world.disk.get(FILE)).toContain('### AI · εξήγηση από τα δεδομένα')
  expect((await ui.find({ type: 'Button', key: 'pou-vrisketai' }))?.text).toContain('◆1')
  expect((await panel.find({ type: 'Button', key: 'label-0' }))?.text).toBe('▾ Εξήγηση (από τα δεδομένα)')
})

test('χωρίς καταχώριση του τύπου, ο agent είναι general-purpose', async ($, on) => {
  setup(on, {}, { register: false })
  const { spawns } = agents(on)
  await $.session.start(start)

  await (await $.ui.mount(outline)).press({ key: 'pou-vrisketai' })

  expect(spawns[0]?.subagentType).toBe('general-purpose')
})

test('διπλό κλικ: ένας agent· σημείο με εξήγηση ανοίγει χωρίς agent', async ($, on) => {
  setup(on, { [`${DIR}/1-odigies.md`]: formatThread({ ...EXPLAINED, id: 'odigies', path: '1', file: '1-odigies.md' }) })
  const { spawns } = agents(on)
  await $.session.start(start)
  const ui = await $.ui.mount(outline)

  await Promise.all([ui.press({ key: 'pou-vrisketai' }), ui.press({ key: 'pou-vrisketai' })])
  await ui.press({ key: 'odigies' })

  expect(spawns.length).toBe(1)
})

test('εξήγηση που σταμάτησε ή ήρθε κενή: κανένα μήνυμα, κόκκινη γραμμή, νέο κλικ ξαναξεκινά', async ($, on) => {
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

test('σημείο χωρίς εξήγηση αλλά με ερώτηση: το κλικ ξεκινά εξήγηση', async ($, on) => {
  setup(on, { [FILE]: formatThread({ ...EXPLAINED, turns: [{ who: 'user', text: 'γιατί;' }], flag: 'draft' }) })
  const { spawns } = agents(on)
  await $.session.start(start)

  await (await $.ui.mount(outline)).press({ key: 'pou-vrisketai' })

  expect(spawns[0]?.description.startsWith('drilldown: εξήγηση για')).toBe(true)
})

test('ερώτηση: ⚑, agent απάντησης με την ερώτηση, απάντηση από τα δεδομένα', async ($, on) => {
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

test('δύο Enter μαζί: μία ερώτηση γράφεται, ένας agent', async ($, on) => {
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

test('«Στείλε» όσο τρέχει έλεγχος: toast, το ⚑ μένει', async ($, on) => {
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

test('τρίτος agent: toast και κόκκινη γραμμή', async ($, on) => {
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

test('άρνηση spawn: κόκκινη γραμμή με τον λόγο', async ($, on) => {
  setup(on)
  on('agent.spawn', () => ({ deny: 'όχι τώρα' }))
  await $.session.start(start)

  await (await $.ui.mount(outline)).press({ key: 'pou-vrisketai' })

  expect(await (await $.ui.mount(pane)).find({ type: 'Text', text: /^Δεν βγήκε εξήγηση: όχι τώρα/ })).toBeDefined()
})

test('το κλείσιμο του πάνελ δεν σταματά τη δουλειά: η αναφορά γράφεται', async ($, on) => {
  const world = setup(on)
  const { reportOf } = agents(on)
  await $.session.start(start)
  await (await $.ui.mount(outline)).press({ key: 'pou-vrisketai' })
  await (await $.ui.mount(pane)).press({ key: 'close' })

  await $.agent.report(reportOf(0, 'Εξήγηση.\nΣΥΜΦΩΝΙΑ: ναι'))

  expect(world.disk.get(FILE)).toContain('### AI · εξήγηση από τα δεδομένα')
})

test('δεν υπάρχουν πια κουμπιά «Ψάξε» και «Έλεγξε»· παλιά μηνύματα δείχνουν τους τίτλους τους', async ($, on) => {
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

test('εξήγηση με ΣΥΜΦΩΝΙΑ: όχι βάζει ⚠· απάντηση με ναι το σβήνει· stopped δεν το αλλάζει', async ($, on) => {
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

test('αναφορά agent της 0.3.0 πάει στο σημείο της, όχι στο κύριο chat', async ($, on) => {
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

test('αναφορά για σημείο που έφυγε από το outline: καταναλώνεται', async ($, on) => {
  const world = setup(on)
  const { reportOf } = agents(on)
  await $.session.start(start)
  await (await $.ui.mount(outline)).press({ key: 'pou-vrisketai' })
  world.messages = [user('α')]

  expect(await $.agent.report(reportOf(0, 'Εξήγηση.'))).toEqual({ consumed: 'drilldown' })
})

test('αναφορά χωρίς τη γραμμή ΣΥΜΦΩΝΙΑ (κομμένη ή χωρίς παράδοση): κανένα μήνυμα, κόκκινη γραμμή, νέο κλικ ξαναξεκινά', async ($, on) => {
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

test('agent που τελείωσε χωρίς αναφορά δεν κρατά το σημείο ούτε θέση: νέο κλικ ξαναξεκινά', async ($, on) => {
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

test('αναφορά δικού μας agent που ήρθε αφού ξεχάστηκε η δουλειά του γράφεται στο σημείο, όχι στο κύριο chat', async ($, on) => {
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

test('όσο περιμένει: ένα fact για τη Ρώμη κάτω από το «Ψάχνω και ελέγχω»· φεύγει με την αναφορά', async ($, on) => {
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

test('η επόμενη αναμονή δείχνει το επόμενο fact· μετά το 50ό ξανά το 1ο', async ($, on) => {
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

test('χωρίς store: η αναμονή ξεκινά κανονικά, με το 1ο fact', async ($, on) => {
  setup(on)
  const { spawns } = agents(on)
  await $.session.start(start)
  const ui = await $.ui.mount(outline)

  await ui.press({ key: 'pou-vrisketai' })
  const panel = await $.ui.mount(pane)

  expect(spawns.length).toBe(1)
  expect(await panel.find({ type: 'Text', text: fact(0) })).toBeDefined()
})

test('άκυρη θέση στο store: το 1ο fact, και η επόμενη αναμονή το 2ο', async ($, on) => {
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

const paneAt = (offset: number, bodyRows: number, bodyColumns: number, placement: 'dock' | 'inline' | 'full' = 'dock') => ({
  ...pane,
  props: { ...pane.props, bodyColumns, placement, scroll: { offset, bodyRows } },
})

test('στο πλάι: πεδίο και κουμπιά στις τελευταίες ορατές γραμμές, κενό ίσου ύψους στο τέλος', async ($, on) => {
  setup(on, { [FILE]: formatThread(EXPLAINED) })
  agents(on)
  await $.session.start(start)
  const ui = await $.ui.mount(outline)
  await ui.press({ key: 'pou-vrisketai' })
  const panel = await $.ui.mount(paneAt(7, 20, 60))

  const footer = await panel.find({ type: 'Box', key: 'footer' })
  expect(footer?.props.position).toBe('absolute')
  expect(footer?.props.top).toBe(23)
  expect(footer?.props.height).toBe(4)
  expect((await panel.find({ type: 'Box', key: 'room' }))?.props.height).toBe(4)
  expect((await panel.find({ type: 'Box', key: 'blank' }))?.children.length).toBe(4)
  // το `in` των τεστ ψάχνει μόνο μέσα σε Client· εδώ το πεδίο και τα κουμπιά βρίσκονται στα παιδιά του κάτω μέρους
  const inside = JSON.stringify(footer?.children)
  expect(inside).toContain('"key":"q"')
  expect(inside).toContain('"key":"send"')
  const buttons = await panel.find({ type: 'Box', key: 'buttons' })
  expect(buttons?.props.columnGap).toBe(2)
  expect(buttons?.props.gap).toBeUndefined()
})

test('πάνελ πάνω από το πεδίο του chat: πεδίο και κουμπιά στο τέλος όπως πριν', async ($, on) => {
  setup(on, { [FILE]: formatThread(EXPLAINED) })
  agents(on)
  await $.session.start(start)
  const ui = await $.ui.mount(outline)
  await ui.press({ key: 'pou-vrisketai' })
  const panel = await $.ui.mount(paneAt(0, 20, 60, 'inline'))

  expect(await panel.find({ type: 'Box', key: 'footer' })).toBeUndefined()
  expect(await panel.find({ type: 'Input', key: 'q' })).toBeDefined()
  expect((await panel.find({ type: 'Box', key: 'room' }))?.props.height).toBe(0)
  expect((await panel.find({ type: 'Box', key: 'buttons' }))?.props.columnGap).toBe(2)
})

test('η γραμμή κάθε στοιχείου έχει κλειδί label-<i> (εκεί κυλά το πάνελ όταν έρχεται νέο μήνυμα)', async ($, on) => {
  setup(on, { [FILE]: formatThread(EXPLAINED) })
  agents(on)
  await $.session.start(start)
  await (await $.ui.mount(outline)).press({ key: 'pou-vrisketai' })
  const panel = await $.ui.mount(pane)

  expect((await panel.find({ type: 'Button', key: 'label-0' }))?.text.startsWith('▸ Εξήγηση:')).toBe(true)
})

test('desktop app: πεδίο και κουμπιά στο τέλος όπως πριν, ακόμα και στο πλάι', async ($, on) => {
  setup(on, { [FILE]: formatThread(EXPLAINED) })
  agents(on)
  await $.session.start(start)
  await (await $.ui.mount(outline)).press({ key: 'pou-vrisketai' })
  const panel = await $.ui.mount({ ...paneAt(0, 20, 60), surface: 'desktop' as const })

  expect(await panel.find({ type: 'Box', key: 'footer' })).toBeUndefined()
})

test('κείμενο πιο κοντό από τη θέση του παραθύρου: το πάνελ φτάνει ως κάτω, το κάτω μέρος μένει μέσα', async ($, on) => {
  setup(on, { [FILE]: formatThread(EXPLAINED) })
  agents(on)
  await $.session.start(start)
  await (await $.ui.mount(outline)).press({ key: 'pou-vrisketai' })
  const panel = await $.ui.mount(paneAt(40, 20, 60))

  expect((await panel.find({ type: 'Box', key: 'body' }))?.props.minHeight).toBe(60)
  expect((await panel.find({ type: 'Box', key: 'footer' }))?.props.top).toBe(56)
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

test('άνοιγμα σημείου: κάθε στοιχείο κλειστό σε μία γραμμή με την πρώτη του πρόταση', async ($, on) => {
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

test('κλικ: ανοίγει με τις ενότητες κλειστές· κλικ σε ενότητα: ανοίγει· η ΣΥΜΦΩΝΙΑ φαίνεται', async ($, on) => {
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

test('νέα απάντηση: ανοίγει μόνη της· άνοιγμα του σημείου ξανά: όλα κλειστά', async ($, on) => {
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

test('μετρήσεις: στη γραμμή του κλειστού μηνύματος, κάτω από κλειστή ερώτηση, στον τίτλο της ενότητας', async ($, on) => {
  const { panel } = await openWith($, on, marked)

  expect(await textOf(panel, 'label-0')).toBe('▸ Εξήγηση · 1 λάθος, 1 δεν βρέθηκε: μετρά μία φορά.')
  expect(await shows(panel, '  1 δεν βρέθηκε · Επειδή αλλάζει.')).toBe(true)

  await panel.press({ key: 'label-0' })
  expect(await textOf(panel, 'sec-0-0')).toBe('▸ Σύγκριση με το σημείο')
  expect(await textOf(panel, 'sec-0-1')).toBe('▸ Αριθμοί · 1 λάθος, 1 δεν βρέθηκε')
  expect(await textOf(panel, 'sec-0-2')).toBe('▸ Πηγές')
})

test('ανοιχτό μήνυμα: μόνο η ετικέτα· η ετυμηγορία ως φράση, όχι η ΣΥΜΦΩΝΙΑ', async ($, on) => {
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

test('οι Πηγές και η γραμμή ΣΥΜΦΩΝΙΑ δεν μετράνε: ούτε στον τίτλο τους ούτε στο σύνολο', async ($, on) => {
  const sourced =
    'Σύνοψη: μετρά μία φορά. ✓\n\n## Σύγκριση με το σημείο\n21,5′ ✗ λάθος: 22′\n\n## ΠΗΓΕΣ\n- ✗ λάθος: 22′ — data.json\n- ○ Δεν χρειάστηκε διαδίκτυο.\nΣΥΜΦΩΝΙΑ: όχι — ✗ 22′ αντί για 21,5′'
  const { panel } = await openWith($, on, { ...EXPLAINED, turns: [{ ...EXPLAINED.turns[0]!, text: sourced }] })

  expect(await textOf(panel, 'label-0')).toBe('▸ Εξήγηση · 1 λάθος: μετρά μία φορά.')
  await panel.press({ key: 'label-0' })
  expect(await textOf(panel, 'sec-0-0')).toBe('▸ Σύγκριση με το σημείο · 1 λάθος')
  expect(await textOf(panel, 'sec-0-1')).toBe('▸ ΠΗΓΕΣ')
})

test('ανοιχτή ενότητα: το κείμενο με εσοχή 2', async ($, on) => {
  const { panel } = await openWith($, on, marked)

  await panel.press({ key: 'label-0' })
  await panel.press({ key: 'sec-0-1' })
  expect((await panel.find({ type: 'Box', key: 'sec-0-1-body' } as never))?.props.paddingLeft).toBe(2)
  expect(await shows(panel, '21,5′ ✗ λάθος: 22′')).toBe(true)
})

test('παλιά απάντηση: ανοίγει ισιωμένη, χωρίς μετρήσεις, με ετυμηγορία', async ($, on) => {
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

test('απάντηση χωρίς ΣΥΜΦΩΝΙΑ: καμία ετυμηγορία', async ($, on) => {
  const { panel } = await openWith($, on, { ...EXPLAINED, turns: [{ ...EXPLAINED.turns[0]!, text: 'Μόνο κείμενο.' }] })

  await panel.press({ key: 'label-0' })
  expect(await panel.findAll({ type: 'Text', text: /Τα δεδομένα (συμφωνούν|διαφωνούν)/ })).toEqual([])
  expect(await shows(panel, 'Μόνο κείμενο.')).toBe(true)
})

test('σε όλο το παράθυρο: κείμενο ως 110 στήλες, κάτω μέρος σε όλο το πλάτος', async ($, on) => {
  const { panel } = await openWith($, on, EXPLAINED, paneAt(0, 40, 198, 'full'))

  expect((await panel.find({ type: 'Box', key: 'column' } as never))?.props.width).toBe(110)
  expect((await panel.find({ type: 'Box', key: 'footer' } as never))?.props.width).toBe(198)
})

test('στο πλάι: το κείμενο πιάνει όλο το πλάτος του πάνελ', async ($, on) => {
  const { panel } = await openWith($, on, EXPLAINED, paneAt(0, 20, 89))

  expect((await panel.find({ type: 'Box', key: 'column' } as never))?.props.width).toBe(89)
})

test('ο agent παίρνει το πλάτος του κειμένου: 110 σε όλο το παράθυρο', async ($, on) => {
  const { panel, spawns } = await openWith($, on, EXPLAINED, paneAt(0, 40, 198, 'full'))

  await panel.input({ key: 'q', text: 'γιατί;' })
  expect(spawns.at(-1)?.prompt).toContain('περίπου 110 χαρακτήρων')
})

test('απάντηση που ήρθε όσο έβλεπες άλλο σημείο: ανοιχτή όταν ξαναπάς σε αυτό', async ($, on) => {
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

test('κάθε 30 δευτερόλεπτα αναμονής το επόμενο fact, όχι πιο συχνά', async ($, on) => {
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

test('μετά την απάντηση το fact δεν προχωρά· η επόμενη αναμονή συνεχίζει μετά το τελευταίο', async ($, on) => {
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

test('όσο φαίνεται άλλο σημείο, το fact της αναμονής του δεν προχωρά', async ($, on) => {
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

test('απάντηση και νέα ερώτηση μέσα στα ίδια 30 δευτερόλεπτα: η νέα αναμονή αλλάζει fact 30 δευτερόλεπτα μετά την αρχή της', async ($, on) => {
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

  // η παλιά αναμονή θα άλλαζε στα 30″ από την αρχή της· η νέα ξεκίνησε στα 20″ και αλλάζει στα 50″
  await clock.advance(11_000)
  expect(await panel.find({ type: 'Text', text: fact(8) })).toBeDefined()

  await clock.advance(18_000)
  expect(await panel.find({ type: 'Text', text: fact(8) })).toBeDefined()

  await clock.advance(1_000)
  expect(await panel.find({ type: 'Text', text: fact(9) })).toBeDefined()
})

test('το fact πιάνει πάντα όσες γραμμές θέλει το μακρύτερο: το κάτω μέρος δεν μετακινείται όταν αλλάζει', async ($, on) => {
  const { clock } = setup(on)
  mock.store(on, { factNext: 7 })
  agents(on)
  await $.session.start(start)
  await (await $.ui.mount(outline)).press({ key: 'pou-vrisketai' })
  const panel = await $.ui.mount(pane)
  const rows = Math.max(...FACTS.map(f => textRows(f, 60)))

  expect((await panel.find({ type: 'Box', key: 'fact' }))?.props.minHeight).toBe(rows)
  await clock.advance(30_000)
  expect((await panel.find({ type: 'Box', key: 'fact' }))?.props.minHeight).toBe(rows)
})

const english = { lang: () => 'English' }

test('πάνελ στα αγγλικά: τίτλος, κουμπιά, πεδίο, αναμονή', async ($, on) => {
  const world = setup(on, {}, english)
  mock.store(on, { factNext: 7 })
  agents(on)
  await $.session.start(start)
  await (await $.ui.mount(outline)).press({ key: 'pou-vrisketai' })
  const panel = await $.ui.mount(pane)

  expect(world.titles.at(-1)).toBe('Details')
  expect((await panel.find({ type: 'Button', key: 'send' }))?.text).toBe('Send to main chat')
  expect((await panel.find({ type: 'Button', key: 'ok' }))?.text).toBe('OK, no change needed')
  expect((await panel.find({ type: 'Button', key: 'close' }))?.text).toBe('Close')
  expect((await panel.find({ type: 'Input', key: 'q' }))?.props.placeholder).toBe('write a comment or question…')
  expect(await panel.find({ type: 'Text', text: /^Searching and checking/, in: 'dots-work' })).toBeDefined()
  expect(await panel.find({ type: 'Text', text: 'While you wait, a fact about ancient Rome:' })).toBeDefined()
})

test('μηνύματα στα αγγλικά: τίτλος μηνύματος, ⚠, γραμμή ΣΥΜΦΩΝΙΑ', async ($, on) => {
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
  expect(await panel.find({ type: 'Button', key: 'send' })).toBeDefined()
  expect((await panel.find({ type: 'Button', key: 'send' }))?.text).toBe('Send the fix to main chat')
})

test('«Στείλε» στα αγγλικά: ["…"] και Details:', async ($, on) => {
  const world = setup(on, { [FILE]: formatThread(EXPLAINED) }, english)
  agents(on)
  await $.session.start(start)
  await (await $.ui.mount(outline)).press({ key: 'pou-vrisketai' })
  await (await $.ui.mount(pane)).press({ key: 'send' })

  expect(world.filled.at(-1)).toContain('[3.1 "πού βρίσκεται και πόσο μεγάλο είναι"]')
  expect(world.filled.at(-1)).toContain('\nDetails: ')
})

test('αλλαγή της γλώσσας από το /config: η επόμενη ζωγραφική του πάνελ στα αγγλικά', async ($, on) => {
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

test('facts στα αγγλικά: η ίδια θέση της λίστας, ύψος από τα αγγλικά', async ($, on) => {
  setup(on, {}, english)
  mock.store(on, { factNext: 7 })
  agents(on)
  await $.session.start(start)
  await (await $.ui.mount(outline)).press({ key: 'pou-vrisketai' })
  const panel = await $.ui.mount(pane)

  expect(await panel.find({ type: 'Text', text: FACTS_EN[7] ?? '' })).toBeDefined()
  expect((await panel.find({ type: 'Box', key: 'fact' }))?.props.minHeight).toBe(Math.max(...FACTS_EN.map(f => textRows(f, 60))))
})

test('⚠ χωρίς λόγο, γραμμένο στα ελληνικά στο αρχείο: στα αγγλικά φαίνεται ο αγγλικός λόγος', async ($, on) => {
  const noReason: PointThread = { ...EXPLAINED, conflict: 'τα δεδομένα διαφωνούν με το σημείο' }
  setup(on, { [FILE]: formatThread(noReason) }, english)
  agents(on)
  await $.session.start(start)
  await (await $.ui.mount(outline)).press({ key: 'pou-vrisketai' })
  const panel = await $.ui.mount(pane)

  expect(await panel.find({ type: 'Text', text: '⚠ The data disagree: the data disagree with the point' })).toBeDefined()
})

test('Μεγάλωσε: όλο το παράθυρο, και το επόμενο σημείο ανοίγει κι αυτό μεγάλο', async ($, on) => {
  const world = setup(on, { [FILE]: formatThread(EXPLAINED) })
  mock.store(on)
  agents(on)
  await $.session.start(start)
  const ui = await $.ui.mount(outline)
  await ui.press({ key: 'pou-vrisketai' })
  const panel = await $.ui.mount(pane)
  expect(world.placements.at(-1)).toBeUndefined()
  expect((await panel.find({ type: 'Button', key: 'size' }))?.text).toBe('Μεγάλωσε')

  await panel.press({ key: 'size' })
  expect(world.placements.at(-1)).toBe('full')

  await ui.press({ key: 'metra' })
  expect(world.placements.at(-1)).toBe('full')
})

test('με την επιλογή «μεγάλο» αποθηκευμένη, το πάνελ ανοίγει μεγάλο', async ($, on) => {
  const world = setup(on, { [FILE]: formatThread(EXPLAINED) })
  mock.store(on, { paneFull: true })
  agents(on)
  await $.session.start(start)
  await (await $.ui.mount(outline)).press({ key: 'pou-vrisketai' })

  expect(world.placements.at(-1)).toBe('full')
})

test('Μίκρυνε: πίσω στο πλάι, και το επόμενο σημείο στο πλάι', async ($, on) => {
  const world = setup(on, { [FILE]: formatThread(EXPLAINED) })
  mock.store(on, { paneFull: true })
  agents(on)
  await $.session.start(start)
  const ui = await $.ui.mount(outline)
  await ui.press({ key: 'pou-vrisketai' })
  const panel = await $.ui.mount(paneAt(0, 20, 60, 'full'))
  expect((await panel.find({ type: 'Button', key: 'size' }))?.text).toBe('Μίκρυνε')

  await panel.press({ key: 'size' })
  expect(world.placements.at(-1)).toBeUndefined()

  await ui.press({ key: 'metra' })
  expect(world.placements.at(-1)).toBeUndefined()
})

test('σε όλο το παράθυρο το κάτω μέρος μένει κάτω', async ($, on) => {
  setup(on, { [FILE]: formatThread(EXPLAINED) })
  agents(on)
  await $.session.start(start)
  await (await $.ui.mount(outline)).press({ key: 'pou-vrisketai' })
  const panel = await $.ui.mount(paneAt(7, 20, 60, 'full'))

  const footer = await panel.find({ type: 'Box', key: 'footer' })
  expect(footer?.props.position).toBe('absolute')
  expect(footer?.props.top).toBe(23)
})

test('store που δεν διαβάζεται: το πάνελ ανοίγει στο πλάι', async ($, on) => {
  const world = setup(on, { [FILE]: formatThread(EXPLAINED) })
  agents(on)
  await $.session.start(start)
  await (await $.ui.mount(outline)).press({ key: 'pou-vrisketai' })

  expect(world.placements.at(-1)).toBeUndefined()
  expect(world.titles.at(-1)).toBe('Λεπτομέρειες')
})

test('Expand / Shrink στα αγγλικά', async ($, on) => {
  setup(on, { [FILE]: formatThread(EXPLAINED) }, english)
  agents(on)
  await $.session.start(start)
  await (await $.ui.mount(outline)).press({ key: 'pou-vrisketai' })

  const side = await $.ui.mount(pane)
  expect((await side.find({ type: 'Button', key: 'size' }))?.text).toBe('Expand')
  await side.unmount()
  expect((await (await $.ui.mount(paneAt(0, 20, 60, 'full'))).find({ type: 'Button', key: 'size' }))?.text).toBe('Shrink')
})


test('σε όλο το παράθυρο: γκρι φόντο που ακολουθεί το θέμα, σε όλο το πάνελ και πίσω από το κάτω μέρος· στο πλάι κανένα', async ($, on) => {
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

test('η αναμονή λέει ότι είναι fact για την αρχαία Ρώμη', async ($, on) => {
  setup(on)
  mock.store(on, { factNext: 7 })
  agents(on)
  await $.session.start(start)
  await (await $.ui.mount(outline)).press({ key: 'pou-vrisketai' })
  const panel = await $.ui.mount(pane)

  expect(await panel.find({ type: 'Text', text: 'Όσο περιμένεις, ένα fact για την αρχαία Ρώμη:' })).toBeDefined()
})
