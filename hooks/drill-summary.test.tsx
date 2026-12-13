import { expect, mock, test } from 'claude-code/testing'
import type { On, SessionMessage } from 'claude-code'

import type { PointThread } from '../types'
import { formatThread, parseThread } from './storage'
import { agents, assistant, HOME, language, memoryFs, NOW, PROJECT, user, type Spawned } from './testkit'

const FOLDER = '2026-11-29-kanei-syggrafeas-34'

const RAW = [
  `<!--dd:outline folder=${FOLDER} v=2-->`,
  '**Τι κάνει ο συγγραφέας (~34′)**',
  '',
  '3. Μετρά κάθε στοιχείο (~21,5′) <!--dd:metra-->',
  '   - πού βρίσκεται και πόσο μεγάλο είναι <!--dd:pou-vrisketai-->',
  '',
  'Παλιά: χρώματα, γραμματοσειρές <!--dd:summary-->',
].join('\n')

const SELECTION: PointThread = {
  id: 'epilogi-7-12',
  path: '',
  label: '7–12′',
  crumb: 'επιλογή',
  file: 'epilogi-7-12.md',
  turns: [
    { who: 'ai', kind: 'explain', text: 'Το διάστημα 7–12′.' },
    { who: 'user', text: 'γιατί;' },
  ],
  flag: 'draft',
}

const OLD: PointThread = {
  id: 'palio-simeio',
  path: '2',
  label: 'Χρώματα της σκηνής',
  crumb: 'Χρώματα της σκηνής',
  file: '2-palio-simeio.md',
  turns: [{ who: 'ai', kind: 'explain', text: 'Τα χρώματα.' }],
  flag: 'none',
}

const USAGE = { input_tokens: 1, output_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 }

type World = { messages: SessionMessage[]; disk: Map<string, string>; forks: number; opened: number; selected: { text: string } | undefined; spawns: Spawned[]; described?: string }

/** No `language` line in `config.list`. */
const NO_LANGUAGE = (): string => ''

const setup = (on: On, threads: PointThread[] = [], lang: () => string = () => 'Greek'): World => {
  const world: World = { messages: [user('α'), assistant(RAW)], disk: new Map(), forks: 0, opened: 0, selected: { text: '7–12′' }, spawns: [] }
  mock.env(on, { HOME })
  mock.clock(on, { now: NOW })
  on('session.root', () => ({ value: '/work/my-project' }))
  on('session.id', () => ({ value: 'sess-me' }))
  on('session.messages', () => ({ value: world.messages }))
  on('command.register', (_, e) => {
    world.described = e.description

    return { value: { command: 'drill' } }
  })
  if (lang !== NO_LANGUAGE) {
    language(on, lang)
  }
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('ui.selection', () => ({ value: world.selected }))
  on('session.info', () => ({ value: { transcriptPath: `${HOME}/.claude/projects/x/sess-me.jsonl` } }))
  world.spawns = agents(on).spawns
  on('ui.open', () => {
    world.opened += 1

    return { value: { isPlaced: true } }
  })
  on('model.fork', () => {
    world.forks += 1

    return { value: { isAnswered: true as const, text: 'εξήγηση', usage: USAGE } }
  })
  const files = Object.fromEntries(threads.map(t => [`${PROJECT}/${FOLDER}/${t.file}`, formatThread(t)]))
  world.disk = memoryFs(on, { [`${PROJECT}/${FOLDER}/outline.md`]: '# Τι κάνει ο συγγραφέας\n', ...files })

  return world
}

const drill = (args: string) => ({ command: 'drill', args, origin: { kind: 'composer' as const }, presentation: { isFullscreen: true, columns: 120 } })
const start = { cwd: '/', surface: 'terminal' as const, isInteractive: true }
const outline = { plugin: 'drilldown', surface: 'terminal' as const, component: 'AssistantMessage' as const, props: { text: RAW, isFirstOfReply: true } }
const pane = {
  plugin: 'drilldown',
  surface: 'terminal' as const,
  component: 'Pane' as const,
  requestId: 'drilldown',
  props: { title: 'Λεπτομέρειες', isFocused: true, bodyColumns: 60, placement: 'dock', scroll: { offset: 0, bodyRows: 20 }, view: {} },
} as const

test('/drill with a selection opens a panel for the selection', async ($, on) => {
  const world = setup(on)
  await $.session.start(start)

  await $.command.run(drill(''))
  const t = parseThread(world.disk.get(`${PROJECT}/${FOLDER}/epilogi-7-12.md`) ?? '', 'epilogi-7-12.md')

  expect(world.opened).toBe(1)
  expect(world.forks).toBe(0)
  expect(world.spawns.length).toBe(1)
  expect(world.spawns[0]?.description.startsWith('drilldown: εξήγηση για «7–12′» [epilogi-7-12]')).toBe(true)
  expect(world.spawns[0]?.prompt).toContain('(επιλογή): 7–12′')
  expect(t.label).toBe('7–12′')
  expect(t.crumb).toBe('επιλογή')
  expect(t.turns).toEqual([])
})

test('/drill without an outline says so', async ($, on) => {
  const world = setup(on)
  world.messages = [user('α')]
  await $.session.start(start)

  expect((await $.command.run(drill(''))).text).toBe('Χρειάζεται πρώτα /outline σε αυτή τη συζήτηση.')
  expect(world.opened).toBe(0)
})

test('/drill without a selection says so', async ($, on) => {
  const world = setup(on)
  world.selected = undefined
  await $.session.start(start)

  expect((await $.command.run(drill(''))).text).toBe('Επίλεξε πρώτα κείμενο με το ποντίκι.')
  expect(world.opened).toBe(0)
})

test('/drill 3.1 opens the point', async ($, on) => {
  const world = setup(on)
  await $.session.start(start)

  await $.command.run(drill('3.1'))

  expect(world.opened).toBe(1)
  expect(world.disk.get(`${PROJECT}/${FOLDER}/3.1-pou-vrisketai.md`)).toContain('id=pou-vrisketai')
  expect((await $.command.run(drill('9'))).text).toBe('Δεν υπάρχει σημείο 9 στο τελευταίο outline.')
})

test('the "Άλλες συζητήσεις" line shows the selections', async ($, on) => {
  setup(on, [SELECTION])
  await $.session.start(start)

  const ui = await $.ui.mount(outline)

  expect(await ui.find({ type: 'Text', text: /Άλλες συζητήσεις/ })).toBeDefined()
  expect((await ui.find({ type: 'Button', key: 'epilogi-7-12' }))?.text).toContain('«7–12′» ◆2')
})

test('a selection with a question shows ⚑ in "Other conversations", ◆N stays yellow', async ($, on) => {
  setup(on, [SELECTION])
  await $.session.start(start)

  const ui = await $.ui.mount(outline)

  const text = (await ui.find({ type: 'Button', key: 'epilogi-7-12' }))?.text
  expect(text).toContain('«7–12′» ◆2')
  expect(text).toContain('⚑ «γιατί;»')
  expect((await ui.find({ type: 'Text', text: /^◆2$/ }))?.props.color).toBe('warning')
})

test('a selection marked OK shows ✓ in "Other conversations"', async ($, on) => {
  setup(on, [{ ...SELECTION, flag: 'ok' }])
  await $.session.start(start)

  const text = (await (await $.ui.mount(outline)).find({ type: 'Button', key: 'epilogi-7-12' }))?.text

  expect(text).toContain('✓')
  expect(text).not.toContain('⚑')
})

test('an old point marked OK shows ✓ in the panel\'s "Old points"', async ($, on) => {
  setup(on, [{ ...OLD, flag: 'ok' }])
  await $.session.start(start)
  await (await $.ui.mount(outline)).press({ key: 'summary' })

  const panel = await $.ui.mount(pane)

  expect((await panel.find({ type: 'Button', key: 'palio-simeio' }))?.text).toContain('✓')
  expect((await panel.find({ type: 'Text', text: /^◆1$/ }))?.props.color).toBe('warning')
})

test('the summary shows old points with a conversation and reopens them', async ($, on) => {
  const world = setup(on, [OLD, SELECTION])
  await $.session.start(start)
  await (await $.ui.mount(outline)).press({ key: 'summary' })

  const panel = await $.ui.mount(pane)

  expect(await panel.find({ type: 'Text', text: /χρώματα, γραμματοσειρές/ })).toBeDefined()
  expect(await panel.find({ type: 'Button', key: 'palio-simeio' })).toBeDefined()
  expect((await panel.find({ type: 'Text', text: /^◆\d+$/ }))?.props.color).toBe('warning')
  expect(await panel.find({ type: 'Button', key: 'epilogi-7-12' })).toBeUndefined()
  await panel.press({ key: 'palio-simeio' })
  expect(world.forks).toBe(0)
  expect(await panel.find({ type: 'Text', text: /Χρώματα της σκηνής/ })).toBeDefined()
})

test('language English: /drill has an English description', async ($, on) => {
  const world = setup(on, [], () => 'English')
  await $.session.start(start)

  expect(world.described).toBe('drilldown: panel for the selected text, or for a point')
})

test('language Greek: /drill as before', async ($, on) => {
  const world = setup(on)
  await $.session.start(start)

  expect(world.described).toBe('drilldown: πάνελ για το επιλεγμένο κείμενο, ή για ένα σημείο')
})

test('no language setting, or it cannot be read: English, with no error', async ($, on) => {
  const world = setup(on, [], NO_LANGUAGE)
  on('config.list', () => {
    throw new Error('cannot be read')
  })
  await $.session.start(start)

  expect(world.described).toBe('drilldown: panel for the selected text, or for a point')
  expect((await $.command.run(drill(''))).text).toBe('Details for the selected text.')
})

test('"Other conversations" in English', async ($, on) => {
  setup(on, [SELECTION], () => 'English')
  await $.session.start(start)

  expect(await (await $.ui.mount(outline)).find({ type: 'Text', text: /Other conversations/ })).toBeDefined()
})


test('the summary in the panel starts only with the " DRILLDOWN " box', async ($, on) => {
  setup(on, [OLD, SELECTION])
  await $.session.start(start)
  await (await $.ui.mount(outline)).press({ key: 'summary' })

  const panel = await $.ui.mount(pane)
  const first = ((await panel.drawn()) as { children?: unknown[] }).children?.[0]
  const textOf = (n: unknown): string => (typeof n === 'string' ? n : (((n ?? {}) as { children?: unknown[] }).children ?? []).map(textOf).join(''))

  expect(textOf(first)).toBe(' DRILLDOWN ')
  expect((await panel.find({ type: 'Text', text: /^ DRILLDOWN $/ }))?.props.backgroundColor).toBe('warning')
})
