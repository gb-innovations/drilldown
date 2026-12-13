import { expect, mock, test } from 'claude-code/testing'
import type { On } from 'claude-code'

import { agents, assistant, HOME, language, memoryFs, NOW, PROJECT, user } from './testkit'

// The wait's line while the panel checks: time, tokens and tool uses (design 2026-12-13-drilldown-wait-meter-design.md).

const FOLDER = '2026-11-29-kanei-syggrafeas-34'
const FILE = `${PROJECT}/${FOLDER}/3.1-pou-vrisketai.md`

const RAW = [
  `<!--dd:outline folder=${FOLDER} v=1-->`,
  '**Τι κάνει ο συγγραφέας (~34′)**',
  '',
  '1. Διαβάζει τις οδηγίες (~1′) <!--dd:odigies-->',
  '3. Μετρά κάθε στοιχείο (~21,5′) <!--dd:metra-->',
  '   - πού βρίσκεται και πόσο μεγάλο είναι <!--dd:pou-vrisketai-->',
].join('\n')

type World = { disk: Map<string, string>; runs: number }

const setup = (on: On, lang = 'Greek'): World => {
  language(on, () => lang)
  const world: World = { disk: new Map(), runs: 0 }
  mock.env(on, { HOME })
  on('session.root', () => ({ value: '/work/my-project' }))
  on('session.id', () => ({ value: 'sess-me' }))
  on('session.messages', () => ({ value: [user('α'), assistant(RAW)] }))
  on('session.info', () => ({ value: { transcriptPath: `${HOME}/.claude/projects/x/sess-me.jsonl` } }))
  on('command.register', () => ({ value: { command: 'drill' } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('ui.close', () => ({ value: undefined }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  // the tool itself: what runs beneath the plugin's hooks
  on('tool.call', () => {
    world.runs += 1

    return { result: 'ok' } as never
  })
  world.disk = memoryFs(on, { [`${PROJECT}/${FOLDER}/outline.md`]: '# Τι κάνει ο συγγραφέας\n' })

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

/** A tool call of the panel's agent (or of another loop). */
const toolCall = ($: { tool: { call: (input: never) => Promise<unknown> } }, agentId?: string) =>
  $.tool.call({ tool: 'Read', file_path: '/a', ...(agentId === undefined ? {} : { agentId }) } as never)

test('while it checks, one line with time, tokens and tool uses and no dots', async ($, on) => {
  mock.clock(on, { now: NOW })
  setup(on)
  agents(on)
  await $.session.start(start)
  await (await $.ui.mount(outline)).press({ key: 'pou-vrisketai' })

  const panel = await $.ui.mount(pane)
  const line = async () => (await panel.find({ type: 'Text', in: 'meter' }))?.text

  expect(await line()).toBe('Ψάχνω και ελέγχω · 0:00 · 0 tokens · 0 χρήσεις εργαλείων')
  await panel.advance(400)
  expect(await line()).toBe('Ψάχνω και ελέγχω · 0:00 · 0 tokens · 0 χρήσεις εργαλείων')
})

test('the numbers move: time from the clock, tokens from Claude Code, tool uses counted', async ($, on) => {
  const clock = mock.clock(on, { now: NOW })
  setup(on)
  const { tokens } = agents(on)
  await $.session.start(start)
  await (await $.ui.mount(outline)).press({ key: 'pou-vrisketai' })
  const panel = await $.ui.mount(pane)

  await clock.advance(102_000)
  tokens(0, 12345)
  for (let i = 0; i < 7; i += 1) {
    await toolCall($, 'ag-0')
  }
  await panel.advance(1000)

  expect((await panel.find({ type: 'Text', in: 'meter' }))?.text).toBe('Ψάχνω και ελέγχω · 1:42 · 12,3k tokens · 7 χρήσεις εργαλείων')
})

test("only the panel's own agent's tool calls count", async ($, on) => {
  mock.clock(on, { now: NOW })
  setup(on)
  agents(on)
  await $.session.start(start)
  await (await $.ui.mount(outline)).press({ key: 'pou-vrisketai' })
  const panel = await $.ui.mount(pane)

  await toolCall($)
  await toolCall($, 'other')
  await panel.advance(1000)

  expect((await panel.find({ type: 'Text', in: 'meter' }))?.text).toBe('Ψάχνω και ελέγχω · 0:00 · 0 tokens · 0 χρήσεις εργαλείων')
})

test('a counted tool call runs once and keeps its result', async ($, on) => {
  mock.clock(on, { now: NOW })
  const world = setup(on)
  agents(on)
  await $.session.start(start)
  await (await $.ui.mount(outline)).press({ key: 'pou-vrisketai' })

  const result = await toolCall($, 'ag-0')

  expect(world.runs).toBe(1)
  expect(result).toMatchObject({ result: 'ok' })
})

test('a meter that cannot read the agents leaves the line and the check goes on', async ($, on) => {
  const clock = mock.clock(on, { now: NOW })
  const world = setup(on)
  const { tokens, failList, reportOf } = agents(on)
  await $.session.start(start)
  await (await $.ui.mount(outline)).press({ key: 'pou-vrisketai' })
  const panel = await $.ui.mount(pane)

  tokens(0, 5000)
  failList(true)
  await clock.advance(5000)
  await panel.advance(1000)
  expect((await panel.find({ type: 'Text', in: 'meter' }))?.text).toBe('Ψάχνω και ελέγχω · 0:00 · 0 tokens · 0 χρήσεις εργαλείων')

  failList(false)
  expect(await $.agent.report(reportOf(0, 'Εξήγηση.\nΣΥΜΦΩΝΙΑ: ναι'))).toEqual({ consumed: 'drilldown' })
  expect(world.disk.get(FILE)).toContain('### AI · εξήγηση από τα δεδομένα')
})

test('the panel draws "Searching and checking" when the agents cannot be read', async ($, on) => {
  mock.clock(on, { now: NOW })
  setup(on)
  const { failList } = agents(on)
  await $.session.start(start)
  await (await $.ui.mount(outline)).press({ key: 'pou-vrisketai' })

  failList(true)
  const panel = await $.ui.mount(pane)

  expect((await panel.find({ type: 'Text', in: 'meter' }))?.text).toBe('Ψάχνω και ελέγχω')
  expect(await panel.find({ type: 'Text', text: /πού βρίσκεται και πόσο μεγάλο είναι$/ })).toBeDefined()
})

test('the line keeps one height while the numbers grow', async ($, on) => {
  const clock = mock.clock(on, { now: NOW })
  setup(on)
  const { tokens } = agents(on)
  await $.session.start(start)
  await (await $.ui.mount(outline)).press({ key: 'pou-vrisketai' })
  const panel = await $.ui.mount(pane)
  const height = async () => (await panel.find({ key: 'meter' }))?.props.height

  const before = await height()
  await clock.advance(600_000)
  tokens(0, 250_000)
  for (let i = 0; i < 120; i += 1) {
    await toolCall($, 'ag-0')
  }
  await panel.advance(1000)

  expect(before).toBe(2)
  expect(await height()).toBe(before)
  expect((await panel.find({ type: 'Text', in: 'meter' }))?.text).toBe('Ψάχνω και ελέγχω · 10:00 · 250k tokens · 120 χρήσεις εργαλείων')
})

test('two checks: each point shows its own numbers', async ($, on) => {
  mock.clock(on, { now: NOW })
  setup(on)
  agents(on)
  await $.session.start(start)
  const ui = await $.ui.mount(outline)
  await ui.press({ key: 'pou-vrisketai' })
  await ui.press({ key: 'metra' })
  await toolCall($, 'ag-1')
  await toolCall($, 'ag-1')

  const onMetra = await $.ui.mount(pane)
  expect((await onMetra.find({ type: 'Text', in: 'meter' }))?.text).toBe('Ψάχνω και ελέγχω · 0:00 · 0 tokens · 2 χρήσεις εργαλείων')
  await onMetra.unmount()

  await ui.press({ key: 'pou-vrisketai' })
  const onPoint = await $.ui.mount(pane)
  expect((await onPoint.find({ type: 'Text', in: 'meter' }))?.text).toBe('Ψάχνω και ελέγχω · 0:00 · 0 tokens · 0 χρήσεις εργαλείων')
})

test('in English', async ($, on) => {
  mock.clock(on, { now: NOW })
  setup(on, 'English')
  agents(on)
  await $.session.start(start)
  await (await $.ui.mount(outline)).press({ key: 'pou-vrisketai' })
  const panel = await $.ui.mount(pane)

  expect((await panel.find({ type: 'Text', in: 'meter' }))?.text).toBe('Searching and checking · 0:00 · 0 tokens · 0 tool uses')
})

test('without Client (vscode): the same line as plain text', async ($, on) => {
  mock.clock(on, { now: NOW })
  setup(on)
  agents(on)
  await $.session.start(start)
  await (await $.ui.mount(outline)).press({ key: 'pou-vrisketai' })
  const panel = await $.ui.mount({ ...pane, surface: 'vscode' as const })

  expect(await panel.find({ type: 'Text', text: 'Ψάχνω και ελέγχω · 0:00 · 0 tokens · 0 χρήσεις εργαλείων' })).toBeDefined()
})
